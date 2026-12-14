import { AppError, admin, amount, choice, date, db, json, now, one, owned, requireEffect, stmt, text, uid } from './server';
import { hasUnpairedSurrogate } from './enquiry-spam';

function conflict(): never {
  throw new AppError('This record or session changed. Refresh and review the latest details before trying again.', 409);
}

function validText(value: unknown, max: number, min = 1) {
  if (hasUnpairedSurrogate(value)) throw new AppError('Please correct unsupported text.');
  return text(value,max,min);
}

export async function transition(u: {id:string; role:string; role_revision:number}, b: Record<string, unknown>) {
  const action = b.action;
  const self = action === 'profile';
  const customer = action === 'quoteDecision';
  if (!self && !customer) admin(u);
  const id = self ? u.id : text(b.id,100);
  const request = customer || action === 'quote' || action === 'reviewRequest';
  const row = request ? await owned('requests',id,u) : action === 'project' ? await owned('projects',id,u) :
    self ? u : await one('SELECT role,role_revision FROM users WHERE id=?',id);
  if (!row) throw new AppError('User not found.',404);
  if (customer && row.user_id !== u.id) throw new AppError('Only the client can decide on a quotation.',403);
  if (action === 'userRole' && row.role === 'admin') throw new AppError('Owner permissions cannot be changed here.');

  const supplied = b.expectedRevision;
  if (b.expectedAccountId !== u.id || typeof supplied !== 'number' || !Number.isSafeInteger(supplied) ||
      supplied < 0 || supplied >= Number.MAX_SAFE_INTEGER) conflict();
  const expected = supplied;
  const confirm = (revision:number, outcome:'saved'|'unchanged'|'confirmed') =>
    json({ok:true, action, id, account:u.id, expectedRevision:expected, revision, outcome, decision:customer ? b.decision : undefined});

  if (self) {
    const role = u.role === 'admin' ? 'admin' : choice(b.role,['client','student']);
    const changed = role !== u.role;
    const result = await stmt(`UPDATE users SET name=?,company=?,phone=?,role=?,role_revision=role_revision+?
      WHERE id=? AND role_revision=? AND role=?`,validText(b.name,100),validText(b.company||'',150,0),
      validText(b.phone||'',40,0),role,Number(changed),u.id,expected,u.role).run();
    if (result.meta.changes !== 1) conflict();
    return confirm(expected+Number(changed),'saved');
  }

  // Within one serialized batch, only the winner can create this audit marker.
  // All following statements depend on its fresh id, never on terminal status alone.
  async function apply(table:'requests'|'projects'|'users', label:string, predicate:string, args:unknown[],
                       changes:Record<string,string|number>, accept=false) {
    const token = uid();
    const created = now();
    // Only fixed server-side column names are used as SQL identifiers.
    const columns = Object.keys(changes);
    const values = Object.values(changes);
    const assignment = columns.map(k=>k+'=?').join(',');
    const matches = columns.map(k=>k+'=?').join(' AND ');
    const version = table === 'users' ? 'role_revision' : 'revision';
    const guard = customer ? 'user_id=?' : "EXISTS (SELECT 1 FROM users actor WHERE actor.id=? AND actor.role='admin')";
    const marker = 'EXISTS (SELECT 1 FROM audit WHERE id=?)';
    const batch = [
      stmt(`INSERT INTO audit (id,user_id,action,target,created)
        SELECT ?,?,?,id,? FROM ${table} WHERE id=? AND ${version}=? AND ${guard} AND (${predicate})`,
        token,u.id,label,created,id,expected,u.id,...args),
      stmt(`UPDATE ${table} SET ${assignment},${version}=${version}+1 WHERE id=? AND ${marker}`,...values,id,token),
    ];
    const conditions = [
      'user_id=? AND action=? AND target=? AND created=?',
      `EXISTS (SELECT 1 FROM ${table} WHERE id=? AND ${version}=? AND ${matches})`,
    ];
    const bindings: unknown[] = [u.id,label,id,created,id,expected+1,...values];
    if (accept) {
      const project = 'project-'+id;
      batch.push(
        stmt(`INSERT INTO projects (id,request_id,user_id,title,created)
          SELECT ?,id,user_id,title,? FROM requests WHERE id=? AND ${marker}`,project,now(),id,token),
        stmt(`INSERT INTO invoices (id,user_id,project_id,description,amount,currency,created)
          SELECT ?,user_id,?,title,amount,currency,? FROM requests WHERE id=? AND ${marker}`,
          'invoice-'+id,project,now(),id,token)
      );
      // Compare against the original quotation as well as the inserted rows.
      conditions.push(`EXISTS (
        SELECT 1 FROM requests r
        JOIN projects p ON p.request_id=r.id AND p.user_id=r.user_id
        JOIN invoices i ON i.project_id=p.id AND i.user_id=r.user_id
        WHERE r.id=? AND r.user_id=? AND r.status='accepted' AND r.revision=?
          AND r.title=? AND r.quote=? AND r.amount=? AND r.currency=?
          AND p.id=? AND p.status='planning' AND p.revision=0 AND p.title=r.title
          AND i.id=? AND i.status='unpaid' AND i.course_id IS NULL AND i.description=r.title
          AND i.amount=r.amount AND i.currency=r.currency
      )`);
      bindings.push(id,u.id,expected+1,row.title,row.quote,row.amount,row.currency,'project-'+id,'invoice-'+id);
    }
    batch.push(requireEffect(token,conditions.join(' AND '),...bindings));
    const results = await db().batch(batch);
    if (results.length !== batch.length || results.slice(0,-1).some(r => r.meta.changes !== 1) ||
        results[results.length-1].meta.changes !== 0) conflict();
    return confirm(expected+1,'saved');
  }

  if (customer) {
    const decision = choice(b.decision,['accepted','declined']);
    if (row.status === decision && row.revision === expected+1) return confirm(row.revision,'confirmed');
    return apply('requests','Quote '+decision,"status='quoted'",[],{status:decision},decision==='accepted');
  }
  if (action === 'reviewRequest') {
    return apply('requests','Request under review',"status='new'",[],{status:'reviewing'});
  }
  if (action === 'quote') {
    const value = amount(b.amount);
    if (!value) throw new AppError('Quotation amount must be greater than zero.');
    const currency = choice(b.currency,['INR','USD','EUR','GBP']);
    const quote = validText(b.quote,5000,10);
    if (row.revision === expected && row.status === 'quoted' && row.amount === value &&
        row.currency === currency && row.quote === quote) return confirm(expected,'unchanged');
    return apply('requests','Quotation issued',"status IN ('new','reviewing','quoted')",[],
      {amount:value,currency,quote,status:'quoted'});
  }
  if (action === 'project') {
    const status = choice(b.status,['planning','in_progress','review','completed','on_hold']);
    const due = date(b.due), notes = validText(b.notes||'',5000,0);
    if (row.revision === expected && row.status === status && row.due === due && row.notes === notes)
      return confirm(expected,'unchanged');
    return apply('projects','Project updated','1',[],{status,due,notes});
  }
  if (action !== 'userRole') throw new AppError('Unsupported change.');
  const role = choice(b.role,['client','student']);
  if (row.role_revision === expected && row.role === role) return confirm(expected,'unchanged');
  return apply('users','User role updated',"role IN ('client','student') AND role<>?",[role],{role});
}
