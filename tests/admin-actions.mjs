import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export async function testAdminActions({sql, bindings, as, post, createWorkspace, projectId, ticketId, send}) {
  as('owner');
  const operationKey = crypto.randomUUID();
  const identity = {expectedAccountId:'owner', operationKey};
  const milestone = {...identity, action:'milestone', projectId, title:'Review', due:'2026-12-16'};
  const reply = {...identity, action:'reply', id:ticketId, body:'Ready for review'};
  const count = table => sql.prepare('SELECT count(*) n FROM '+table).get().n;
  const audits = () => count("audit WHERE action='Milestone added'");
  const expected = (actor, action, parent) => action+'-'+createHash('sha256')
    .update(JSON.stringify([actor,action,parent,operationKey])).digest('hex');

  // Both handlers reach the write boundary before either batch commits.
  const db = bindings.DB;
  const batch = db.batch;
  const gate = Promise.withResolvers();
  let arrivals = 0;
  let tail = Promise.resolve();
  db.batch = async statements => {
    if (++arrivals === 2) gate.resolve();
    await gate.promise;
    tail = tail.then(() => batch(statements));
    return tail;
  };
  const initial = [count('milestones'), audits(), count('replies')];
  const [m, duplicate] = await Promise.all([post(milestone), post(milestone)]);
  db.batch = batch;
  assert.equal(arrivals,2);
  assert.deepEqual(m,duplicate);
  assert.equal(m.id,expected('owner','milestone',projectId));
  assert.equal(audits(),initial[1]+1);
  const [r, again] = await Promise.all([post(reply),post(reply)]);
  assert.deepEqual(r,again);
  assert.equal(r.id,expected('owner','reply',ticketId));
  await post({action:'milestoneStatus', id:m.id, status:'completed'});
  await post({action:'ticketStatus', id:ticketId, status:'closed'});
  for (const [payload,result,edited] of [[milestone,m,{due:''}],[reply,r,{body:'Edited'}]]) {
    assert.deepEqual(await post(payload),result);
    await post({...payload,...edited},409);
    await post({...payload,operationKey:undefined},400);
    await post({...payload,expectedAccountId:'bob'},409);
  }
  await post({...milestone,title:'Other'},409);
  await post({...reply,operationKey:crypto.randomUUID()},400);
  assert.deepEqual([count('milestones'),audits(),count('replies')],initial.map(n=>n+1));
  assert.equal(sql.prepare('SELECT status FROM milestones WHERE id=?').get(m.id).status,'completed');
  await post({action:'ticketStatus',id:ticketId,status:'open'});
  for (const [payload,result] of [[milestone,m],[reply,r]]) {
    const fresh = await post({...payload,operationKey:crypto.randomUUID()});
    assert.notEqual(fresh.id,result.id);
  }
  assert.deepEqual([count('milestones'),audits(),count('replies')],initial.map(n=>n+2));
  sql.exec("CREATE TEMP TRIGGER fail_creation BEFORE INSERT ON milestones BEGIN SELECT RAISE(ABORT,'rollback'); END");
  await post({...milestone,operationKey:crypto.randomUUID()},503);
  sql.exec('DROP TRIGGER fail_creation');
  assert.equal(audits(),initial[1]+2);
  await post({...reply,id:'absent'},404);
  await post({...milestone,projectId:'absent'},404);
  as('nobody');
  await post(reply,401);
  as('alice');
  await post(reply,403);
  await post(milestone,403);
  await post({action:'reply',id:ticketId,body:'Customer reply'});
  await post({action:'ticket',subject:'Another ticket',body:'New question'});
  const other = sql.prepare("SELECT id FROM tickets WHERE subject='Another ticket'").get().id;
  as('bob');
  await post(reply,404);
  sql.exec("UPDATE users SET role='admin' WHERE id='bob'");
  const second = await post({...reply,expectedAccountId:'bob'});
  assert.equal(second.id,expected('bob','reply',ticketId));
  sql.exec("UPDATE users SET role='client' WHERE id='bob'");
  as('owner');
  assert.equal((await post({...reply,id:other})).id,expected('owner','reply',other));
  const collision = {...reply,operationKey:crypto.randomUUID()};
  const raced = await Promise.all([send(collision),send({...collision,body:'Conflicting'})]);
  assert.deepEqual(raced.map(x=>x.status).sort(),[200,409]);

  for (const [payload,name] of [[reply,'RL_ADMIN_SUPPORT'],[milestone,'RL_ADMIN']]) {
    const old = bindings[name];
    bindings.RATE_LIMIT_ENABLED = 'true';
    bindings[name] = {limit:async () => ({success:false})};
    await post(payload,429);
    delete bindings[name];
    await post(payload,503);
    bindings[name] = old;
    bindings.RATE_LIMIT_ENABLED = 'false';
  }

  const saved = [];
  let account = 'owner', failRefresh = false;
  const workspace = createWorkspace({
    load:async () => {
      if (failRefresh) throw new Error('Offline');
      return {user:{id:account}};
    },
    changed(){}, apply(){}, error:assert.fail, saved:(...args)=>saved.push(args),
  });
  await workspace.start();
  const open = transport => workspace.open('owner',transport,{action:'reply',parent:ticketId});
  const input = {body:'Keep this text'};
  const sent = [];
  const before = count('replies');
  const intent = open(async payload => {
    sent.push(payload);
    const result = await send(payload);
    if (sent.length === 1) throw new Error('Response lost');
    return result;
  });
  const pending = intent.submit(input);
  assert.equal(intent.submit(input),pending);
  assert.equal(intent.submit(input),pending);
  await assert.rejects(pending,/Response lost/);
  assert.equal(sent.length,1);
  failRefresh = true;
  await intent.submit(input);
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(count('replies'),before+1);
  assert.deepEqual(saved,[[intent.requestKey,true]]);
  failRefresh = false;
  for (const status of [400,429,503,200,201]) {
    let calls = 0;
    const form = open(async payload => {
      calls++;
      assert.equal(payload.body,input.body);
      assert.equal(payload.operationKey,form.requestKey);
      return Response.json({ok:true,id:'wrong'},{status});
    });
    await assert.rejects(form.submit(input));
    assert.equal(calls,1);
    await assert.rejects(form.submit(input));
    assert.equal(calls,2);
  }
  const newStep = workspace.open('owner',send,{action:'milestone',parent:projectId});
  await assert.rejects(newStep.submit({title:' '}));
  const step = await newStep.submit({title:'Next step'});
  assert.equal(step.id,(await post({...milestone,title:'Next step',due:'',operationKey:newStep.requestKey})).id);
  assert.deepEqual(saved[1],[newStep.requestKey,false]);
  for (const replacement of ['modal','account']) {
    const delay = Promise.withResolvers();
    const stale = open(async payload => {
      const result = await send(payload);
      await delay.promise;
      return result;
    });
    const saving = stale.submit(input);
    if (replacement === 'modal') open(send);
    else { account = 'alice'; await workspace.refresh(); }
    delay.resolve();
    await saving;
    await assert.rejects(stale.submit(input));
    assert.equal(saved.length,2);
  }
  console.log('PASS: admin operation scope, concurrency, atomic audit, replay, permissions and portal lifecycle.');
}
