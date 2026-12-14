import { hasEnquiryContent, hasUnpairedSurrogate } from '@/lib/enquiry-spam';
import { limitAction, limitNetwork, limitUser } from '@/lib/rate-limit';
import { readJsonObject } from '@/lib/request-body';
import { operationId, requestId, type AdminCreation } from '@/lib/request-key';
import { env } from 'cloudflare:workers';
import { all,one,run,stmt,db,uid,now,user,admin,owned,text,choice,amount,date,auditStatement,mutationOrigin,fail,json,AppError } from '@/lib/server';
import { serviceCategories } from '@/lib/catalog';
import { loadServices } from '@/lib/service-store';
export const dynamic='force-dynamic';
const catalog = loadServices;
export async function GET(req: Request) {
try {
  const params = new URL(req.url).searchParams;
  if (params.get('view') === 'catalog') {
    await limitNetwork(req, 'CATALOG');
    return json({
      services: (await catalog()).filter(s => s.active),
      courses: await all('SELECT c.*, (SELECT count(*) FROM lessons l WHERE l.course_id=c.id) lesson_count FROM courses c WHERE published=1 ORDER BY created DESC'),
    });
  }
  const u = await user();
  await limitUser(u, 'DASHBOARD');
  const isAdmin = u.role === 'admin';
  const summary = params.get('requests') === 'summary';
  // Legacy clients retrieve the full enquiry collection alongside the dashboard.
  if (!summary) await limitUser(u, 'CRM');
const [services,courses,requests,projects,milestones,files,enrollments,progress,invoices,tickets,replies,users,audit]=await Promise.all([
 catalog(),all('SELECT c.*, (SELECT count(*) FROM lessons l WHERE l.course_id=c.id) lesson_count FROM courses c '+(isAdmin?'':'WHERE published=1 OR id IN (SELECT course_id FROM enrollments WHERE user_id=?)')+' ORDER BY created DESC',...isAdmin?[]:[u.id]),
 summary ? all("SELECT id,title,status,user_id FROM requests WHERE user_id=? AND status='quoted' ORDER BY created DESC,id DESC LIMIT 5",u.id) :all('SELECT r.*,u.name client_name,u.email client_email FROM requests r JOIN users u ON u.id=r.user_id '+(isAdmin?'':'WHERE r.user_id=?')+' ORDER BY r.created DESC LIMIT 500',...isAdmin?[]:[u.id]),
 all('SELECT p.*,u.name client_name FROM projects p JOIN users u ON u.id=p.user_id '+(isAdmin?'':'WHERE p.user_id=?')+' ORDER BY p.created DESC LIMIT 500',...isAdmin?[]:[u.id]),
 all('SELECT m.* FROM milestones m JOIN projects p ON p.id=m.project_id '+(isAdmin?'':'WHERE p.user_id=?'),...isAdmin?[]:[u.id]),
 all('SELECT f.* FROM files f JOIN projects p ON p.id=f.project_id '+(isAdmin?'':'WHERE p.user_id=?')+' ORDER BY f.created DESC',...isAdmin?[]:[u.id]),
 all('SELECT * FROM enrollments '+(isAdmin?'':'WHERE user_id=?'),...isAdmin?[]:[u.id]),all('SELECT * FROM progress WHERE user_id=?',u.id),
 all('SELECT i.*,u.name client_name FROM invoices i JOIN users u ON u.id=i.user_id '+(isAdmin?'':'WHERE i.user_id=?')+' ORDER BY i.created DESC LIMIT 500',...isAdmin?[]:[u.id]),
 all('SELECT t.*,u.name client_name FROM tickets t JOIN users u ON u.id=t.user_id '+(isAdmin?'':'WHERE t.user_id=?')+' ORDER BY t.created DESC LIMIT 500',...isAdmin?[]:[u.id]),
 all('SELECT r.*,u.name author,u.role author_role FROM replies r JOIN tickets t ON t.id=r.ticket_id JOIN users u ON u.id=r.user_id '+(isAdmin?'':'WHERE t.user_id=?')+' ORDER BY r.created',...isAdmin?[]:[u.id]),
 isAdmin?all('SELECT * FROM users ORDER BY created DESC LIMIT 500'):Promise.resolve([]),isAdmin?all('SELECT a.*,u.name actor FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created DESC LIMIT 50'):Promise.resolve([])
]);
const requestSummary=summary ? await one("SELECT count(*) total,COALESCE(SUM(CASE WHEN status IN ('new','reviewing') THEN 1 ELSE 0 END),0) awaiting FROM requests"+(isAdmin?'':' WHERE user_id=?'),...isAdmin?[]:[u.id]) : null;
return json({requestSummary,user:u,services,courses,requests,projects,milestones,files,enrollments,progress,invoices,tickets,replies,users,audit,paymentsEnabled:env.PAYMENTS_ENABLED==='true'&&!!env.STRIPE_SECRET_KEY&&!!env.STRIPE_WEBHOOK_SECRET});}catch(e){return fail(e);}}
export async function POST(req:Request){try{mutationOrigin(req);const b=await readJsonObject(req);const u=await user();const id=()=>text(b.id,100);const currency=()=>choice(b.currency,['INR','USD','EUR','GBP']);
await limitAction(u, b.action);
async function creationId(action: AdminCreation, parent: string) {
 admin(u);
 if (b.expectedAccountId !== u.id) throw new AppError('Account changed. Refresh before submitting.',409);
 const key = b.operationKey;
 if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(key)) throw new AppError('Invalid operation key.');
 return operationId(u.id,action,parent,key);
}
switch(b.action){
case 'profile': {await run('UPDATE users SET name=?,company=?,phone=?,role=? WHERE id=?',text(b.name,100),text(b.company||'',150,0),text(b.phone||'',40,0),u.role==='admin'?'admin':choice(b.role,['client','student']),u.id);break;}
case 'request': {
 // A previous dialog must not submit under a replacement session.
 if (b.expectedAccountId !== undefined && b.expectedAccountId !== u.id) {
  throw new AppError('Your account changed. Refresh your workspace before submitting.', 409);
 }
 const service=(await catalog()).find(s=>s.id===b.service&&s.active);
 if(!service)throw new AppError('Choose an available service.');
 // Storage integrity applies even when optional content protection is off.
 if (hasUnpairedSurrogate(b.title) || hasUnpairedSurrogate(b.description) || hasUnpairedSurrogate(b.budget)) {
  throw new AppError('Your enquiry contains an unsupported text sequence. Please edit the affected text and try again.');
 }
 const title=text(b.title,160), budget=text(b.budget||'',100,0);
 const prefix = b.engagement ? 'Engagement: '+choice(b.engagement,['focused','complete','ongoing'])+'\n\n' : '';
 const message = text(b.description, b.engagement ? 4800 : 5000, 10);

 let i = uid();
 if (b.requestKey !== undefined) {
  const key = text(b.requestKey, 80, 16);
  if (!/^[a-zA-Z0-9-]+$/.test(key)) throw new AppError('Invalid request key.');
  i = await requestId(u.id, key);
 }
 const lookup = 'SELECT user_id,service,title,description,budget FROM requests WHERE id=? AND user_id=?';
 const blocked = env.ENQUIRY_SPAM_PROTECTION_ENABLED === 'true' && !hasEnquiryContent(message);
 const description = prefix + message;
 let stored: {user_id:string; service:string; title:string; description:string; budget:string} | null;
 if (blocked) {
  // Honour matching requests saved before enforcement, without writing a new audit.
  stored = b.requestKey === undefined ? null : await one(lookup, i, u.id);
  if (!stored) throw new AppError('Please describe your project using words or symbols we can read.');
 } else {
  await db().batch([
   stmt('INSERT INTO audit (id,user_id,action,target,created) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM requests WHERE id=?)',uid(),u.id,'Request submitted',i,now(),i),
   stmt('INSERT OR IGNORE INTO requests (id,user_id,service,title,description,budget,created) VALUES (?,?,?,?,?,?,?)',i,u.id,service.title,title,description,budget,now())
  ]);
  stored = await one(lookup, i, u.id);
  if (!stored) throw new AppError('Could not save your request. Please retry.',503);
 }
 if(stored.user_id!==u.id||stored.service!==service.title||stored.title!==title||stored.description!==description||stored.budget!==budget)throw new AppError('This brief was already submitted with different details. Check your workspace before starting a new request.',409);
 return json({ok:true,id:i});
}
case 'quote': {admin(u);const r=await owned('requests',id(),u);if(['accepted','declined','cancelled'].includes(r.status))throw new AppError('This request is closed.');const value=amount(b.amount);if(value===0)throw new AppError('Quotation amount must be greater than zero.');await db().batch([stmt('UPDATE requests SET amount=?,currency=?,quote=?,status=? WHERE id=?',value,currency(),text(b.quote,5000,10),'quoted',r.id),auditStatement(u,'Quotation issued',r.id)]);break;}
case 'reviewRequest':{admin(u);const r=await owned('requests',id(),u);if(r.status!=='new')throw new AppError('Only new requests can be marked under review.');await db().batch([stmt("UPDATE requests SET status='reviewing' WHERE id=?",r.id),auditStatement(u,'Request under review',r.id)]);break;}
case 'quoteDecision':{const r=await owned('requests',id(),u);if(r.user_id!==u.id)throw new AppError('Only the client can decide on a quotation.',403);const decision=choice(b.decision,['accepted','declined']);if(r.status==='accepted'&&decision==='accepted')return json({ok:true});if(r.status!=='quoted')throw new AppError('This quotation is no longer awaiting a decision.');const batch=[stmt('UPDATE requests SET status=? WHERE id=? AND status=?',decision,r.id,'quoted')];if(decision==='accepted'){const p='project-'+r.id;batch.push(stmt('INSERT OR IGNORE INTO projects (id,request_id,user_id,title,created) SELECT ?,id,user_id,title,? FROM requests WHERE id=? AND status=?',p,now(),r.id,'accepted'),stmt('INSERT OR IGNORE INTO invoices (id,user_id,project_id,description,amount,currency,created) SELECT ?,user_id,?,title,amount,currency,? FROM requests WHERE id=? AND status=?','invoice-'+r.id,p,now(),r.id,'accepted'));}batch.push(auditStatement(u,'Quote '+decision,r.id));await db().batch(batch);break;}
case 'project': {admin(u);const p=await owned('projects',id(),u);await db().batch([stmt('UPDATE projects SET status=?,due=?,notes=? WHERE id=?',choice(b.status,['planning','in_progress','review','completed','on_hold']),date(b.due),text(b.notes||'',5000,0),p.id),auditStatement(u,'Project updated',p.id)]);break;}
case 'milestone': {
 admin(u);
 const project=await owned('projects',text(b.projectId,100),u);
 const m=await creationId('milestone',project.id);
 const title=text(b.title,200), due=date(b.due);
 if (hasUnpairedSurrogate(title)) throw new AppError('Invalid milestone text.');
 await db().batch([
  stmt('INSERT INTO audit (id,user_id,action,target,created) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM milestones WHERE id=?)',uid(),u.id,'Milestone added',project.id,now(),m),
  stmt('INSERT INTO milestones (id,project_id,title,due) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING',m,project.id,title,due),
 ]);
 // Status can change after creation. Only compare immutable creation fields.
 const saved=await one('SELECT title,due FROM milestones WHERE id=? AND project_id=?',m,project.id);
 if (!saved) throw new AppError('Could not confirm milestone. Retry here.',503);
 if (saved.title!==title || saved.due!==due) throw new AppError('This operation already saved a different milestone.',409);
 return json({ok:true,id:m});
}
case 'milestoneStatus':{admin(u);const m=await one('SELECT * FROM milestones WHERE id=?',id());if(!m)throw new AppError('Milestone not found.',404);await db().batch([stmt('UPDATE milestones SET status=? WHERE id=?',choice(b.status,['pending','in_progress','completed']),m.id),auditStatement(u,'Milestone updated',m.project_id)]);break;}
case 'service':{admin(u);const i=b.id?text(b.id,100):uid();await db().batch([stmt('INSERT INTO services (id,title,category,description,active) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,category=excluded.category,description=excluded.description,active=excluded.active',i,text(b.title,120),choice(b.category,serviceCategories),text(b.description,1500,10),b.active?1:0),auditStatement(u,'Service updated',i)]);break;}
case 'course':{admin(u);const i=b.id?text(b.id,100):uid();const count=await one('SELECT count(*) n FROM lessons WHERE course_id=?',i);if(b.published&&!count.n)throw new AppError('Add at least one lesson before publishing.');const old=await one('SELECT * FROM courses WHERE id=?',i);if(old&&(old.amount!==b.amount||old.currency!==b.currency)){const open=await one("SELECT count(*) n FROM invoices WHERE course_id=? AND status='unpaid'",i);if(open.n)throw new AppError('Settle outstanding course invoices before changing its price.');}await db().batch([stmt('INSERT INTO courses (id,title,description,category,level,amount,currency,published,created) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,category=excluded.category,level=excluded.level,amount=excluded.amount,currency=excluded.currency,published=excluded.published',i,text(b.title,160),text(b.description,4000,10),choice(b.category,['Technology','Business','Education']),choice(b.level,['Beginner','Intermediate','Advanced']),amount(b.amount),currency(),b.published?1:0,now()),auditStatement(u,'Course saved',i)]);return json({ok:true,id:i});}
case 'lessons':{const c=await one('SELECT * FROM courses WHERE id=?',id());if(!c)throw new AppError('Course not found.',404);const en=await one('SELECT * FROM enrollments WHERE course_id=? AND user_id=?',c.id,u.id);if(u.role!=='admin'&&!en)throw new AppError('Enrol to access this course.',403);return json({lessons:await all('SELECT * FROM lessons WHERE course_id=? ORDER BY position,id',c.id)});}
case 'lesson':{admin(u);const c=await one('SELECT * FROM courses WHERE id=?',text(b.courseId,100));if(!c)throw new AppError('Course not found.',404);const enrolled=await one('SELECT count(*) n FROM enrollments WHERE course_id=?',c.id);if(enrolled.n)throw new AppError('This course has enrolled learners. Create a new course edition to change its lessons.');const video=text(b.video||'',1500,0);if(video){try{if(new URL(video).protocol!=='https:')throw 0;}catch{throw new AppError('Video URL must use HTTPS.');}}const i=b.id?text(b.id,100):uid();const existing=await one('SELECT * FROM lessons WHERE id=?',i);if(existing&&existing.course_id!==c.id)throw new AppError('Lesson belongs to another course.');const position=Number(b.position);if(!Number.isInteger(position)||position<1||position>1000)throw new AppError('Choose a lesson order from 1 to 1000.');await db().batch([stmt('INSERT INTO lessons (id,course_id,title,content,video,position) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,video=excluded.video,position=excluded.position',i,c.id,text(b.title,200),text(b.content,20000,20),video,position),auditStatement(u,'Lesson saved',i)]);break;}
case 'enroll':{const c=await one('SELECT * FROM courses WHERE id=? AND published=1',id());if(!c)throw new AppError('Course is not available.',404);if(await one('SELECT id FROM enrollments WHERE user_id=? AND course_id=?',u.id,c.id))return json({ok:true});if(c.amount>0){await run('INSERT OR IGNORE INTO invoices (id,user_id,course_id,description,amount,currency,created) VALUES (?,?,?,?,?,?,?)','course-'+u.id+'-'+c.id,u.id,c.id,c.title,c.amount,c.currency,now());return json({ok:true,message:'A course invoice is ready. Contact the team to arrange payment; access opens after payment is verified.'});}await run('INSERT OR IGNORE INTO enrollments (id,user_id,course_id,created) VALUES (?,?,?,?)',uid(),u.id,c.id,now());break;}
case 'progress':{const l=await one('SELECT * FROM lessons WHERE id=?',id());if(!l)throw new AppError('Lesson not found.',404);const en=await one('SELECT * FROM enrollments WHERE user_id=? AND course_id=?',u.id,l.course_id);if(!en)throw new AppError('Enrol in this course first.',403);await run('INSERT OR IGNORE INTO progress (id,user_id,lesson_id,created) VALUES (?,?,?,?)',uid(),u.id,l.id,now());await run('UPDATE enrollments SET certificate=COALESCE(certificate,?),completed=COALESCE(completed,?) WHERE id=? AND NOT EXISTS (SELECT 1 FROM lessons l WHERE l.course_id=? AND NOT EXISTS (SELECT 1 FROM progress p WHERE p.lesson_id=l.id AND p.user_id=?))','CN-'+uid().slice(0,12).toUpperCase(),now(),en.id,l.course_id,u.id);break;}
case 'recordPayment':{admin(u);const i=await owned('invoices',id(),u);if(i.status==='paid')return json({ok:true});if(i.checkout_expires&&i.checkout_expires>Math.floor(Date.now()/1000))throw new AppError('An online checkout is active. Wait for it to expire before recording a manual payment.');const ref=text(b.reference,200,4);const batch=[stmt("UPDATE invoices SET status='paid',reference=?,paid_at=? WHERE id=? AND status='unpaid'",ref,now(),i.id)];if(i.course_id)batch.push(stmt('INSERT OR IGNORE INTO enrollments (id,user_id,course_id,created) SELECT ?,user_id,course_id,? FROM invoices WHERE id=? AND status=?',uid(),now(),i.id,'paid'));batch.push(auditStatement(u,'Manual payment verified',i.id));await db().batch(batch);break;}
case 'ticket':{const i=uid();await db().batch([stmt('INSERT INTO tickets (id,user_id,subject,created) VALUES (?,?,?,?)',i,u.id,text(b.subject,160),now()),stmt('INSERT INTO replies (id,ticket_id,user_id,body,created) VALUES (?,?,?,?,?)',uid(),i,u.id,text(b.body,5000,10),now())]);break;}
case 'reply': {
 const t=await owned('tickets',id(),u);
 if (u.role!=='admin' && b.operationKey===undefined && b.expectedAccountId===undefined) {
  if(t.status==='closed')throw new AppError('Reopen the ticket before replying.');
  await run('INSERT INTO replies (id,ticket_id,user_id,body,created) VALUES (?,?,?,?,?)',uid(),t.id,u.id,text(b.body,5000),now());
  break;
 }
 const reply=await creationId('reply',t.id);
 const body=text(b.body,5000);
 if (hasUnpairedSurrogate(body)) throw new AppError('Invalid reply text.');
 // Check openness at insertion, but allow a prior success to be confirmed after closure.
 await run(`INSERT INTO replies (id,ticket_id,user_id,body,created)
  SELECT ?,id,?,?,? FROM tickets WHERE id=? AND status='open' ON CONFLICT(id) DO NOTHING`,reply,u.id,body,now(),t.id);
 const saved=await one('SELECT body FROM replies WHERE id=? AND ticket_id=? AND user_id=?',reply,t.id,u.id);
 if (!saved) throw new AppError('Reopen the ticket before replying.');
 if (saved.body!==body) throw new AppError('This operation already saved a different reply.',409);
 return json({ok:true,id:reply});
}
case 'ticketStatus':{const t=await owned('tickets',id(),u);await run('UPDATE tickets SET status=? WHERE id=?',choice(b.status,['open','closed']),t.id);break;}
case 'userRole':{admin(u);const target=await one('SELECT * FROM users WHERE id=?',id());if(!target)throw new AppError('User not found.',404);if(target.role==='admin')throw new AppError('Owner permissions cannot be changed here.');await db().batch([stmt('UPDATE users SET role=? WHERE id=?',choice(b.role,['client','student']),target.id),auditStatement(u,'User role updated',target.id)]);break;}
case 'starterCourse':{admin(u);const c='digital-project-foundations';await db().batch([stmt('INSERT OR IGNORE INTO courses (id,title,description,category,level,amount,currency,published,created) VALUES (?,?,?,?,?,?,?,?,?)',c,'Planning your first digital project','A practical, text-based introduction to defining goals, writing requirements and preparing a useful project brief.','Technology','Beginner',0,'INR',1,now()),stmt('INSERT OR IGNORE INTO lessons (id,course_id,title,content,position) VALUES (?,?,?,?,?)','foundation-goals',c,'Define the problem before the solution','Start with a person and a problem. Identify who will use your product, what they need to accomplish, and where the current process fails.\n\nA useful goal is measurable. Instead of “we need a better website”, write “help visitors understand our services and submit a complete enquiry in under three minutes.”\n\nExercise: Write a problem statement in this format: [Audience] needs to [task] because [reason]. Then list one way you will know the problem is solved.',1),stmt('INSERT OR IGNORE INTO lessons (id,course_id,title,content,position) VALUES (?,?,?,?,?)','foundation-scope',c,'Turn goals into a realistic scope','Separate essential workflows from optional improvements. A workflow has a starting point, an action and an outcome. For an enquiry portal, this might be: visitor selects a service, submits requirements, and receives a tracking reference.\n\nDocument acceptance criteria. For example: required fields are validated, the request is saved, the client can view its status, and only authorised staff can update the quotation.\n\nExercise: Choose three essential workflows. Write the outcome and acceptance criteria for each. Leave optional features in a later-release list.',2),stmt('INSERT OR IGNORE INTO lessons (id,course_id,title,content,position) VALUES (?,?,?,?,?)','foundation-launch',c,'Prepare for a responsible launch','A launch checklist should cover content, access control, responsive behaviour, data recovery and support. Test using separate client and administrator accounts. Confirm that one client cannot read another client’s records.\n\nDecide who owns updates, who responds to enquiries and how issues are reported. Do not enable real payments until provider configuration and payment verification have been tested.\n\nExercise: Write a one-page brief containing your audience, goal, three workflows, success criteria and launch responsibilities. Use this brief in your first project discussion.',3),auditStatement(u,'Foundation course published',c)]);break;}
default:throw new AppError('Unknown action.');}
return json({ok:true});}catch(e){return fail(e);}}
