import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

function migration(fresh) {
  const read = path => readFileSync('drizzle/'+path,'utf8');
  const entries = JSON.parse(read('meta/_journal.json')).entries;
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for (const entry of entries.slice(0,3)) db.exec(read(entry.tag+'.sql'));
  const insert = suffix => db.exec(`
    INSERT INTO users(id,email,name,created) VALUES ('u${suffix}','demo${suffix}@example.test','Demo','1');
    INSERT INTO requests(id,user_id,service,title,description,created) VALUES ('r${suffix}','u${suffix}','web','Title','Details','1');
    INSERT INTO projects(id,request_id,user_id,title,created) VALUES ('p${suffix}','r${suffix}','u${suffix}','Title','1');
    INSERT INTO invoices(id,user_id,project_id,description,amount,currency,created) VALUES ('i${suffix}','u${suffix}','p${suffix}','Title',500,'INR','1');`);
  insert('old');
  const rows = table => db.prepare('SELECT * FROM '+table).all();
  const snapshot = ['users','requests','projects','invoices'].map(rows);
  assert.equal(entries[3].tag,'0003_crm_revisions');
  db.exec(read(entries[3].tag+'.sql'));
  const old = JSON.parse(read('meta/0002_snapshot.json'));
  const next = JSON.parse(read('meta/0003_snapshot.json'));
  assert.equal(next.prevId,old.id);
  assert.notEqual(next.id,old.id);
  const schema = readFileSync('db/schema.ts','utf8');
  for (const [i,table] of ['users','requests','projects','invoices'].entries()) {
    const key = table==='users'?'role_revision':'revision';
    if (table!=='invoices') {
      snapshot[i][0][key]=0;
      assert.ok(schema.split('\n').find(line=>line.startsWith('export const '+table+'=')).includes("integer('"+key+"').notNull().default(0)"));
      old.tables[table].columns[key]={name:key,type:'integer',notNull:true,primaryKey:false,autoincrement:false,default:0};
    }
    assert.deepEqual(rows(table),snapshot[i]);
    const info = database => database.prepare('PRAGMA table_info('+table+')').all();
    assert.deepEqual(info(db),info(fresh));
  }
  assert.deepEqual(old.tables,next.tables);
  insert('new');
  assert.throws(()=>db.exec("UPDATE projects SET request_id='rold' WHERE id='pnew'"),/UNIQUE/);
  assert.throws(()=>db.exec("UPDATE invoices SET project_id='pold' WHERE id='inew'"),/UNIQUE/);
  assert.throws(()=>db.exec("UPDATE projects SET user_id='missing'"),/FOREIGN KEY/);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  db.close();
  console.log('PASS CRM migration, compatibility, indexed relationships and metadata');
}

export async function testCRM({sql,bindings,as,post,createWorkspace,scope,identities,send}) {
  migration(sql);
  const row = (table,id) => sql.prepare('SELECT * FROM '+table+' WHERE id=?').get(id);
  const audits = id => sql.prepare('SELECT count(*) n FROM audit WHERE target=?').get(id).n;
  const request = async () => {
    as('alice');
    const result = await post({action:'request',service:'website',title:'Revision test',description:'Build a synthetic CRM fixture'});
    as('owner');
    return result.id;
  };
  const quote = (id,expectedRevision,amount=4500) => ({action:'quote',id,expectedRevision,expectedAccountId:'owner',
    amount,currency:'USD',quote:'Design and delivery'});
  const review = (id,expectedRevision) => ({action:'reviewRequest',id,expectedRevision,expectedAccountId:'owner'});
  const decide = (id,expectedRevision,decision='accepted') => ({action:'quoteDecision',id,expectedRevision,decision,expectedAccountId:'alice'});
  const db = bindings.DB;
  // Hold both independent reads at the write boundary, then serialize like SQLite.
  async function race(first,second,expected=[200,409]) {
    const original = db.batch;
    const gates = [Promise.withResolvers(),Promise.withResolvers()];
    const pending = [];
    db.batch = statements => {
      const i=pending.length;
      pending.push(statements);
      return gates[i].promise;
    };
    try {
      const results=[];
      for (const payload of [first,second]) {
        results.push(scope.run(identities[payload.expectedAccountId],()=>send(payload)));
        await new Promise(resolve=>setImmediate(resolve));
      }
      assert.equal(pending.length,2);
      for (const [i,statements] of pending.entries()) gates[i].resolve(await original(statements));
      assert.deepEqual((await Promise.all(results)).map(r=>r.status),expected);
    } finally {db.batch=original;}
  }
  const id = await request();
  const baseline = audits(id);
  for (const rev of [undefined,null,'0',false,-1,0.1,Number.MAX_SAFE_INTEGER,2**53]) await post(review(id,rev),409);
  await post({...review(id,0),expectedAccountId:'bob'},409);
  assert.equal(audits(id),baseline);
  assert.equal((await post(review(id,0))).revision,1);
  assert.equal(row('requests',id).revision,1);
  await post(review(id,1),409);
  assert.equal(row('requests',id).revision,1);
  assert.equal(audits(id),baseline+1);
  await post(quote(id,1));
  assert.equal((await post(quote(id,2))).outcome,'unchanged');
  assert.equal(audits(id),baseline+2);
  await post(quote(id,2,6500));
  await post(quote(id,3));
  as('alice');
  await post(decide(id,2),409);
  assert.equal(row('requests',id).status,'quoted');
  assert.equal(audits(id),baseline+4);
  as('owner');
  await post(quote(id,2,1200),409);
  await race(quote(id,4,7300),decide(id,4));
  const effects = () => ['projects','invoices'].map(table=>sql.prepare('SELECT count(*) n FROM '+table).get().n);
  const previous = effects();
  await race(decide(id,5),decide(id,5));
  assert.deepEqual(effects(),previous.map(n=>n+1));
  const concurrent = await request();
  await post(quote(concurrent,0));
  await race(decide(concurrent,1),review(concurrent,1));
  assert.equal(row('requests',concurrent).status,'accepted');
  const inverse = await request();
  await post(quote(inverse,0));
  await race(decide(inverse,1),quote(inverse,1,9600));
  assert.equal(row('invoices','invoice-'+inverse).amount,4500);
  const project = 'project-'+id;
  const invoice = row('invoices','invoice-'+id);
  assert.deepEqual([invoice.project_id,invoice.user_id,invoice.amount,invoice.currency],[project,'alice',7300,'USD']);
  assert.equal(row('projects',project).request_id,id);
  assert.equal(audits(id),baseline+6);
  as('alice');
  assert.equal((await post(decide(id,5))).outcome,'confirmed');
  await post(decide(id,6,'declined'),409);
  as('owner');
  await post(review(id,6),409);
  await post(quote(id,6),409);
  assert.equal(audits(id),baseline+6);
  const other=await request();
  await race(quote(other,0),review(other,0));
  await race(decide(other,1,'declined'),decide(other,1));
  assert.equal(row('requests',other).status,'declined');
  assert.equal(row('projects','project-'+other),undefined);
  await post(quote(other,2),409);
  const rollback=await request();
  await post(quote(rollback,0));
  const total=audits(rollback);
  as('alice');
  // Compare all affected tables after the production handler returns, including
  // unrelated rows. Hash snapshots so an assertion never dumps profile data.
  const snapshot = () => createHash('sha256').update(JSON.stringify(
    ['requests','projects','invoices','audit','users'].map(table =>
      sql.prepare('SELECT * FROM '+table+' ORDER BY id').all())
  )).digest('hex');
  async function inject(payload, trigger, status=503) {
    const before=snapshot();
    sql.exec('CREATE TEMP TRIGGER injected '+trigger+' END');
    let response;
    try { response=await send(payload); }
    finally { sql.exec('DROP TRIGGER injected'); }
    assert.equal(snapshot(),before,'partial commit: '+trigger);
    assert.equal(response.status,status,trigger);
    assert.notEqual((await response.json()).ok,true);
    console.log('PASS CRM injection',trigger,'HTTP',status,'persisted state unchanged');
  }
  async function failWrite(payload,table,event='UPDATE') {
    await inject(payload,`BEFORE ${event} ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic');`);
    // An ignored marker elects no winner. Other ignored writes must abort.
    await inject(payload,`BEFORE ${event} ON ${table} BEGIN SELECT RAISE(IGNORE);`,table==='audit'?409:503);
  }
  const acceptance=decide(rollback,1);
  for (const [table,event] of [['audit','INSERT'],['requests','UPDATE'],['projects','INSERT'],['invoices','INSERT']]) {
    await failWrite(acceptance,table,event);
  }
  // Suppress both inserts to exercise the guard independently of the invoice FK.
  sql.exec('CREATE TEMP TRIGGER skipInvoice BEFORE INSERT ON invoices BEGIN SELECT RAISE(IGNORE); END');
  try { await inject(acceptance,'BEFORE INSERT ON projects BEGIN SELECT RAISE(IGNORE);'); }
  finally { sql.exec('DROP TRIGGER skipInvoice'); }
  // All statements still report one affected row in these cases.
  for (const [table,event,change] of [
    ['requests','UPDATE',"status='declined'"],
    ['requests','UPDATE','revision=revision+1'],
    ['requests','UPDATE','amount=amount+1'],
    ['projects','INSERT',"user_id='bob'"],
    ['projects','INSERT',"status='completed'"],
    ['invoices','INSERT','amount=amount+1'],
    ['invoices','INSERT',"currency='EUR'"],
    ['invoices','INSERT',"user_id='bob'"],
    ['invoices','INSERT','project_id=NULL'],
    ['invoices','INSERT',"status='paid'"],
    ['invoices','INSERT',"description='unexpected'"],
    ['invoices','INSERT',"id='unexpected-invoice'"],
    ['audit','INSERT',"action='Incorrect action'"],
    ['audit','INSERT',"user_id='bob'"],
    ['audit','INSERT',"target='incorrect'"],
  ]) {
    await inject(acceptance,`AFTER ${event} ON ${table} BEGIN UPDATE ${table} SET ${change} WHERE id=NEW.id;`);
  }
  await failWrite(decide(rollback,1,'declined'),'requests');
  console.log('PASS CRM SQL aborts, ignored writes and inconsistent effects preserve persisted state');
  as('owner');
  const normalBatch = db.batch;
  // Simulate a zero-row result for the dependent write, without committing any rows.
  db.batch = async statements => statements.map((_,i)=>({meta:{changes:i===0?1:0}}));
  await post(quote(rollback,1,9800),409);
  db.batch = normalBatch;
  db.batch = async statements => {
    sql.exec("UPDATE users SET role='client' WHERE id='owner'");
    try { return await normalBatch(statements); }
    finally { sql.exec("UPDATE users SET role='admin' WHERE id='owner'"); }
  };
  await post(quote(rollback,1,9800),409);
  db.batch = normalBatch;
  assert.equal(audits(rollback),total);
  assert.equal(row('requests',rollback).amount,4500);
  as('alice');
  const acceptedProject='project-'+rollback;
  const acceptedInvoice='invoice-'+rollback;
  assert.equal((await post(acceptance)).outcome,'saved');
  const accepted=row('requests',rollback);
  const created=row('projects',acceptedProject);
  const bill=row('invoices',acceptedInvoice);
  assert.deepEqual([accepted.status,accepted.revision,accepted.user_id],['accepted',2,'alice']);
  assert.deepEqual([created.request_id,created.user_id,created.status,created.revision],[rollback,'alice','planning',0]);
  assert.deepEqual([bill.project_id,bill.user_id,bill.amount,bill.currency,bill.status,bill.course_id],
    [acceptedProject,'alice',4500,'USD','unpaid',null]);
  assert.equal(audits(rollback),total+1);
  assert.equal(sql.prepare("SELECT count(*) n FROM audit WHERE user_id='alice' AND target=? AND action='Quote accepted'").get(rollback).n,1);
  const committed=snapshot();
  assert.equal((await post(acceptance)).outcome,'confirmed');
  await post(decide(rollback,1,'declined'),409);
  assert.equal(snapshot(),committed);
  const pendingReview=await request();
  await failWrite(review(pendingReview,0),'requests');
  await post(review(pendingReview,0));
  await failWrite(quote(pendingReview,1),'requests');
  await inject(quote(pendingReview,1),"AFTER UPDATE ON requests BEGIN UPDATE requests SET currency='EUR' WHERE id=NEW.id;");
  await post(quote(pendingReview,1));
  as('alice');
  const edit=(expectedRevision,notes)=>({action:'project',id:project,expectedAccountId:'owner',expectedRevision,status:'planning',notes});
  await post(edit(0,'test'),403);
  as('owner');
  await failWrite(edit(0,'first'),'projects');
  await inject(edit(0,'first'),"AFTER UPDATE ON projects BEGIN UPDATE projects SET notes='wrong' WHERE id=NEW.id;");
  await race(edit(0,'first'),edit(0,'second'));
  assert.equal(row('projects',project).notes,'first');
  await post(edit(1,''));
  await post(edit(0,'obsolete'),409);
  assert.equal((await post(edit(2,''))).outcome,'unchanged');
  assert.equal(audits(project),2);
  const role=(expectedRevision,value)=>({action:'userRole',expectedAccountId:'owner',id:'bob',role:value,expectedRevision});
  await post({...role(0,'client'),id:'owner'},400);
  await failWrite(role(0,'student'),'users');
  await inject(role(0,'student'),"AFTER UPDATE ON users BEGIN UPDATE users SET role='client' WHERE id=NEW.id;");
  console.log('PASS CRM retry, replay, review, quote, project and role postconditions');
  await race(role(0,'student'),role(0,'student'));
  as('bob');
  const profile={action:'profile',expectedAccountId:'bob',name:'Bob Test',role:'client'};
  await post({...profile,expectedRevision:0},409);
  await post({...profile,expectedRevision:1});
  as('owner');
  await post(role(0,'student'),409);
  assert.equal(row('users','bob').role_revision,2);
  assert.equal((await post(role(2,'client'))).outcome,'unchanged');
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('PASS CRM transitions, three ABA cases, concurrent decisions, roles, rollback and audit consistency');

  let account='owner',offline=false;
  const saved=[];
  const workspace=createWorkspace({
    load:async()=>{if(offline)throw Error('offline');return {user:{id:account}};},
    apply(){},changed(){},error:assert.fail,saved:(...args)=>saved.push(args),
  });
  await workspace.start();
  assert.equal(workspace.beginInline(),true);
  assert.equal(workspace.beginInline(),false);
  workspace.endInline();
  assert.equal(workspace.beginInline(),true);
  workspace.endInline();
  const form=transport=>workspace.change('owner','project',project,2,transport);
  const input={status:'planning',notes:'Keep notes'};
  for (const status of [400,409,429,503,200,0]) {
    let calls=0;
    const change=form(async body=>{
      calls++;
      assert.equal(body.notes,input.notes);
      if (!status) throw Error('lost');
      return Response.json({ok:true,id:'other'},{status});
    });
    const pending=change.submit(input);
    assert.equal(change.submit(input),pending);
    await assert.rejects(pending);
    assert.equal(calls,1);
    assert.equal(change.owns(),true);
  }
  const decision=workspace.change('owner','quoteDecision',id,5,async()=>Response.json({
    ok:true,id,action:'quoteDecision',decision:'declined',account:'owner',expectedRevision:5,revision:6,outcome:'saved',
  }));
  await assert.rejects(decision.submit({decision:'accepted'}),/unconfirmed/);
  offline=true;
  const valid=form(send);
  await valid.submit(input);
  assert.deepEqual(saved,[[valid.key,true,'saved']]);
  offline=false;
  for(const reason of ['replace','account']){
    const delay=Promise.withResolvers();
    const stale=workspace.change('owner','project',project,3,()=>delay.promise);
    const done=stale.submit(input);
    if(reason==='replace') form(send);
    else {account='alice';await workspace.refresh();}
    delay.resolve(Response.json({ok:true,id:project,account:'owner',expectedRevision:3,revision:4,outcome:'saved',action:'project'}));
    await done;
    assert.equal(saved.length,1);
  }
  console.log('PASS CRM controller guard, failure feedback, refresh and obsolete responses');
}
