import assert from 'node:assert/strict';

function storage() {
  const map = new Map();
  return {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key,value),
    removeItem: key => map.delete(key),
  };
}

export async function testRecovery({recovery:r, drafts, bindings, sql, post, as, assertRetry, createWorkspace, lookup, send}) {
  const now = Date.now();
  const key = crypto.randomUUID();
  const intent = {action:'request',service:'website',title:'Project',description:'Synthetic project details',budget:'Test budget',requestKey:key};
  const count = table => sql.prepare('SELECT count(*) n FROM '+table).get().n;
  const counts = () => [count('requests'),count('audit')];
  const delta = async (n, task) => {
    const before = counts();
    const result = await task();
    assert.deepEqual(counts(),before.map(v=>v+n));
    return result;
  };
  const check = async (requestKey=key, expectedAccountId='alice', status=200) => {
    const before = counts();
    const response = await lookup({requestKey,expectedAccountId});
    assert.equal(response.status,status,'lookup status');
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.equal(count('requests'),before[0],'read-only requests');
    assert.equal(count('audit'),before[1],'read-only audit');
    if (status===429) assertRetry(response,429);
    return response.json();
  };
  const absent = {ok:true,found:false};
  bindings.RATE_LIMIT_ENABLED='false';
  as('alice');
  const saved = await delta(1,()=>post(intent));
  assert.deepEqual(await check(),saved);
  assert.deepEqual(await delta(0,()=>post(intent)),saved);
  await delta(0,()=>post({...intent,title:'Changed'},409));
  const fresh = {...intent,requestKey:crypto.randomUUID()};
  const duplicate = await delta(1,()=>post(fresh));
  assert.notEqual(duplicate.id,saved.id);
  const concurrent = {...intent,requestKey:crypto.randomUUID()};
  const [a,b] = await delta(1,()=>Promise.all([post(concurrent),post(concurrent)]));
  assert.deepEqual(a,b);
  as('bob');
  await check(key,'alice',409);
  assert.deepEqual(await check(key,'bob'),absent,'other customer');
  await post({...intent,expectedAccountId:'alice'},409);
  assert.notEqual((await delta(1,()=>post(intent))).id,saved.id);
  as('owner');
  assert.deepEqual(await check(key,'owner'),absent);
  as('nobody');
  await check(key,'alice',401);
  as('alice');
  for (const invalid of ['short','x'.repeat(81),'x'.repeat(20)+'!',{},null]) await check(invalid,'alice',400);
  await check('x'.repeat(1100),'alice',413);
  console.log('PASS A01 A03-A08 D03 D07 D08');

  const db = bindings.DB, prepare = db.prepare;
  const delayed = {...intent,requestKey:crypto.randomUUID()};
  assert.deepEqual(await check(delayed.requestKey),absent);
  const original = await delta(1,()=>post(delayed));
  assert.deepEqual(await check(delayed.requestKey),original);
  assert.deepEqual(await delta(0,()=>post(delayed)),original);
  const broken = {...intent,requestKey:crypto.randomUUID()};
  try {
    db.prepare = query => {
      if (query.startsWith('SELECT user_id,service')) throw Error('Synthetic readback');
      return prepare(query);
    };
    await delta(1,()=>post(broken,503));
    assert.equal((await check(broken.requestKey)).ok,true);
    db.prepare = () => { throw Error('Synthetic lookup failure'); };
    assert.equal((await check(key,'alice',503)).found,undefined);
  } finally { db.prepare=prepare; }
  const realFetch = globalThis.fetch;
  let calls=0;
  try {
    globalThis.fetch=async (url,options)=>{
      calls++;
      assert.equal(url,'/api/requests');
      return lookup(JSON.parse(options.body));
    };
    assert.equal(await r.checkPrevious('alice',crypto.randomUUID()),null);
    assert.equal(calls,1,'no automatic retry');
    assert.deepEqual(await r.checkPrevious('alice',key),{id:saved.id});
    globalThis.fetch=async()=>{ throw Error('offline'); };
    await assert.rejects(r.checkPrevious('alice',key),/offline/);
    assert.deepEqual(await post(intent),saved);
  } finally { globalThis.fetch=realFetch; }
  for (const response of [new Response(''),new Response('{'),Response.json({}),Response.json({ok:false,id:saved.id}),
    Response.json({...saved,id:duplicate.id}),Response.json(saved,{status:201})]) {
    await assert.rejects(r.confirmEnquiry(response,'alice',key),/could not confirm/);
  }
  assert.equal((await r.confirmEnquiry(Response.json(saved),'alice',key)).id,saved.id);
  console.log('PASS B03-B06 B08-B10 E08 E09');

  const oldCRM=bindings.RL_CRM;
  bindings.RATE_LIMIT_ENABLED='true';
  bindings.RL_CRM={limit:async()=>({success:false})};
  await check(key,'alice',429);
  delete bindings.RL_CRM;
  assertRetry(await lookup({requestKey:key,expectedAccountId:'alice'}),503);
  bindings.RL_CRM=oldCRM;
  bindings.RATE_LIMIT_ENABLED='false';
  const service={action:'service',expectedAccountId:'owner',id:'market-research',title:'Test service',category:'Research & Insights',
    description:'An isolated test service description.',active:true};
  as('owner'); const editService = changes => post({...service,...changes,
    expectedRevision:sql.prepare('SELECT revision FROM services WHERE id=?').get(service.id).revision});
  await editService({});
  as('alice');
  const old={...intent,service:service.id,requestKey:crypto.randomUUID()};
  const existing=await post(old);
  as('owner'); await editService({title:'New name'});
  as('alice'); await post(old,409);
  assert.deepEqual(await check(old.requestKey),existing);
  as('owner'); await editService({active:false});
  as('alice'); await post(old,400);
  assert.deepEqual(await check(old.requestKey),existing);
  await post({...intent,service:'unknown'},400);
  console.log('PASS E01-E03 E06 E07');

  const local=storage(), tab=storage();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:local});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:tab});
  const slot=r.slots[0];
  const draft={...intent,updatedAt:now,engagement:'focused'};
  const restore=account=>drafts.restoreBrief(new URLSearchParams(),undefined,account).draft;
  assert.ok(drafts.storeBrief(draft));
  assert.equal(restore('').title,draft.title);
  assert.equal(restore('alice').title,'');
  tab.setItem(drafts.DRAFT_KEY,JSON.stringify(draft));
  assert.equal(restore('alice').title,'');
  drafts.storeBrief(draft,undefined,'alice');
  assert.equal(restore('alice').requestKey,key);
  assert.equal(restore('bob').title,'');
  assert.ok(r.remember('alice',key,now));
  const raw=local.getItem(slot);
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['account','created','key','version']);
  const records=(time=Date.now())=>r.recoveries('alice',time).records;
  assert.equal(records()[0].key,key);
  assert.equal(local.getItem(slot),raw,'read does not renew retention');
  assert.equal(r.recoveries('bob').records.length,0,'account scope');
  assert.equal(records(now+86400000).length,0,'expiry');
  assert.equal(records(now+86400001).length,0);
  assert.equal(records(now-1).length,0,'future');
  assert.ok(r.remember('alice',key,Date.now()));
  assert.equal(local.getItem(slot),raw);
  for (const bad of ['{',JSON.stringify({...JSON.parse(raw),version:2}),JSON.stringify({...JSON.parse(raw),created:'x'})]) {
    local.setItem(slot,bad);
    assert.deepEqual(records(),[]);
  }
  local.setItem(slot,raw);
  const fail=()=>{throw Error('Blocked');};
  const {getItem,setItem,removeItem}=local;
  local.getItem=fail;
  assert.equal(r.recoveries('alice').available,false);
  local.getItem=getItem;
  local.setItem=fail;
  assert.equal(r.remember('alice',fresh.requestKey,now),false,'write failed');
  local.setItem=setItem;
  local.removeItem=fail;
  assert.equal(r.forget('alice',key),false);
  assert.deepEqual(await check(records()[0].key),saved);
  local.removeItem=removeItem;
  for(let n=1;n<8;n++) assert.ok(r.remember('alice',crypto.randomUUID(),now));
  assert.equal(r.remember('alice',fresh.requestKey,now),false);
  assert.equal(records().length,8);
  local.setItem('unrelated','keep');
  const verifyLogout=async()=>{
    const previous=globalThis.fetch;
    try {
      globalThis.fetch=(_,options)=>lookup(JSON.parse(options.body));
      await drafts.logoutEnquiries('alice');
    } finally { globalThis.fetch=previous; }
  };
  await verifyLogout();
  assert.equal(restore('bob').title,'','logout isolation');
  assert.equal(tab.getItem(drafts.draftKey('alice')),null,'logout draft');
  assert.equal(local.getItem('unrelated'),'keep');
  assert.equal(records().length,0);
  assert.equal(restore('bob').title,'');
  console.log('PASS C01-C08 C10 C11 D01 D02 D05 D09 E10');

  for (const event of ['logout','unmount','newer read']) {
    const scope=r.lookupScope();
    const gate=Promise.withResolvers();
    globalThis.fetch=()=>gate.promise;
    try {
      assert.ok(r.remember('alice',key,now));
      const pending=scope.check(records()[0],()=>assert.fail(event),()=>assert.fail(event));
      scope.invalidate();
      if(event==='logout') await verifyLogout();
      gate.resolve(Response.json(saved));
      await pending;
      assert.equal(records().length,event==='logout'?0:1);
      r.forget('alice',key);
    } finally {globalThis.fetch=realFetch;}
  }
  const sessionListeners=new Map();
  globalThis.window={
    addEventListener:(name,fn)=>sessionListeners.set(name,fn),
    removeEventListener:name=>sessionListeners.delete(name),
  };
  try {
    let stopped=0;
    const unsubscribe=drafts.watchSession('alice',()=>{stopped++;});
    const notify=(logout,version=1)=>sessionListeners.get('storage')({
      key:r.sessionEvent,storageArea:local,newValue:JSON.stringify({version,logout,time:Date.now(),stamp:crypto.randomUUID()}),
    });
    notify('bob');
    notify('alice',2);
    assert.equal(stopped,1);
    drafts.storeBrief(draft,undefined,'alice');
    notify('alice');
    assert.equal(stopped,2);
    assert.equal(restore('alice').title,'');
    notify('');
    assert.equal(stopped,3);
    unsubscribe();
    assert.equal(sessionListeners.size,0);
  } finally {delete globalThis.window;}
  const workspace=createWorkspace({load:async()=>({user:{id:'alice'}}),apply(){},changed(){},saved(){},error:assert.fail});
  await workspace.start();
  let tries=0;
  const dialog=workspace.open('alice',async payload=>{
    tries++;
    const response=await send(payload);
    if (tries===1) throw Error('lost');
    return response;
  });
  const first=dialog.submit(intent);
  assert.equal(dialog.submit(intent),first);
  await assert.rejects(first,/lost/);
  assert.equal(tries,1);
  assert.equal(records()[0]?.key,dialog.requestKey,'original identity');
  assert.equal((await check(dialog.requestKey)).ok,true);
  await delta(0,()=>dialog.submit(intent));
  assert.equal(records().length,0);
  const gate=Promise.withResolvers();
  const late=workspace.open('alice',async payload=>{const response=await send(payload);await gate.promise;return response;});
  const completion=late.submit(intent);
  const next=workspace.open('alice',send);
  assert.notEqual(next.requestKey,late.requestKey);
  gate.resolve();
  await completion;
  assert.equal(records()[0]?.key,late.requestKey,'obsolete cleanup');
  assert.equal((await check(late.requestKey)).ok,true);
  const later=workspace.open('alice',send);
  const finishing=later.submit(intent);
  workspace.stop();
  await verifyLogout();
  await finishing;
  assert.deepEqual(records(),[]);
  await testBrief({r,drafts,send,lookup,as,sql,db});
  console.log('PASS A02 B01 C09 C12 + inherited B02 B07 D04 D06 D10 E04 E05');
}

async function testBrief({r,drafts,send,lookup,as,sql,db}) {
  const realFetch=globalThis.fetch;
  const params=new URLSearchParams('service=website');
  const reset=()=>{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage()});
    Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:storage()});
  };
  let state, redirects=0, sends=0;
  const make=()=>drafts.briefLifecycle(value=>{state=value;},()=>{redirects++;});
  const form=make();
  const start=()=>{
    reset();
    form.start('alice',params);
    form.edit('title','Local brief');
    form.edit('description','A synthetic project brief');
  };
  const records=()=>r.recoveries('alice').records;
  const lose=async (url,options)=>{
    assert.equal(url,'/api/platform');
    sends++;
    const body=JSON.parse(options.body);
    assert.equal(body.expectedAccountId,'alice','public account');
    const response=await send(body);
    assert.equal(response.status,200);
    throw TypeError('lost response');
  };
  const read=(url,options)=>lookup(JSON.parse(options.body));
  const done=(controller,item)=>(result,cleared)=>controller.confirmed(item,result.id,cleared);
  const fail=()=>{throw Error('restricted');};
  try {
    start();
    globalThis.fetch=lose;
    const first=form.submit();
    await form.submit();
    await first;
    assert.equal(sends,1);
    const item=records()[0];
    assert.equal(item.key,state.draft.requestKey);
    assert.equal(state.storage,true);
    assert.equal(state.notice,'');
    form.stop();
    const reopened=make();
    reopened.start('alice',params);
    assert.equal(state.draft.attempted,true,'restored uncertainty');
    assert.equal(state.draft.requestKey,item.key);
    globalThis.fetch=read;
    await r.lookupScope().check(item,done(reopened,item),assert.fail);
    assert.equal(state.success,'');
    assert.ok(state.draft.unsent);
    assert.equal(state.draft.attempted,false,'clear pending');
    assert.equal(drafts.restoreBrief(params,undefined,'alice').draft.unsent,true);
    assert.equal(records().length,0);
    const confirmedKey=state.draft.requestKey;
    await reopened.submit();
    reopened.replace();
    assert.notEqual(state.draft.requestKey,confirmedKey);
    reopened.stop();
    console.log('PASS R433-01 02 15 19 confirmed');

    start();
    globalThis.fetch=lose;
    await form.submit();
    const current=records()[0];
    const other={...current,key:item.key};
    r.remember('alice',other.key,other.created);
    globalThis.fetch=read;
    await r.lookupScope().check(other,done(form,other),assert.fail);
    assert.equal(state.draft.attempted,true,'unrelated draft');
    assert.equal(records()[0].key,current.key);
    const gate=Promise.withResolvers();
    globalThis.fetch=()=>gate.promise;
    const pending=r.lookupScope().check(current,done(form,current),assert.fail);
    form.edit('title','Later unsent edits');
    gate.resolve(await lookup({expectedAccountId:'alice',requestKey:current.key}));
    await pending;
    assert.equal(state.draft.title,'Later unsent edits');
    assert.equal(state.draft.unsent,true,'edits remain unsent');
    assert.equal(state.success,'');
    form.start('alice',params);
    assert.equal(state.draft.unsent,true);
    const calls=sends;
    globalThis.fetch=lose;
    await form.submit();
    assert.equal(sends,calls);
    form.replace();
    assert.notEqual(state.draft.requestKey,current.key);
    console.log('PASS R433-03 04');

    reset();
    form.start('',params);
    form.edit('title','Signed out');
    form.start('alice',params);
    form.edit('title','Authenticated edits');
    assert.equal(drafts.restoreBrief(params).draft.title,'Signed out','handoff kept');
    form.chooseGuest(true);
    assert.equal(state.draft.title,'Authenticated edits','no replacement');
    drafts.clearBrief('alice');
    form.start('alice',params);
    const prior=state.draft.requestKey;
    drafts.clearBrief('');
    form.chooseGuest(true);
    assert.equal(state.draft.requestKey,prior,'missing handoff');
    form.start('',params);
    form.edit('description','Keep this signed-out payload');
    form.start('alice',params);
    form.chooseGuest(true);
    assert.equal(state.draft.description,'Keep this signed-out payload');
    assert.equal(drafts.restoreBrief(params).draft.description,'');
    console.log('PASS R433-05 06');

    for(const stage of ['fetch','parse','hash','before display']){
      start();
      const waiting=Promise.withResolvers(), reached=Promise.withResolvers();
      const pause=async()=>{reached.resolve();await waiting.promise;};
      const digest=crypto.subtle.digest;
      const body=await (await send({...state.draft,action:'request'})).json();
      if(stage==='hash')crypto.subtle.digest=async function(...args){
        const hash=await digest.apply(this,args);
        await pause();
        return hash;
      };
      globalThis.fetch=async()=>{
        if(stage==='fetch')await pause();
        return {ok:true,status:200,json:async()=>{
          if(stage==='parse')await pause();
          if(stage==='before display')queueMicrotask(()=>{reached.resolve();});
          return body;
        }};
      };
      try {
        const submission=form.submit();
        await Promise.race([reached.promise,submission.then(()=>assert.fail('missing boundary'))]);
        form.start('bob',params);
        assert.equal(state.saving,false,'replacement busy');
        waiting.resolve();
        await submission;
        assert.equal(state.success,'','obsolete success');
        assert.equal(state.error,'');
        assert.equal(state.draft.title,'');
        assert.equal(records().length,1);
      } finally { crypto.subtle.digest=digest; }
    }
    start();
    as('bob');
    globalThis.fetch=(_,options)=>send(JSON.parse(options.body));
    await form.submit();
    assert.match(state.error,/account changed/);
    as('alice');
    console.log('PASS R433-07 08 09 10 D03');

    for(const session of [true,false])for(const local of [true,false]){
      start();
      const original=state.draft.requestKey;
      if(!session)sessionStorage.setItem=fail;
      if(!local)localStorage.setItem=fail;
      globalThis.fetch=async()=>{throw TypeError('offline');};
      await form.submit();
      assert.equal(state.storage,session);
      assert.equal(records().length,local?1:0);
      assert.equal(state.draft.requestKey,original,'uncertain identity');
      if(!local)assert.equal(state.notice,r.warning);
      if(!session && local)assert.match(state.notice,/Only the request reference/);
      const before=redirects;
      globalThis.fetch=async()=>new Response('',{status:401});
      await form.submit();
      assert.equal(redirects-before,session?1:0,'safe redirect');
      assert.equal(state.signIn,!session);
      assert.equal(state.draft.title,'Local brief');
      if(session){
        form.start('alice',params);
        assert.equal(state.draft.requestKey,original);
      }
    }
    start();
    globalThis.fetch=lose;
    await form.submit();
    const failedCleanup=records()[0];
    localStorage.removeItem=fail;
    sessionStorage.removeItem=fail;
    globalThis.fetch=read;
    await r.lookupScope().check(failedCleanup,done(form,failedCleanup),assert.fail);
    assert.ok(state.draft.unsent);
    assert.match(state.notice,/reappear/);
    console.log('PASS R433-11 12 13 D06 cleanup');

    start();
    const failedCalls=[];
    globalThis.fetch=async url=>{
      failedCalls.push(url);
      throw TypeError('offline');
    };
    await assert.rejects(r.checkPrevious('alice',state.draft.requestKey),/offline/);
    assert.deepEqual(failedCalls,['/api/requests'],'no retry on failure');
    const barrier=Promise.withResolvers(), reachedBatch=Promise.withResolvers();
    const batch=db.batch;
    db.batch=async statements=>{
      reachedBatch.resolve();
      await barrier.promise;
      return batch(statements);
    };
    let mutations=0;
    globalThis.fetch=async(url,options)=>{
      if(url==='/api/requests')return read(url,options);
      mutations++;
      return send(JSON.parse(options.body));
    };
    const saving=form.submit();
    await Promise.race([reachedBatch.promise,saving.then(()=>assert.fail('batch not reached'))]);
    const original=state.draft.requestKey;
    assert.equal(await r.checkPrevious('alice',original),null);
    assert.equal(mutations,1,'no mutation after negative');
    assert.equal(state.saving,true);
    barrier.resolve();
    await saving;
    db.batch=batch;
    const id=state.success;
    assert.ok(id);
    assert.equal((await r.checkPrevious('alice',original)).id,id);
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM audit WHERE target=?').get(id).n,1);
    console.log('PASS R433-14 B10');

    for (const account of ['', 'bob']){
      start();
      const events=new EventTarget();
      globalThis.window=events;
      const stop=drafts.watchSession('alice',form.invalidate);
      const before=state.draft.requestKey;
      const wait=Promise.withResolvers();
      globalThis.fetch=()=>wait.promise;
      const pending=form.submit();
      globalThis.fetch=read;
      await drafts.logoutEnquiries(account);
      wait.resolve(new Response('',{status:401}));
      await pending;
      assert.equal(state.invalid,true,'global logout');
      assert.equal(drafts.restoreBrief(params,undefined,'alice').draft.requestKey,before);
      stop();
      delete globalThis.window;
    }
    start();
    let signals=0, navigations=0;
    globalThis.window=new EventTarget();
    const unsubscribe=drafts.watchSession('alice',()=>{signals++;});
    let live=true;
    await drafts.finishLogin({ok:true,json:async()=>{live=false;return {};}},
      ()=>live,()=>{navigations++;});
    assert.equal(signals,1);
    assert.equal(navigations,0,'obsolete login');
    unsubscribe();
    delete globalThis.window;
    console.log('PASS R433-16 login');

    start();
    globalThis.fetch=lose;
    await form.submit();
    const owned=records()[0];
    const scope=r.lookupScope(), delayed=Promise.withResolvers();
    globalThis.fetch=()=>delayed.promise;
    const checked=scope.check(owned,done(form,owned),assert.fail);
    const event={key:r.slots[1],storageArea:localStorage,oldValue:null,
      newValue:JSON.stringify({...owned,key:crypto.randomUUID()})};
    localStorage.setItem(event.key,event.newValue);
    assert.equal(r.relevantChange(event,'alice'),true);
    if(r.relevantChange(event,'alice',owned.key))scope.invalidate();
    assert.equal(r.relevantChange(event,'bob'),false);
    assert.equal(r.relevantChange({...event,storageArea:sessionStorage},'alice'),false);
    delayed.resolve(await lookup({requestKey:owned.key,expectedAccountId:'alice'}));
    await checked;
    assert.ok(state.draft.unsent,'unrelated event');
    start();
    globalThis.fetch=lose;
    await form.submit();
    const earlier=state.draft.requestKey;
    assert.equal(form.expire(state.draft.updatedAt+r.lifetime),true,'mounted expiry');
    const n=sends;
    await form.submit();
    assert.equal(sends,n);
    form.replace();
    assert.notEqual(state.draft.requestKey,earlier);
    console.log('PASS R433-17 18 19 uncertain');

    start();
    globalThis.fetch=lose;
    await form.submit();
    const retryKey=state.draft.requestKey;
    const replayed=[];
    globalThis.fetch=async(_,options)=>{
      const body=JSON.parse(options.body);
      replayed.push(body.requestKey);
      return send(body);
    };
    await form.submit();
    assert.deepEqual(replayed,[retryKey],'same identity on manual retry');
    assert.ok(state.success);
    start();
    globalThis.fetch=lose;
    await form.submit();
    const uncertainItem=records()[0];
    const lateGate=Promise.withResolvers();
    globalThis.fetch=()=>lateGate.promise;
    const lateCheck=r.lookupScope().check(uncertainItem,done(form,uncertainItem),assert.fail,form.lookupOwner());
    form.start('bob',params);
    lateGate.resolve(await lookup({requestKey:uncertainItem.key,expectedAccountId:'alice'}));
    await lateCheck;
    assert.equal(records().length,1,'obsolete lookup cleanup');
    assert.equal(state.success,'');
    const prepare=db.prepare, log=console.error, logs=[];
    try {
      console.error=(...args)=>logs.push(args);
      db.prepare=()=>{throw Error('PRIVATE_LOOKUP_'+earlier);};
      assert.equal((await lookup({requestKey:earlier,expectedAccountId:'alice'})).status,503);
      assert.deepEqual(logs,[['Platform request failed','internal']]);
    } finally {console.error=log;db.prepare=prepare;}
    // Two session snapshots share one durable store, account and request key.
    start();
    const slot=drafts.draftKey('alice');
    const tabA=sessionStorage, tabB=storage();
    const switchTab=value=>Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value});
    tabB.setItem(slot,tabA.getItem(slot));
    const shared=state.draft.requestKey;
    const second=make();
    switchTab(tabB);
    second.start('alice',params);
    second.edit('title','Different brief');
    second.edit('description','Only the second tab has this text');
    second.edit('budget','Second budget');
    const fields=d=>[d.requestKey,d.service,d.engagement,d.title,d.description,d.budget];
    const expected=fields(state.draft);
    const totals=()=>['requests','audit'].map(t=>sql.prepare('SELECT count(*) n FROM '+t).get().n);
    const beforeSave=totals();
    const replies=[];
    globalThis.fetch=async(url,opts)=>{
      const response=await (url==='/api/platform'?send(JSON.parse(opts.body)):read(url,opts));
      replies.push(response.status);
      return response;
    };
    switchTab(tabA);
    await form.submit();
    const firstId=state.success;
    assert.ok(firstId);
    switchTab(tabB);
    await second.submit();
    assert.deepEqual(replies,[200,409]);
    assert.equal(state.draft.outcome,'conflict');
    assert.deepEqual(fields(state.draft),expected);
    const conflict=records()[0];
    assert.equal(conflict.key,shared);
    assert.deepEqual(Object.keys(conflict).sort(),['account','created','key','version']);
    second.stop();
    const restored=make();
    restored.start('alice',params);
    assert.equal(state.draft.outcome,'conflict','R435-04 restored conflict');
    await restored.submit();
    assert.equal(replies.length,2);
    const beforeRecovery=totals();
    const callsDuringRecovery=[];
    const route=globalThis.fetch;
    globalThis.fetch=(url,options)=>{
      callsDuringRecovery.push(url);
      return route(url,options);
    };
    await r.lookupScope().check(conflict,(result,cleared)=>{
      assert.equal(result.id,firstId);
      restored.confirmed(conflict,result.id,cleared);
    },assert.fail,restored.lookupOwner());
    assert.deepEqual(callsDuringRecovery,['/api/requests'],'R435-20 no automatic submission');
    assert.deepEqual(replies,[200,409,200],'R435-20 read only');
    assert.deepEqual(totals(),beforeRecovery);
    assert.deepEqual(beforeRecovery,beforeSave.map(n=>n+1));
    assert.equal(state.success,'','R435-03 no false success');
    assert.deepEqual(fields(state.draft),expected,'R435-03 unsent content');
    assert.ok(state.draft.unsent);
    restored.start('alice',params);
    assert.deepEqual(fields(state.draft),expected);
    assert.ok(state.draft.unsent);
    restored.replace();
    const newKey=state.draft.requestKey;
    assert.notEqual(newKey,shared);
    restored.confirmed(conflict,firstId,true);
    assert.equal(state.draft.requestKey,newKey);
    await restored.submit();
    assert.ok(state.success && state.success!==firstId);
    assert.deepEqual(totals(),beforeSave.map(n=>n+2));
    const legacy={...state.draft,requestKey:shared,attempted:true,edited:false};
    delete legacy.outcome;
    tabB.setItem(slot,JSON.stringify({version:2,account:'alice',data:JSON.stringify(legacy)}));
    restored.start('alice',params);
    restored.confirmed(conflict,firstId,true);
    assert.ok(state.draft.unsent && !state.success);
    assert.deepEqual(fields(state.draft),expected);
    console.log('PASS R435-02 03 04 05 07 08 20; R435-06 manual replay above');

    start();
    const bob={...state.draft,title:'Keep Bob',requestKey:crypto.randomUUID()};
    drafts.storeBrief(bob,undefined,'bob');
    drafts.storeBrief({...bob,title:'Guest'});
    r.remember('bob',bob.requestKey,Date.now());
    const alice=state.draft.requestKey;
    r.remember('alice',alice,Date.now());
    globalThis.fetch=read;
    const savedTitle=id=>drafts.restoreBrief(params,undefined,id).draft.title;
    const windowEvents=new EventTarget();
    globalThis.window=windowEvents;
    let invalidations=0;
    const detach=drafts.watchSession('alice',()=>invalidations++);
    await drafts.logoutEnquiries('bob');
    assert.equal(invalidations,1,'R435-11 stale invalidation');
    detach();
    delete globalThis.window;
    assert.equal(savedTitle('bob'),'Keep Bob','R435-09 stale logout');
    globalThis.fetch=async()=>new Response(null,{status:503});
    await drafts.logoutEnquiries('alice');
    assert.equal(savedTitle('alice'),'Local brief','unverified cleanup');
    globalThis.fetch=read;
    await drafts.logoutEnquiries('');
    assert.equal(savedTitle('alice'),'Local brief');
    await drafts.logoutEnquiries('alice');
    assert.equal(savedTitle('alice'),'');
    assert.equal(records().length,0);
    assert.equal(savedTitle('bob'),'Keep Bob');
    assert.equal(r.recoveries('bob').records.length,1);
    assert.equal(savedTitle(''),'Guest');
    console.log('PASS R435-09 10 11 including pending invalidation above');

    // Production controller and SQLite handlers, with synthetic tab storage and gated responses.
    const changes={service:'design',engagement:'ongoing',title:'New project',description:'A different customer brief',budget:'New budget'};
    for (const [id,status,mode] of [
      [1,409,'different'],[2,409,'same'],[3,'lookup','different'],[4,'lookup','same'],
      [5,200,'same'],[6,200,'different'],[7,400,'same'],[7,400,'different'],
      [8,429,'same'],[8,429,'different'],[10,'lookup','edit'],
      [9,503,'same'],[11,409,'remove'],[12,409,'logout'],[13,409,'account'],[14,409,'stop'],
      [15,409,'read'],[16,409,'write'],[17,200,'match'],[18,409,'match'],[19,409,'fresh'],[20,'lookup','match'],
      ...Object.keys(changes).map(field=>[2,409,field]),[2,409,'timestamp'],[2,409,'classification'],
    ]) {
      start();
      const label='R437-'+String(id).padStart(2,'0')+' '+status+' '+mode;
      const original=state.draft;
      const key=original.requestKey;
      if(status===409) {
        const seed=await send({...original,title:'Existing project',action:'request',expectedAccountId:'alice'});
        assert.equal(seed.status,200,label);
      }
      const initial=totals();
      const gate=Promise.withResolvers();
      const calls=[];
      let response;
      globalThis.fetch=(url,opts)=>{
        calls.push(url);
        const body=JSON.parse(opts.body);
        response=url==='/api/requests'?read(url,opts)
          :[429,503].includes(status)?new Response(null,{status})
          :send(status===400?{...body,title:''}:body);
        return gate.promise;
      };
      let pending;
      if(status==='lookup'){
        const route=globalThis.fetch;
        globalThis.fetch=async(url,opts)=>{
          calls.push(url);
          await lose(url,opts);
        };
        await form.submit();
        globalThis.fetch=route;
        const item=records()[0];
        pending=r.lookupScope().check(item,done(form,item),assert.fail,form.lookupOwner());
      } else pending=form.submit();
      const reply=await response;
      assert.equal(reply.status,status==='lookup'?200:status,label);
      const current=state.draft;
      if(mode==='edit')for(const [field,value] of Object.entries(changes))form.edit(field,value);
      if(['different','same'].includes(mode)){
        assert.ok(drafts.storeBrief({...current,...changes,requestKey:mode==='same'?key:crypto.randomUUID()},undefined,'alice'));
      }
      if(mode in changes || mode==='timestamp' || mode==='classification'){
        const patch=mode==='timestamp'?{updatedAt:current.updatedAt-1}
          :mode==='classification'?{outcome:'conflict'}:{[mode]:changes[mode]};
        assert.ok(drafts.storeBrief({...current,...patch},undefined,'alice'));
      }
      if(mode==='remove')sessionStorage.removeItem(slot);
      if(mode==='logout'){
        form.invalidate();
        drafts.clearBrief('alice');
        r.forget('alice');
      }
      if(mode==='account'){
        drafts.storeBrief({...current,...changes},undefined,'bob');
        form.start('bob',params);
      }
      if(mode==='stop'){
        form.stop();
        drafts.storeBrief({...current,...changes},undefined,'alice');
      }
      const owner=state;
      const other=sessionStorage.getItem(drafts.draftKey('bob'));
      const before=sessionStorage.getItem(slot);
      const {getItem,setItem,removeItem}=sessionStorage;
      const writes=[];
      if(mode==='read')sessionStorage.getItem=fail;
      sessionStorage.setItem=(k,v)=>{
        writes.push(['set',k]);
        if(mode==='write')fail();
        setItem(k,v);
      };
      sessionStorage.removeItem=k=>{writes.push(['remove',k]);removeItem(k);};
      gate.resolve(reply);
      await pending;
      Object.assign(sessionStorage,{getItem,setItem,removeItem});
      const after=sessionStorage.getItem(slot);
      const delta=totals().map((n,i)=>n-initial[i]);
      const inserted=Number(status===200||status==='lookup');
      assert.deepEqual(delta,[inserted,inserted],label);
      assert.deepEqual(calls,status==='lookup'?['/api/platform','/api/requests']:['/api/platform'],label);
      const obsolete=['account','logout','stop'].includes(mode);
      const matching=['match','fresh','edit'].includes(mode);
      if(!matching)assert.equal(after,before,label+' protected envelope');
      assert.deepEqual(writes,matching||mode==='write'?[[status===200?'remove':'set',slot]]:[],label+' storage operations');
      assert.equal(sessionStorage.getItem(drafts.draftKey('bob')),other,label+' other account');
      if(obsolete){
        assert.equal(state,owner,label+' obsolete publication');
        if(mode==='logout')assert.equal(records().length,0);
      } else {
        assert.deepEqual(fields(state.draft),fields(mode==='edit'?{...original,...changes}:original),label+' input');
        assert.equal(state.storage,matching,label+' preservation feedback');
        assert.equal(state.saving,false);
        assert.equal(!!state.success,status===200,label+' server confirmation');
        if(status===200){
          if(matching)assert.equal(after,null,label+' cleanup');
          else assert.match(state.notice,/Only the submitted details/);
        } else {
          assert.equal(state.draft.outcome,status===409?'conflict':status===503||status==='lookup'?'uncertain':undefined,label);
          assert.equal(!!state.draft.unsent,status==='lookup',label);
          if(matching)assert.deepEqual(drafts.restoreBrief(params,undefined,'alice').draft,
            drafts.decodeDraft(JSON.stringify(state.draft)),label+' saved fields');
        }
        if(mode==='fresh'){
          form.replace();
          assert.notEqual(state.draft.requestKey,key);
          assert.equal(state.draft.outcome,undefined);
          assert.equal(drafts.restoreBrief(params,undefined,'alice').draft.requestKey,state.draft.requestKey);
          assert.equal(calls.length,1);
        }
      }
      console.log('PASS',label,JSON.stringify({calls,delta,writes}));
    }

    // Continue through the next foreground action after the response gate.
    for(const [id,step] of [
      [1,400],[5,503],[7,200],[10,'submit'],[11,'edit'],[12,'import'],
      [3,409],[4,429],[6,'network'],[8,'lookup'],[9,'lookupFresh'],[21,403],[22,413],[29,401],
    ])for(const same of [false,true]){
      const label='R438A-'+String(id===1&&same?2:id).padStart(2,'0')+' '+step+(same?' same':' different');
      start();
      if(step==='import'){
        drafts.storeBrief({...state.draft,title:'Signed-out project'});
        drafts.clearBrief('alice');
        form.start('alice',params);
      }
      const original=state.draft;
      const initial=totals(), calls=[], writes=[];
      const gate=Promise.withResolvers();
      const positive=step==='lookup'||step==='lookupFresh';
      let pending,reply;
      globalThis.fetch=(url,opts)=>{
        calls.push([url,JSON.parse(opts.body).requestKey]);
        return gate.promise;
      };
      if(positive){
        const hold=globalThis.fetch;
        globalThis.fetch=async(url,opts)=>{
          calls.push([url,JSON.parse(opts.body).requestKey]);
          return lose(url,opts);
        };
        await form.submit();
        globalThis.fetch=hold;
        const item=records()[0];
        pending=r.lookupScope().check(item,done(form,item),assert.fail,form.lookupOwner());
        reply=await lookup({requestKey:item.key,expectedAccountId:'alice'});
        assert.equal(reply.status,200);
      } else if(typeof step==='number'||step==='network'){
        if(step===409)assert.equal((await send({...original,title:'Seed',action:'request',expectedAccountId:'alice'})).status,200);
        pending=form.submit();
        if(step===400||step===200){
          reply=await send({...original,action:'request',expectedAccountId:'alice',title:step===400?'':original.title});
          assert.equal(reply.status,step);
        } else if(step!=='network')reply=new Response(null,{status:step});
      }
      const key=original.requestKey;
      const replacement={...state.draft,...changes,requestKey:same?key:crypto.randomUUID()};
      assert.ok(drafts.storeBrief(replacement,undefined,'alice'));
      const {getItem,setItem,removeItem}=sessionStorage;
      const before=getItem(slot), guest=getItem(drafts.draftKey(''));
      sessionStorage.setItem=(k,v)=>{writes.push(['set',k]);setItem(k,v);};
      sessionStorage.removeItem=k=>{writes.push(['remove',k]);removeItem(k);};
      if(pending){
        if(step==='network')gate.reject(TypeError('offline'));
        else gate.resolve(reply);
        await pending;
      }
      assert.equal(getItem(slot),before,label+' completion');
      const memory=state.draft;
      const redirectsBefore=redirects;
      globalThis.fetch=async(url,opts)=>{
        calls.push([url,JSON.parse(opts.body).requestKey]);
        return new Response(null,{status:step===401?401:503});
      };
      const fresh=step===200||step==='lookupFresh';
      const submit=['submit','network',503,401].includes(step);
      if(fresh)form.replace();
      else if(submit)await form.submit();
      else if(step==='import')form.chooseGuest(true);
      else {
        form.edit('title','My next edit');
        form.edit('budget','My next budget');
      }
      const after=getItem(slot);
      const delta=totals().map((n,i)=>n-initial[i]);
      const inserted=Number(step===200||step===409||positive);
      assert.deepEqual(delta,[inserted,inserted],label);
      const expectedCalls=pending?['/api/platform']:[];
      if(positive)expectedCalls.push('/api/requests');
      if(submit)expectedCalls.push('/api/platform');
      assert.deepEqual(calls,expectedCalls.map(url=>[url,key]),label);
      assert.equal(after,before,label+' protected after action');
      assert.deepEqual(writes,[],label+' no attempted overwrite');
      assert.equal(getItem(drafts.draftKey('')),guest,label+' guest retained');
      assert.equal(state.storage,false,label+' unsaved');
      assert.equal(state.storageConflict,true,label+' conflict');
      assert.equal(redirects,redirectsBefore);
      if(step===401)assert.equal(state.signIn,true);
      if(step==='import')assert.ok(state.guest && state.error);
      if(fresh)assert.notEqual(state.draft.requestKey,key);
      const expected=fresh?{...memory,requestKey:state.draft.requestKey}
        :submit||step==='import'?memory:{...memory,title:'My next edit',budget:'My next budget'};
      assert.deepEqual(fields(state.draft),fields(expected),label+' memory');
      console.log('PASS',label,JSON.stringify({writes,calls,delta}));
    }
    console.log('PASS R438A-25 repeated edits and R438A-26 fresh identity without mutation above');

    reset();
    form.start('alice',params);
    const firstKey=state.draft.requestKey;
    assert.equal(sessionStorage.getItem(slot),null);
    form.edit('title','First save');
    assert.equal(savedTitle('alice'),'First save','R438A-13 first write');
    form.edit('title','Second save');
    assert.equal(savedTitle('alice'),'Second save','R438A-14 matching write');
    assert.equal(state.draft.requestKey,firstKey);
    const unchanged=sessionStorage.getItem(slot);
    sessionStorage.removeItem(slot);
    form.edit('title','After removal');
    assert.equal(sessionStorage.getItem(slot),null,'R438A-17 removed');
    assert.ok(state.storageConflict && !state.storage);
    sessionStorage.setItem(slot,unchanged);
    const {getItem,setItem}=sessionStorage;
    sessionStorage.getItem=fail;
    form.edit('title','Cannot read');
    assert.equal(getItem(slot),unchanged,'R438A-18 unreadable');
    assert.ok(!state.storage && !state.storageConflict);
    sessionStorage.getItem=getItem;
    sessionStorage.setItem=fail;
    form.edit('title','Cannot write');
    assert.equal(state.storage,false,'R438A-19 failed write');
    assert.equal(getItem(slot),unchanged);
    sessionStorage.setItem=setItem;
    form.edit('budget','Restored');
    assert.equal(savedTitle('alice'),'Cannot write','R438A-19 restored');
    assert.equal(drafts.restoreBrief(params,undefined,'alice').draft.budget,'Restored');
    assert.ok(state.storage && !state.storageConflict);
    const last=getItem(slot);
    sessionStorage.setItem=fail;
    for(const title of ['Unavailable','Still unavailable']){
      form.edit('title',title);
      assert.equal(state.draft.title,title);
      assert.ok(!state.storage && !state.storageConflict,'R438A-20 persistent failure');
      assert.equal(getItem(slot),last);
    }
    console.log('PASS R438A-13 14 17 18 19 20');

    for(const mode of ['invalidate','stop']){
      start();
      const late=Promise.withResolvers();
      const calls=[];
      globalThis.fetch=url=>{calls.push(url);return late.promise;};
      const waiting=form.submit();
      const priorDraft=state.draft;
      form[mode]();
      drafts.storeBrief({...priorDraft,...changes},undefined,'alice');
      const protectedRaw=sessionStorage.getItem(slot);
      assert.ok(protectedRaw);
      late.resolve(new Response(null,{status:409}));
      await waiting;
      form.edit('title','Late edit');
      form.replace();
      await form.submit();
      assert.deepEqual(calls,['/api/platform']);
      assert.equal(sessionStorage.getItem(slot),protectedRaw);
    }
    console.log('PASS R438A-23 24');
    start();
    const retryCalls=[], baseCounts=totals();
    const retryIdentity=state.draft.requestKey;
    globalThis.fetch=async(url,opts)=>{
      retryCalls.push(JSON.parse(opts.body).requestKey);
      return retryCalls.length===1?new Response(null,{status:503}):send(JSON.parse(opts.body));
    };
    await form.submit();
    assert.ok(state.storage && !state.storageConflict);
    await form.submit();
    assert.deepEqual(retryCalls,[retryIdentity,retryIdentity]);
    assert.ok(state.success);
    assert.equal(sessionStorage.getItem(slot),null);
    form.replace();
    assert.notEqual(state.draft.requestKey,retryIdentity);
    assert.equal(drafts.restoreBrief(params,undefined,'alice').draft.requestKey,state.draft.requestKey);
    assert.equal(retryCalls.length,2);
    assert.deepEqual(totals(),baseCounts.map(n=>n+1));
    console.log('PASS R438A-15 16 27; R438A-28 via R437-10');
    for(const offset of [-r.lifetime,60000]){
      start();
      const invalid={...state.draft,updatedAt:Date.now()+offset};
      assert.equal(drafts.decodeDraft(JSON.stringify(invalid)),null);
      const raw=JSON.stringify({version:2,account:'alice',data:JSON.stringify(invalid)});
      sessionStorage.setItem(slot,raw);
      form.edit('budget','Local');
      assert.equal(sessionStorage.getItem(slot),raw);
      assert.ok(state.storageConflict && !state.storage);
    }
    console.log('PASS R438A-30');
    // An expired startup record can yield to a fresh edit. A future or
    // foreign record cannot be adopted by this account.
    for(const mode of ['expired','future','foreign','legacy','legacyChanged','initialRead','guestChanged']){
      start();
      const stored=state.draft;
      const other={...stored,...changes,updatedAt:Date.now()+(mode==='expired'?-r.lifetime:mode==='future'?60000:0)};
      const raw=JSON.stringify({version:2,account:mode==='foreign'?'bob':'alice',data:JSON.stringify(other)});
      const tab=sessionStorage;
      const readTab=tab.getItem;
      if(mode==='guestChanged'){
        form.start('',params);
        form.edit('title','Guest original');
        const guestKey=drafts.draftKey('');
        drafts.storeBrief({...state.draft,...changes});
        const newer=readTab(guestKey);
        const count=redirects;
        form.edit('budget','Guest edit');
        await form.submit();
        assert.equal(redirects,count);
        assert.equal(readTab(guestKey),newer,'R438A guest sign-in');
        continue;
      }
      if(mode.startsWith('legacy')){
        tab.removeItem(slot);
        tab.setItem(drafts.DRAFT_KEY,raw);
      } else tab.setItem(slot,raw);
      if(mode==='initialRead')tab.getItem=fail;
      form.start('alice',params);
      tab.getItem=readTab;
      if(mode==='legacyChanged')tab.setItem(drafts.DRAFT_KEY,JSON.stringify({version:2,account:'alice',data:JSON.stringify(stored)}));
      const beforeLegacy=readTab(drafts.DRAFT_KEY);
      form.edit('title','Fresh edit');
      if(mode==='expired'||mode==='legacy'){
        assert.equal(savedTitle('alice'),'Fresh edit','R438A restored '+mode);
        assert.equal(readTab(drafts.DRAFT_KEY),null);
      } else {
        assert.equal(readTab(slot),mode==='legacyChanged'?null:raw,'R438A protected '+mode);
        assert.equal(readTab(drafts.DRAFT_KEY),beforeLegacy);
        assert.ok(!state.storage && state.storageConflict);
      }
    }
    console.log('PASS R438A startup, legacy migration, guest isolation');
    for (const reason of ['removed','blocked','expired','metadata','replaced','changed','account','safe']) {
      start();
      globalThis.fetch=async()=>{throw TypeError('offline');};
      await form.submit();
      const saved=state.draft;
      const gate=Promise.withResolvers();
      globalThis.fetch=()=>gate.promise;
      const before=redirects;
      const waiting=form.submit();
      const clock=Date.now;
      try {
        if(reason==='metadata')r.forget('alice');
        if(reason==='removed')sessionStorage.removeItem(slot);
        if(reason==='blocked')sessionStorage.getItem=fail;
        if(reason==='expired')Date.now=()=>saved.updatedAt+r.lifetime;
        if(reason==='replaced')drafts.storeBrief({...saved,requestKey:crypto.randomUUID()},undefined,'alice');
        if(reason==='changed')drafts.storeBrief({...saved,title:'Replacement'},undefined,'alice');
        if(reason==='account')form.start('bob',params);
        gate.resolve(new Response(null,{status:401}));
        await waiting;
        assert.equal(redirects-before,reason==='safe'?1:0,'R435 navigation '+reason);
        if(reason!=='account'){
          assert.deepEqual(fields(state.draft),fields(saved));
          assert.equal(state.signIn,reason!=='safe');
        }
        if(reason==='safe'){
          form.start('alice',params);
          assert.deepEqual(fields(state.draft),fields(saved));
        }
      } finally {Date.now=clock;}
    }
    console.log('PASS R435-12 13 14 15 16');

    start();
    globalThis.fetch=lose;
    await form.submit();
    const events=new Map();
    let tick;
    const target={addEventListener:(k,f)=>events.set(k,f),removeEventListener:k=>events.delete(k)};
    globalThis.window={...target,setTimeout:f=>{tick=f;return 1;},clearTimeout(){}};
    const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
    const clock=Date.now;
    try {
      globalThis.document={...target,visibilityState:'hidden'};
      const deadline=state.draft.updatedAt+r.lifetime;
      let checks=0;
      const stop=r.watchExpiry(()=>{checks++;form.expire();},deadline);
      const wake=events.get('visibilitychange');
      Date.now=()=>deadline;
      wake();
      assert.equal(checks,0);
      document.visibilityState='visible';
      wake();
      assert.equal(state.expired,true,'R435-17 visible expiry');
      assert.deepEqual(records(),[]);
      events.get('focus')();
      assert.equal(checks,2);
      stop();
      form.start('bob',params);
      wake();
      tick();
      assert.equal(checks,2,'R435-18 obsolete callback');
      assert.equal(events.size,0);
    } finally {
      Date.now=clock;
      delete globalThis.window;
      if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);
      else delete globalThis.document;
    }
    console.log('PASS R435-17 18; R435-19 shared workspace assertions above');
  } finally {
    globalThis.fetch=realFetch;
    delete globalThis.window;
    delete globalThis.sessionStorage;
    delete globalThis.localStorage;
  }
}
