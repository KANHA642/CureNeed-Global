import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';

function migration(fresh) {
  const read = file => readFileSync('drizzle/'+file,'utf8');
  const entries = JSON.parse(read('meta/_journal.json')).entries;
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for (const e of entries.slice(0,4)) db.exec(read(e.tag+'.sql'));
  db.exec(`INSERT INTO users(id,email,name,created) VALUES ('u','u@example.test','Demo','1');
    INSERT INTO services(id,title,category,description) VALUES ('slug','Existing','Research','Brief');
    INSERT INTO courses(id,title,category,description,created) VALUES ('c','Course','Education','Text','1');
    INSERT INTO lessons(id,course_id,title,content,position) VALUES ('l','c','Lesson','Text',1);
    INSERT INTO enrollments(id,course_id,user_id,created) VALUES ('e','c','u','1')`);
  const tables=['services','courses','lessons','enrollments'];
  const rows=t=>db.prepare('SELECT * FROM '+t).all();
  const prior=tables.map(rows);
  assert.equal(entries[4].tag,'0004_catalogue_integrity');
  db.exec(read(entries[4].tag+'.sql'));
  for(const [i,t] of tables.entries()){
    if(i<3) prior[i][0].revision=0;
    assert.deepEqual(rows(t),prior[i]);
  }
  const next=JSON.parse(read('meta/0004_snapshot.json'));
  const old=JSON.parse(read('meta/0003_snapshot.json'));
  assert.equal(next.prevId,old.id);
  for(const t of [...tables,'catalogue_creation_receipts']){
    const info=d=>d.prepare('PRAGMA table_info('+t+')').all();
    assert.deepEqual(info(db),info(fresh));
    assert.deepEqual(info(db).map(c=>c.name),Object.keys(next.tables[t].columns));
  }
  assert.equal(rows('catalogue_creation_receipts').length,0);
  const insert=db.prepare("INSERT INTO catalogue_creation_receipts VALUES ('op',?,'service','','slug','hash','1')");
  assert.throws(()=>insert.run('missing'),/FOREIGN KEY/);
  insert.run('u');
  assert.throws(()=>insert.run('u'),/UNIQUE/);
  assert.throws(()=>db.exec("UPDATE users SET id='other' WHERE id='u'"),/FOREIGN KEY/);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  db.close();
  console.log('PASS CAT migration, fresh schema, prior rows, references and uniqueness');
}

const admin={expectedAccountId:'owner'};
const starter={...admin,action:'starterCourse'};
const foundation='digital-project-foundations';
const fresh=payload=>({...payload,operationKey:crypto.randomUUID()});
const edit=(payload,id,expectedRevision,patch={})=>({...payload,operationKey:undefined,id,expectedRevision,...patch});
const service=fresh({...admin,action:'service',title:'Design study',category:'Research & Insights',
  description:'Synthetic research description',active:true});
const course=fresh({...admin,action:'course',title:'Course demo',description:'A synthetic programme',
  category:'Education',level:'Beginner',amount:3800,currency:'USD',published:false});
const lesson=courseId=>fresh({...admin,action:'lesson',courseId,title:'Lesson demo',
  position:1,content:'A practical synthetic example lesson.'});
const enroll=(id,amount,expectedRevision=1)=>({action:'enroll',expectedAccountId:'alice',id,amount,currency:'USD',expectedRevision});
const hash=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');

async function race({bindings,scope,identities,send},payloads,statuses){
  const db=bindings.DB, batch=db.batch, pending=[];
  const arrivals=payloads.map(()=>Promise.withResolvers());
  db.batch=statements=>{
    const gate=Promise.withResolvers();
    arrivals[pending.length].resolve();
    pending.push({statements,gate});
    return gate.promise;
  };
  try {
    const replies=[];
    for(const payload of payloads){
      replies.push(scope.run(identities[payload.expectedAccountId],()=>send(payload)));
      await Promise.race([arrivals[replies.length-1].promise,replies.at(-1)]);
    }
    assert.equal(pending.length,payloads.length);
    for(const {statements,gate} of pending) {
      try { gate.resolve(await batch(statements)); } catch(error) { gate.reject(error); }
    }
    const results=await Promise.all(replies);
    assert.deepEqual(results.map(r=>r.status),statuses);
    return Promise.all(results.map(r=>r.json()));
  } finally {db.batch=batch;}
}

export async function testFoundation(ctx) {
  const {sql,as,post}=ctx;
  as('owner');
  const count=()=>sql.prepare('SELECT count(*) n FROM audit WHERE target=?').get(foundation).n;
  const pair=await race(ctx,[starter,starter],[200,200]);
  assert.deepEqual(pair.map(r=>r.outcome),['saved','unchanged']);
  assert.equal(count(),1);
  const item=sql.prepare('SELECT * FROM courses WHERE id=?').get(foundation);
  await post(edit({...course,...item},foundation,0,{title:'Custom foundation'}));
  sql.exec("DELETE FROM lessons WHERE id='foundation-scope'");
  assert.equal((await post(starter)).outcome,'saved');
  assert.equal(sql.prepare('SELECT title FROM courses WHERE id=?').get(foundation).title,'Custom foundation');
  assert.equal(count(),3);
  await post(edit({...course,...item},foundation,1));
  console.log('PASS CAT foundation race, partial repair, edits and no-op audits');
}

export async function testCatalogue(ctx){
  const {sql,bindings,as,post,createWorkspace,send,get}=ctx;
  migration(sql);
  as('owner');
  const row=(table,id)=>sql.prepare('SELECT * FROM '+table+' WHERE id=?').get(id);
  const count=(table)=>sql.prepare('SELECT count(*) n FROM '+table).get().n;
  const receipts='catalogue_creation_receipts';
  const counts=()=>['services','courses','lessons',receipts,'audit'].map(count);
  const audits=id=>sql.prepare('SELECT count(*) n FROM audit WHERE target=?').get(id).n;
  const n=audits(foundation);
  await post(starter);
  assert.equal(audits(foundation),n);
  const override=edit(service,'customer-research',0);
  await race(ctx,[override,{...override,title:'Competing'}],[200,409]);
  assert.equal(row('services',override.id).revision,1);
  assert.equal(audits(override.id),1);
  await post({...override,id:'non-existent'},409);
  for(const expectedRevision of [null,-1,0.5,'1',2**53,undefined]) await post({...override,expectedRevision},409);
  const stored=(await get()).data.services.find(s=>s.id===override.id);
  assert.equal(stored.title,service.title);
  const hidden=edit(service,'saas',0);
  await post(hidden);
  assert.equal((await get()).data.services.find(s=>s.id==='saas').hidden,true);
  const parent=(await post(fresh(course))).id;
  for(const payload of [service,{...course,operationKey:service.operationKey},lesson(parent)]){
    const table=payload.action+'s', start=count(table), initial=count(receipts);
    const [first,second]=await race(ctx,[payload,payload],[200,200]);
    assert.deepEqual(first,second);
    assert.equal(first.id,payload.action+'-'+hash(['owner',payload.action,payload.courseId||'',payload.operationKey]));
    assert.equal(count(table),start+1);
    assert.equal(count(receipts),initial+1);
    assert.equal(audits(first.id),1);
    const receipt=sql.prepare('SELECT * FROM catalogue_creation_receipts WHERE operation_id=?').get(first.id);
    assert.match(receipt.payload_hash,/^[a-f0-9]{64}$/);
    assert.equal(receipt.record_id,first.id);
    await post(edit(payload,first.id,0,{title:'Edited'}));
    assert.equal(row(table,first.id).revision,1);
    assert.deepEqual(await post(payload),first);
    await post({...payload,title:'Edited'},409);
    assert.equal(row(table,first.id).title,'Edited');
    await post(edit(payload,first.id,1));
    await post(edit(payload,first.id,0,{title:'Obsolete'}),409);
    assert.equal((await post(edit(payload,first.id,2))).outcome,'unchanged');
    assert.equal(audits(first.id),3);
    assert.notEqual((await post(fresh(payload))).id,first.id);
    as('alice');
    await post(payload,403);
    as('owner');
  }
  await post({...course,expectedAccountId:'alice'},409);
  as('bob');
  sql.exec("UPDATE users SET role='admin' WHERE id='bob'");
  const distinct=await post({...service,expectedAccountId:'bob'});
  assert.equal(distinct.id,'service-'+hash(['bob','service','',service.operationKey]));
  sql.exec("UPDATE users SET role='client' WHERE id='bob'");
  as('owner');
  const other=(await post(fresh(course))).id;
  const l=lesson(other);
  const a=await post(l);
  const b=await post({...l,courseId:parent});
  assert.notEqual(a.id,b.id);
  await post(edit(l,b.id,0),409);
  const conflict=fresh(service);
  await race(ctx,[conflict,{...conflict,title:'Conflict'}],[200,409]);
  for(const table of ['audit','services',receipts]){
    for(const failure of ["ABORT,'forced'",'IGNORE']){
      const before=counts();
      sql.exec(`CREATE TEMP TRIGGER fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(${failure}); END`);
      await post(fresh(service),failure==='IGNORE' && table==='audit'?409:503);
      sql.exec('DROP TRIGGER fault');
      assert.deepEqual(counts(),before);
    }
  }
  const unchanged=counts();
  sql.exec('CREATE TEMP TRIGGER skip BEFORE UPDATE ON services BEGIN SELECT RAISE(IGNORE); END');
  await post({...override,expectedRevision:1,title:'Ignored'},503);
  sql.exec('DROP TRIGGER skip');
  assert.equal(row('services',override.id).title,service.title);
  assert.deepEqual(counts(),unchanged);
  const original=bindings.DB.batch;
  bindings.DB.batch=async statements=>{
    sql.exec("UPDATE users SET role='client' WHERE id='owner'");
    return original(statements);
  };
  try {
    for (const payload of [fresh(service),service]) {
      await post(payload,409);
      sql.exec("UPDATE users SET role='admin' WHERE id='owner'");
    }
  } finally {
    bindings.DB.batch=original;
    sql.exec("UPDATE users SET role='admin' WHERE id='owner'");
  }
  assert.deepEqual(counts(),unchanged);
  console.log('PASS CAT durable identity, replay after edits, ABA, override race and SQL abort/ignore rollback');

  const publish=id=>post(edit(course,id,0,{published:true}));
  const empty=(await post(fresh(course))).id;
  await post(edit(course,empty,0,{published:true}),409);
  as('alice');
  await post(enroll(other,3800,0),409);
  as('owner');
  await publish(other);
  const price=edit(course,other,1,{published:true,amount:6300});
  as('alice');
  await post({...enroll(other,3800),currency:'INR'},409);
  await post(enroll(other,0),409);
  as('owner');
  await race(ctx,[price,enroll(other,3800)],[200,409]);
  assert.equal(sql.prepare('SELECT count(*) n FROM invoices WHERE course_id=?').get(other).n,0);
  await race(ctx,[enroll(other,6300,2),{...price,expectedRevision:2,amount:1}],[200,409]);
  const invoice=sql.prepare('SELECT * FROM invoices WHERE course_id=?').get(other);
  assert.deepEqual([invoice.user_id,invoice.amount,invoice.currency],['alice',6300,'USD']);
  assert.equal(row('courses',other).amount,6300);
  as('alice');
  assert.equal((await post(enroll(other,6300,2))).outcome,'invoice');
  await post({action:'lessons',id:other},403);
  as('owner');
  await post(edit(course,parent,0,{amount:0,published:true}));
  const reversed=(await post(fresh(course))).id;
  const originalLesson=lesson(reversed);
  const target=await post(originalLesson);
  await post(edit(course,reversed,0,{amount:0,published:true}));
  await race(ctx,[edit(originalLesson,target.id,0,{title:'Before enrollment'}),enroll(reversed,0)],[200,200]);
  assert.equal(row('lessons',target.id).title,'Before enrollment');
  await race(ctx,[enroll(parent,0),edit(l,b.id,0,{courseId:parent,title:'Blocked'})],[200,409]);
  await post(lesson(parent),409);
  const stable = row('lessons',b.id);
  assert.equal(stable.revision,0);
  assert.equal(row('lessons',b.id).title,l.title);
  assert.deepEqual(await post({...l,courseId:parent}),b);
  as('alice');
  assert.equal((await post(enroll(parent,0))).outcome,'enrolled');
  assert.ok((await post({action:'lessons',id:parent})).lessons.length);
  assert.equal(sql.prepare('SELECT count(*) n FROM invoices WHERE course_id=?').get(parent).n,0);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('PASS CAT publication, paid pricing races, free enrollment, access and locked lessons');

  as('owner');
  let offline=false;
  const saved=[];
  const workspace=createWorkspace({load:async()=>{if(offline)throw Error('offline');return {user:{id:'owner'}};},
    apply(){},changed(){},error:assert.fail,saved:(...args)=>saved.push(args)});
  await workspace.start();
  const open=transport=>workspace.change('owner','service','',0,transport);
  const input={title:service.title,description:service.description,category:service.category,active:true};
  const calls=[];
  const form=open(async body=>{
    calls.push(body);
    const response=await send(body);
    if(calls.length===1) throw Error('lost');
    return response;
  });
  const start=count('services');
  const pending=form.submit(input);
  assert.equal(form.submit(input),pending);
  await assert.rejects(pending,/unconfirmed/);
  assert.equal(calls.length,1);
  offline=true;
  await form.submit(input);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(count('services'),start+1);
  assert.deepEqual(saved,[[form.key,true,'created']]);
  offline=false;
  for(const status of [400,409,429,503,200]){
    let hits=0;
    const intent=open(async body=>{
      hits++;
      assert.equal(body.title,input.title);
      return Response.json({ok:true,id:'wrong',outcome:'created',revision:0,parent:'',account:'owner',action:'service'},{status});
    });
    await assert.rejects(intent.submit(input));
    assert.equal(intent.owns(),true);
    assert.equal(hits,1);
  }
  const delay=Promise.withResolvers();
  const stale=open(async body=>{const result=await send(body);await delay.promise;return result;});
  const saving=stale.submit(input);
  open(send);
  delay.resolve();
  await saving;
  assert.equal(saved.length,1);
  console.log('PASS CAT controller guards, lost response, feedback and obsolete completion');
}
