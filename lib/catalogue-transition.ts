import { AppError, admin, amount, choice, db, json, now, one, stmt, text, uid } from './server';
import { serviceCatalog, serviceCategories } from './catalog';
import { digest, operationId } from './request-key';
import { hasUnpairedSurrogate } from './enquiry-spam';

type Fields = Record<string, unknown>;
type Actor = {id:string; role:string};
type Item = 'course' | 'service' | 'lesson';
const authorized = "EXISTS (SELECT 1 FROM users WHERE id=? AND role='admin')";
const won = 'EXISTS (SELECT 1 FROM audit WHERE id=?)';

function conflict(message = 'The record changed. Refresh and review the latest details.') : never {
  throw new AppError(message,409);
}

function revision(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value >= Number.MAX_SAFE_INTEGER) conflict();
  return value;
}

function flag(value: unknown) {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0 || value === undefined) return 0;
  throw new AppError('Invalid visibility setting.');
}

function fields(action: Item, b: Fields): Record<string,string|number> {
  const title = text(b.title,action === 'service' ? 120 : action === 'course' ? 160 : 200);
  if (action === 'service') return {title,category:choice(b.category,serviceCategories),
    description:text(b.description,1500,10),active:flag(b.active)};
  if (action === 'course') return {title,description:text(b.description,4000,10),
    category:choice(b.category,['Technology','Business','Education']),
    level:choice(b.level,['Beginner','Intermediate','Advanced']),amount:amount(b.amount),
    currency:choice(b.currency,['INR','USD','EUR','GBP']),published:flag(b.published)};
  const position = Number(b.position);
  if (!Number.isInteger(position) || position<1 || position>1000) throw new AppError('Choose a lesson order from 1 to 1000.');
  const video = text(b.video ?? '',1500,0);
  if (video) {
    try { if (new URL(video).protocol !== 'https:') throw new Error(); }
    catch { throw new AppError('Video URL must use HTTPS.'); }
  }
  return {title,content:text(b.content,20000,20),video,position};
}

// The first statement elects the winner. A missing effect after election must
// fail inside the transaction: reinsert the same primary key to force rollback.
function requireEffect(token:string, condition:string, ...args:unknown[]) {
  return stmt(`INSERT INTO audit SELECT * FROM audit WHERE id=? AND NOT (${condition})`,token,...args);
}

async function saveItem(actor:string, action:Item, b:Fields) {
  const table = {service:'services',course:'courses',lesson:'lessons'}[action];
  const parent = action === 'lesson' ? text(b.courseId,100) : '';
  if (parent && !await one('SELECT id FROM courses WHERE id=?',parent)) throw new AppError('Course not found.',404);
  const create = b.id === undefined;
  if (create && (b.expectedRevision !== undefined || typeof b.operationKey !== 'string' ||
      !/^[a-zA-Z0-9-]{16,80}$/.test(b.operationKey))) conflict('Reopen this form to start a new operation.');
  if (!create && b.operationKey !== undefined) conflict();
  const expected = create ? 0 : revision(b.expectedRevision);
  const id = create ? await operationId(actor,action,parent,String(b.operationKey)) : text(b.id,100);
  const data = fields(action,b);
  // Only fixed, server-defined field names enter the SQL. Field order is canonical.
  const columns = Object.keys(data);
  const values = Object.values(data);
  if (values.some(hasUnpairedSurrogate)) throw new AppError('Unsupported text. Please correct it.');
  const hash = create ? await digest(values) : '';
  const confirm = (outcome:string, version:number) => json({ok:true,account:actor,action,id,parent,outcome,revision:version});
  const stored = create ? null : await one(`SELECT * FROM ${table} WHERE id=?`,id);
  const base = !create && !stored && action === 'service' ? serviceCatalog.find(s=>s.id===id) : undefined;
  const override = !!base;
  if (!create) {
    const current = stored ?? (base && {...base,revision:0});
    if (!current || current.revision !== expected || (parent && current.course_id !== parent)) conflict();
    if (columns.every(k=>current[k]===data[k])) return confirm('unchanged',expected);
  }
  const token = uid();
  const checks = [authorized];
  const args: (string|number)[] = [actor];
  if (create || override) {
    checks.push(`NOT EXISTS (SELECT 1 FROM ${table} WHERE id=?)`);
    args.push(id);
    if (create) {
      checks.push('NOT EXISTS (SELECT 1 FROM catalogue_creation_receipts WHERE operation_id=?)');
      args.push(id);
    }
  } else {
    checks.push(`EXISTS (SELECT 1 FROM ${table} WHERE id=? AND revision=?${parent?' AND course_id=?':''})`);
    args.push(id,expected);
    if (parent) args.push(parent);
  }
  if (parent) {
    checks.push('EXISTS (SELECT 1 FROM courses WHERE id=?) AND NOT EXISTS (SELECT 1 FROM enrollments WHERE course_id=?)');
    args.push(parent,parent);
  }
  if (action === 'course') {
    if (data.published) {
      checks.push('EXISTS (SELECT 1 FROM lessons WHERE course_id=?)');
      args.push(id);
    }
    if (stored && (stored.amount!==data.amount || stored.currency!==data.currency)) {
      checks.push("NOT EXISTS (SELECT 1 FROM invoices WHERE course_id=? AND status='unpaid')");
      args.push(id);
    }
  }
  const version = create ? 0 : expected+1;
  const batch = [stmt(`INSERT INTO audit (id,user_id,action,target,created)
    SELECT ?,?,?,?,? WHERE ${checks.join(' AND ')}`,token,actor,
    {service:'Service updated',course:'Course saved',lesson:'Lesson saved'}[action],id,now(),...args)];
  if (create || override) {
    const record = {id,...data,revision:version,...(parent?{course_id:parent}:{}),...(action==='course'?{created:now()}:{})};
    batch.push(stmt(`INSERT INTO ${table} (${Object.keys(record).join(',')})
      SELECT ${Object.keys(record).map(()=>'?').join(',')} WHERE ${won}`,...Object.values(record),token));
  } else {
    batch.push(stmt(`UPDATE ${table} SET ${columns.map(k=>k+'=?').join(',')},revision=revision+1
      WHERE id=? AND ${won}`,...values,id,token));
  }
  if (create) batch.push(stmt(`INSERT INTO catalogue_creation_receipts
    (operation_id,actor_id,action,parent_id,record_id,payload_hash,created)
    SELECT ?,?,?,?,?,?,? WHERE ${won}`,id,actor,action,parent,id,hash,now(),token));
  batch.push(requireEffect(token,`EXISTS (SELECT 1 FROM ${table} WHERE id=? AND revision=?)
    ${create?'AND EXISTS (SELECT 1 FROM catalogue_creation_receipts WHERE operation_id=?)':''}`,id,version,...(create?[id]:[])));
  const results = await db().batch(batch);
  if (results[0].meta.changes===1) {
    if (results.slice(0,-1).some(r=>r.meta.changes!==1)) throw new AppError('Save unconfirmed. Retry here.',503);
    return confirm(create?'created':'saved',version);
  }
  if (create) {
    const receipt = await one(`SELECT r.payload_hash FROM catalogue_creation_receipts r
      JOIN ${table} item ON item.id=r.record_id WHERE r.operation_id=? AND r.actor_id=? AND r.action=?
      AND r.parent_id=? AND r.record_id=? AND ${authorized}${parent?' AND item.course_id=?':''}`,
      id,actor,action,parent,id,actor,...(parent?[parent]:[]));
    if (receipt) {
      if (receipt.payload_hash !== hash) conflict('This operation already saved different details.');
      return confirm('created',0);
    }
  }
  if (parent) conflict('Check the lesson version and course. Lessons lock when learners enrol.');
  if (action==='course') conflict('Refresh the course. Publishing requires lessons and price changes require settled invoices.');
  conflict();
}

async function enroll(actor:string,b:Fields) {
  const id = text(b.id,100), expected = revision(b.expectedRevision);
  const price = amount(b.amount), currency = choice(b.currency,['INR','USD','EUR','GBP']);
  const eligible = `FROM courses WHERE id=? AND revision=? AND published=1 AND amount=? AND currency=?
    AND NOT EXISTS (SELECT 1 FROM enrollments WHERE user_id=? AND course_id=?)`;
  const params = [id,expected,price,currency,actor,id];
  const write = price ? stmt(`INSERT INTO invoices (id,user_id,course_id,description,amount,currency,created)
    SELECT ?,?,id,title,amount,currency,? ${eligible} ON CONFLICT(user_id,course_id) DO NOTHING`,uid(),actor,now(),...params)
    : stmt(`INSERT INTO enrollments (id,user_id,course_id,created)
    SELECT ?,?,id,? ${eligible} ON CONFLICT(user_id,course_id) DO NOTHING`,uid(),actor,now(),...params);
  const [result] = await db().batch([write]);
  const confirm = (outcome:string) => json({ok:true,id,account:actor,action:'enroll',outcome,revision:expected,amount:price,currency});
  if (result.meta.changes===1) return confirm(price?'invoice':'enrolled');
  if (await one('SELECT id FROM enrollments WHERE user_id=? AND course_id=?',actor,id)) return confirm('enrolled');
  if (price && await one(`SELECT i.id FROM invoices i JOIN courses c ON c.id=i.course_id
      WHERE i.user_id=? AND c.id=? AND c.revision=? AND c.published=1 AND i.status='unpaid'
      AND i.amount=c.amount AND i.currency=c.currency AND c.amount=? AND c.currency=?`,actor,id,expected,price,currency)) return confirm('invoice');
  conflict('The course or price changed. Refresh before enrolling.');
}

export async function catalogueTransition(u:Actor,b:Fields) {
  if (b.action!=='enroll') admin(u);
  if (b.expectedAccountId!==u.id) conflict();
  switch (b.action) {
    case 'enroll': return enroll(u.id,b);
    case 'starterCourse': return foundation(u.id);
    case 'service': case 'lesson': case 'course': return saveItem(u.id,b.action,b);
    default: throw new AppError('Unsupported catalogue action.');
  }
}

const foundationId = 'digital-project-foundations';
const foundationCourse = [foundationId,'Planning your first digital project','A practical, text-based introduction to defining goals, writing requirements and preparing a useful project brief.','Technology','Beginner',0,'INR',1];
const foundationLessons = [
  ['foundation-goals',foundationId,'Define the problem before the solution','Start with a person and a problem. Identify who will use your product, what they need to accomplish, and where the current process fails.\n\nA useful goal is measurable. Instead of “we need a better website”, write “help visitors understand our services and submit a complete enquiry in under three minutes.”\n\nExercise: Write a problem statement in this format: [Audience] needs to [task] because [reason]. Then list one way you will know the problem is solved.',1],
  ['foundation-scope',foundationId,'Turn goals into a realistic scope','Separate essential workflows from optional improvements. A workflow has a starting point, an action and an outcome. For an enquiry portal, this might be: visitor selects a service, submits requirements, and receives a tracking reference.\n\nDocument acceptance criteria. For example: required fields are validated, the request is saved, the client can view its status, and only authorised staff can update the quotation.\n\nExercise: Choose three essential workflows. Write the outcome and acceptance criteria for each. Leave optional features in a later-release list.',2],
  ['foundation-launch',foundationId,'Prepare for a responsible launch','A launch checklist should cover content, access control, responsive behaviour, data recovery and support. Test using separate client and administrator accounts. Confirm that one client cannot read another client’s records.\n\nDecide who owns updates, who responds to enquiries and how issues are reported. Do not enable real payments until provider configuration and payment verification have been tested.\n\nExercise: Write a one-page brief containing your audience, goal, three workflows, success criteria and launch responsibilities. Use this brief in your first project discussion.',3],
];

async function foundation(actor:string) {
  const token = uid(), id = foundationId;
  const ids = foundationLessons.map(l=>l[0]);
  const list = ids.map(()=>'?').join(',');
  const complete = `(SELECT count(*) FROM lessons WHERE course_id=? AND id IN (${list}))=?`;
  const args = [id,...ids,ids.length];
  const results = await db().batch([
    stmt(`INSERT INTO audit (id,user_id,action,target,created)
      SELECT ?,?,'Foundation course setup',?,? WHERE ${authorized}
      AND NOT EXISTS (SELECT 1 FROM enrollments WHERE course_id=?)
      AND NOT EXISTS (SELECT 1 FROM lessons WHERE course_id<>? AND id IN (${list}))
      AND NOT ${complete}`,token,actor,id,now(),actor,id,id,...ids,...args),
    stmt(`INSERT INTO courses (id,title,description,category,level,amount,currency,published,created)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${won} ON CONFLICT(id) DO NOTHING`,...foundationCourse,now(),token),
    ...foundationLessons.map(lesson=>stmt(`INSERT INTO lessons (id,course_id,title,content,position)
      SELECT ?,?,?,?,? WHERE ${won} ON CONFLICT(id) DO NOTHING`,...lesson,token)),
    requireEffect(token,complete,...args),
  ]);
  const saved = results[0].meta.changes===1;
  if (!saved && !await one(`SELECT 1 WHERE ${authorized} AND ${complete}`,actor,...args))
    conflict('Check foundation lesson ownership and existing learners before setup.');
  return json({ok:true,account:actor,action:'starterCourse',id,outcome:saved?'saved':'unchanged'});
}
