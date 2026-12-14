import assert from 'node:assert/strict';
import { requestId } from '../lib/request-key.ts';
import { hasEnquiryContent, hasUnpairedSurrogate } from '../lib/enquiry-spam.ts';

const invisible = '\u0000\t\u200B\u200D\u2066\u2069\uFE0F\u00AD\u00A0\uFEFF\u200C\u034F';
const legitimate = [
  'Build a customer website.', 'हमें बाज़ार की जानकारी चाहिए।', 'नई Delhi में e-commerce site चाहिए।',
  'نحتاج إلى متجر إلكتروني', '请设计一个网站。日本語にも対応。', 'Étude de marché à Zürich',
  'if (x < 10) return a?.b; // TLS 1.3', 'https://a.test/1 https://b.test/2 https://c.test/3',
  '+91 0000000000 hello@example.test', 'Build site', 'A'.repeat(5000),
  'Cafe\u0301 • 👩‍💻 • \u2067مرحبا\u2069 • क्‍ष',
];

// Inspect non-enumerable Error messages and causes as well as structured fields.
function checkLogs(logs, forbidden) {
  const seen = new Set();
  function inspect(value) {
    if (typeof value === 'string') {
      for (const token of forbidden) assert.ok(!value.includes(token),'Sensitive log value');
    } else if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      assert.ok(seen.size <= 100);
      for (const [name,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
        inspect(name);
        inspect(descriptor.value);
      }
    }
  }
  inspect(logs);
}

export async function testEnquiries({bindings, sql, post, send, as, assertRetry, createWorkspace, draftTools}) {
  const base = {action:'request',service:'website',title:'Design',description:'A useful brief'};
  const keyed = (values = {}) => ({...base, requestKey:crypto.randomUUID(), ...values});
  const counts = () => ['requests','audit'].map(table => sql.prepare('SELECT COUNT(*) n FROM '+table).get().n);
  const stored = id => sql.prepare('SELECT * FROM requests WHERE id=?').get(id);
  async function checkDelta(n, run) {
    const before = counts();
    const result = await run();
    assert.deepEqual(counts(),before.map(value => value+n));
    return result;
  }
  const spam = 'ENQUIRY_SPAM_PROTECTION_ENABLED';
  as('alice');
  bindings[spam] = 'true';

  // A01–12 and B11: repetition is intentionally allowed, including at the size limit.
  for (const description of legitimate) {
    assert.equal(hasEnquiryContent(description),true);
    const {id} = await checkDelta(1,()=>post(keyed({description})));
    assert.equal(stored(id).description,description);
  }
  for (const value of [invisible,' '.repeat(10),'\u0007'.repeat(5000),'\u200B'.repeat(4800)]) {
    assert.equal(hasEnquiryContent(value),false);
  }
  for (const value of ['\u0301','界','1','!','👩‍💻']) assert.ok(hasEnquiryContent(invisible+value));
  await post(keyed({title:'t'.repeat(160),budget:'b'.repeat(100),engagement:'focused',description:'あ'.repeat(4800)}));

  // U01 cases 1–12. JSON.stringify escapes lone code units before the real handler parses them.
  const unicodeError = 'Your enquiry contains an unsupported text sequence. Please edit the affected text and try again.';
  const malformed = ['\ud800','\udfff','\ud800'.repeat(12),'\udc00'.repeat(12),'\udfff\ud800',
    '\ud800A','A\udfff','\ud800Project brief','Project \udfff brief','Project brief\ud800',
    'हिन्दी \ud800 English',invisible+'\ud800'];
  const mixed = keyed({description:malformed[10]});
  assert.equal(hasEnquiryContent(mixed.description),true);
  async function rejectUnicode(intent) {
    const response = await checkDelta(0,()=>post(intent,400));
    assert.deepEqual(response,{error:unicodeError});
  }
  for (const description of malformed) {
    assert.equal(hasUnpairedSurrogate(description),true);
    assert.match(JSON.stringify(description),/\\ud[89a-f]/i);
    await rejectUnicode(keyed({description}));
  }
  for (const sequence of malformed.slice(0,5)) assert.equal(hasEnquiryContent(sequence),false);
  await rejectUnicode(keyed({title:mixed.description}));
  await rejectUnicode(keyed({budget:mixed.description}));
  await rejectUnicode({...mixed,requestKey:undefined});
  await rejectUnicode({...mixed,engagement:'focused'});

  // U01 cases 13–29. Check exact storage and replay, including valid replacement characters.
  const valid = ['𐐀'.repeat(5),'Project 😀','😀'.repeat(5),'Mobile 👩‍💻','Air travel ✈️',
    legitimate[1],legitimate[0],legitimate[3], '请设计一个专业的商业网站。','日本語のサイトを作成してください。',
    legitimate[5], 'Cafe\u0301 services', 'TLS 1.3 https://example.test', 'Project \ufffd details',
    legitimate[11], 'x'.repeat(4998)+'😀'];
  for (const description of valid) {
    assert.equal(hasUnpairedSurrogate(description),false);
    const data = keyed({description,title:'Design 𐐀',budget:'€500 \ufffd'});
    const saved = await checkDelta(1,()=>post(data));
    const row = stored(saved.id);
    assert.equal(row.description,description);
    assert.equal(row.title,data.title);
    assert.equal(row.budget,data.budget);
    assert.deepEqual(await checkDelta(0,()=>post(data)),saved);
  }
  const engaged = keyed({engagement:'focused',description:'あ'.repeat(4798)+'😀'});
  const prefixed = await checkDelta(1,()=>post(engaged));
  assert.equal(stored(prefixed.id).description,'Engagement: focused\n\n'+engaged.description);
  assert.deepEqual(await checkDelta(0,()=>post(engaged)),prefixed);

  // U01 cases 30–35. A malformed submission never claims a key.
  await rejectUnicode(mixed);
  const correctedUnicode = {...mixed,description:'हिन्दी and English 😀'};
  const success = await checkDelta(1,()=>post(correctedUnicode));
  assert.equal(stored(success.id).description,correctedUnicode.description);
  assert.deepEqual(await checkDelta(0,()=>post(correctedUnicode)),success);
  await checkDelta(0,()=>post({...correctedUnicode,title:'Changed'},409));
  as('bob');
  await rejectUnicode(mixed);
  const other = await checkDelta(1,()=>post(correctedUnicode));
  assert.notEqual(other.id,success.id);
  assert.equal(stored(other.id).user_id,'bob');
  as('alice');
  const simultaneous = keyed({description:mixed.description});
  await checkDelta(0,()=>Promise.all([post(simultaneous,400),post(simultaneous,400)]));
  const [winner] = await checkDelta(1,()=>Promise.all([
    post({...simultaneous,description:base.description}),post(simultaneous,400),
  ]));
  assert.equal(stored(winner.id).description,base.description);

  // Model a historical raw binding in the synthetic DB only. Exact stored text remains replayable.
  const legacy = keyed({description:'Legacy project \ud800'});
  const legacyId = await requestId('alice',legacy.requestKey);
  sql.prepare('INSERT INTO requests(id,user_id,service,title,description,budget,created) VALUES (?,?,?,?,?,?,?)')
    .run(legacyId,'alice',stored(success.id).service,legacy.title,legacy.description,'',new Date().toISOString());
  const originalRow = stored(legacyId);
  assert.equal(originalRow.description,'Legacy project \ufffd');
  await rejectUnicode(legacy);
  assert.deepEqual(await checkDelta(0,()=>post({...legacy,description:originalRow.description})),{ok:true,id:legacyId});
  await checkDelta(0,()=>post({...legacy,description:base.description},409));
  assert.deepEqual(stored(legacyId),originalRow);

  // B01–10, B12. The engagement prefix must not supply customer content.
  await checkDelta(0,async () => {
    for (const fields of [
      {title:undefined},{title:'a'.repeat(161)},{budget:'b'.repeat(101)},
      {description:' '.repeat(20)},{description:invisible},{description:{}},{service:'absent'},
      {engagement:'bad'},{requestKey:'bad key'},{description:'x'.repeat(9)},
      {description:'x'.repeat(5001)},{engagement:'ongoing',description:'a'.repeat(4801)},
      {engagement:'complete',description:invisible},{description:'\u0000'.repeat(5000)},
    ]) await post(keyed(fields),400);
    assert.equal((await send(keyed({description:'a'.repeat(98304)}))).status,413);
  });

  // C01–04, C07–10. Old content remains replayable even if newly disallowed.
  const old = keyed({description:invisible,engagement:'focused'});
  bindings[spam]='false';
  const original = await checkDelta(1,()=>post(old));
  bindings[spam]='true';
  await checkDelta(0,async () => {
    assert.deepEqual(await post(old),original);
    await post({...old,title:'Changed'},409);
    await post({...old,description:base.description},409);
    as('bob');
    await post(old,400);
  });
  const corrected = {...old,description:base.description};
  const bob = await checkDelta(1,()=>post(corrected));
  assert.notEqual(bob.id,original.id);
  assert.equal(stored(bob.id).user_id,'bob');
  await checkDelta(1,()=>post({...corrected,requestKey:crypto.randomUUID()}));
  as('alice');

  // C05–06: simultaneous handlers, serialized transactions on one SQLite connection.
  const db = bindings.DB;
  const batch = db.batch;
  let tail = Promise.resolve();
  db.batch = statements => {
    const result = tail.then(()=>batch(statements));
    tail = result.catch(()=>{});
    return result;
  };
  try {
    const same = keyed();
    const results = await checkDelta(1,()=>Promise.all(Array.from({length:8},()=>post(same))));
    assert.ok(results.every(result=>result.id===results[0].id));
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM audit WHERE target=?').get(results[0].id).n,1);
    const conflict = keyed();
    const variants = [conflict,{...conflict,title:'Alternate'}];
    const replies = await checkDelta(1,()=>Promise.all(variants.map(v=>send(v))));
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
    const winner = replies.findIndex(r=>r.ok);
    assert.equal(stored((await replies[winner].json()).id).title,variants[winner].title);
  } finally { db.batch = batch; }

  // B06, C11: active catalogue lookup precedes replay; stored service is a title.
  const service = {action:'service',expectedAccountId:'owner',id:'market-research',title:'Phase test',category:'Research & Insights',
    description:'An isolated test service description.',active:true};
  as('owner');
  const editService = changes => post({...service,...changes,
    expectedRevision:sql.prepare('SELECT revision FROM services WHERE id=?').get(service.id).revision});
  await editService({});
  as('alice');
  const intent = keyed({service:service.id});
  await post(intent);
  as('owner');
  await editService({title:'Renamed'});
  as('alice');
  await checkDelta(0,()=>post(intent,409));
  as('owner');
  await editService({active:false});
  as('alice');
  await checkDelta(0,()=>post(intent,400));

  // D01–10: independent switches and a four-request account bucket.
  as('nobody');
  await post(keyed(),401);
  await checkDelta(0,()=>post(mixed,401));
  as('alice');
  await post(keyed(),403,'https://wrong.test');
  await checkDelta(0,()=>post(mixed,403,'https://wrong.test'));
  const allow = {limit:async()=>({success:true})};
  for (const limit of [undefined,'false','true','unexpected']) {
    if (limit===undefined) delete bindings.RATE_LIMIT_ENABLED;
    else bindings.RATE_LIMIT_ENABLED=limit;
    for (const flag of [undefined,'false','true','unexpected']) {
      if (flag===undefined) delete bindings[spam];
      else bindings[spam]=flag;
      let charges = 0;
      bindings.RL_ENQUIRY={limit:async()=>{charges++;return {success:true};}};
      await checkDelta(flag==='true'?0:1,()=>post(keyed({description:invisible}),flag==='true'?400:200));
      assert.equal(charges,limit==='true'?1:0);
      await rejectUnicode(mixed);
      assert.equal(charges,limit==='true'?2:0);
    }
  }
  bindings[spam]='true';
  bindings.RATE_LIMIT_ENABLED='true';
  const quota = new Map();
  bindings.RL_ENQUIRY={limit:async({key})=>{
    const total = (quota.get(key)??0)+1;
    quota.set(key,total);
    return {success:total<=4};
  }};
  const replay = keyed();
  const accepted = await post(replay);
  for(let i=0;i<3;i++) assert.deepEqual(await post(replay),accepted);
  assertRetry(await send(replay),429);
  as('bob');
  await post(replay);
  as('owner');
  await post(replay);
  assert.deepEqual([...quota],[['user:alice',5],['user:bob',1],['user:owner',1]]);
  bindings.RL_TICKET=allow;
  await post({action:'ticket',subject:'Support help',body:'Please help with this request.'});
  as('alice');
  delete bindings.RL_ENQUIRY;
  assertRetry(await send(replay),503);
  await checkDelta(0,async()=>{
    assertRetry(await send(mixed),503);
    bindings.RL_ENQUIRY={limit:async()=>({success:false})};
    assertRetry(await send(mixed),429);
  });
  bindings.RATE_LIMIT_ENABLED='false';

  // D11–12: application log capture and application SQL statement shape.
  const prepare = db.prepare;
  const queries = [], logs = [];
  const logMethods = ['log','error','warn','info','debug'];
  const originals = logMethods.map(name=>console[name]);
  const privateBrief = keyed({title:'PRIVATE_TITLE',description:invisible,budget:'PRIVATE_BUDGET'});
  try {
    for (const name of logMethods) console[name]=(...args)=>logs.push(args);
    db.prepare=query=>{queries.push(query);return prepare(query);};
    const error = await post(privateBrief,400);
    assert.match(error.error,/describe/i);
    assert.doesNotMatch(error.error,/spam|invisible|private_/i);
    assert.equal(queries.filter(q=>/FROM requests/i.test(q)).length,1);
    assert.ok(queries.some(q=>/FROM requests WHERE id=\? AND user_id=\?/i.test(q)));
    queries.length=0;
    await post({...base,description:invisible},400);
    assert.equal(queries.filter(q=>/FROM requests/i.test(q)).length,0);
    const paths=[];
    for (const flag of ['true','false']) {
      bindings[spam]=flag;
      queries.length=0;
      await post(keyed({description:'PRIVATE_MESSAGE'+invisible}));
      paths.push([...queries]);
    }
    assert.deepEqual(paths[0],paths[1]);
    assert.equal(paths[0].filter(q=>/^SELECT .* FROM requests/i.test(q)).length,1);
    // A failed adapter may include sensitive parameters in its error.
    db.prepare=query=>{
      if (query.startsWith('SELECT user_id,service')) throw Error('PRIVATE_DB_ERROR '+privateBrief.requestKey);
      return prepare(query);
    };
    bindings[spam]='true';
    const failure = await post(privateBrief,503);
    assert.ok(!failure.error.includes('PRIVATE_'));
    const forbidden = ['PRIVATE_',invisible,privateBrief.requestKey,'alice','@example.test'];
    await rejectUnicode(mixed);
    checkLogs(logs,[...forbidden,mixed.description,mixed.requestKey]);
    for (const value of ['PRIVATE_TEST',new Error('PRIVATE_TEST'),new Error('safe',{cause:{field:'PRIVATE_TEST'}})]) {
      assert.throws(()=>checkLogs([{data:[value]}],forbidden),/Sensitive log value/);
    }
  } finally {
    db.prepare=prepare;
    logMethods.forEach((name,i)=>{console[name]=originals[i];});
    bindings[spam]='true';
  }

  // Transaction failures, including failure after the audit insert and after commit.
  for (const stage of ['batch','audit','request','readback']) {
    const intent = keyed();
    try {
      db.batch = statements => {
        if (stage==='batch') throw Error('Simulated batch failure');
        if (stage!=='readback') statements[stage==='audit'?0:1] = {run(){throw Error('Simulated statement failure');}};
        return batch(statements);
      };
      if (stage==='readback') db.prepare = query => {
        if (query.startsWith('SELECT user_id,service')) throw Error('Simulated readback failure');
        return prepare(query);
      };
      const failure = await checkDelta(stage==='readback'?1:0,()=>post(intent,503));
      assert.match(failure.error,/may not have been saved/);
    } finally { db.prepare=prepare; db.batch=batch; }
    const saved = await checkDelta(stage==='readback'?0:1,()=>post(intent));
    assert.equal(stored(saved.id).title,intent.title);
    assert.equal(sql.prepare('SELECT count(*) n FROM audit WHERE target=?').get(saved.id).n,1);
  }

  // C12 and E01–07, E10. Use production ownership and response parsing without rendering React.
  const sent = [];
  const effects = [];
  let load = async()=>({user:{id:'alice'}});
  const workspace = createWorkspace({
    load:()=>load(), apply:data=>effects.push(data.user.id), changed:()=>effects.push('changed'),
    error:()=>effects.push('error'), saved:(key,failed)=>effects.push([key,failed]),
  });
  await workspace.start();
  assert.deepEqual(effects.splice(0),['alice']);
  const open = (transport=send)=>workspace.open('alice',payload=>{
    sent.push(payload);
    return transport(payload);
  });
  const edits = {title:base.title,service:base.service,description:invisible};
  // HTTP assertions are made outside the rejection check. An unrelated throw cannot pass.
  let response;
  function capturingDialog() {
    return open(async payload=>{
      response = await send(payload);
      return response.clone();
    });
  }
  async function reject(status,message,dialog=capturingDialog()) {
    response=undefined;
    const before = sent.length;
    const error = await checkDelta(0,()=>dialog.submit(edits).then(()=>null,e=>e));
    assert.equal(response?.status,status);
    if (status===429 || status===503) assertRetry(response,status);
    assert.deepEqual(await response.json(),{error:message});
    assert.equal(error?.constructor,Error);
    assert.equal(error.message,message);
    assert.equal(sent.length,before+1);
    assert.equal(sent.at(-1).requestKey,dialog.requestKey);
    return dialog;
  }
  const dialog = await reject(400,'Please describe your project using words or symbols we can read.');
  assert.equal(edits.description,invisible);
  edits.description=base.description;
  const saved = await checkDelta(1,()=>dialog.submit(edits));
  assert.equal(sent[0].requestKey,sent[1].requestKey);
  assert.deepEqual(effects.splice(0),['alice',[dialog.requestKey,false]]);
  edits.description=mixed.description;
  const invalidText = await reject(400,unicodeError);
  assert.equal(edits.description,mixed.description);
  edits.description=base.description;
  await checkDelta(1,()=>invalidText.submit(edits));
  assert.equal(sent.at(-1).requestKey,invalidText.requestKey);
  assert.deepEqual(effects.splice(0),['alice',[invalidText.requestKey,false]]);
  const oldAccount=Promise.withResolvers();
  const originalLoad=load;
  load=()=>oldAccount.promise;
  const pendingSummary=workspace.refresh();
  as('bob');
  const stale = await reject(409,'Your account changed. Refresh your workspace before submitting.');
  oldAccount.resolve(await originalLoad());
  await pendingSummary;
  assert.deepEqual(effects,[]);
  load=originalLoad;
  as('alice');
  workspace.dismiss();
  const reopened = open();
  assert.notEqual(reopened.requestKey,dialog.requestKey);
  assert.notEqual(reopened.requestKey,stale.requestKey);
  const beforePair = sent.length;
  const [newSave,second] = await checkDelta(1,()=>Promise.all([reopened.submit(edits),reopened.submit(edits)]));
  assert.equal(sent.length,beforePair+1);
  assert.deepEqual(newSave,second);
  assert.notEqual(newSave.id,saved.id);
  effects.length=0;
  let attempts=0;
  const uncertain = open(async payload=>{
    const result=await send(payload);
    if (++attempts===1) throw Error('Response lost');
    return result;
  });
  await checkDelta(1,()=>assert.rejects(uncertain.submit(edits),{name:'Error',message:'Response lost'}));
  assert.equal(attempts,1);
  const normal=load;
  load=async()=>{throw Error('Refresh failed');};
  const recovered=await checkDelta(0,()=>uncertain.submit(edits));
  assert.ok(stored(recovered.id));
  assert.equal(attempts,2);
  assert.deepEqual(effects.splice(0),[[uncertain.requestKey,true]]);
  load=normal;
  await testCompletion({workspace,open,edits,effects,setLoad:fn=>{load=fn;},normal,send,sent,checkDelta,stored});
  const draft = keyed({description:invisible,budget:'',engagement:'focused',updatedAt:Date.now()});
  let raw;
  assert.ok(draftTools.storeBrief(draft,value=>{raw=value;}));
  await post(draft,400);
  as('nobody');
  await post(draft,401);
  as('alice');
  bindings.RATE_LIMIT_ENABLED='true';
  const limited=capturingDialog();
  for (const code of [429,503]) {
    bindings.RL_ENQUIRY = code===429 ? {limit:async()=>({success:false})} : undefined;
    assertRetry(await send(draft),code);
    const restored = draftTools.restoreBrief(new URLSearchParams(),()=>raw).draft;
    assert.equal(restored.requestKey,draft.requestKey);
    assert.equal(restored.description,draft.description);
    await reject(code,code===429?'Too many requests. Please wait one minute and try again.':
      'Service temporarily unavailable. Please try again in 30 seconds.',limited);
  }
  bindings.RATE_LIMIT_ENABLED='false';
  await checkDelta(1,()=>limited.submit(edits));
  assert.equal(sent.at(-1).requestKey,limited.requestKey);
  assert.equal(draftTools.storeBrief(draft,()=>{throw Error('Full');}),false);
  console.log('PASS: enquiry content, replay, quota, privacy, concurrency and simulated portal lifecycle.');
}

async function testCompletion({workspace,open,edits,effects,setLoad,normal,send,sent,checkDelta,stored}) {
  const invalid = [null,true,42,{},[], '', ' ', 'bad-'+ '0'.repeat(64),'req-123',
    'req-'+'g'.repeat(64),'req-'+'0'.repeat(64)];
  const malformed = open(async payload=>{
    const real = await send(payload);
    const {id} = await real.json();
    const bodies = [{ok:true},...invalid.map(id=>({ok:true,id})),{id},{ok:false,id},{ok:'true',id}];
    return bodies.length>index ? Response.json(bodies[index]) : new Response(index===bodies.length?'{':'');
  });
  let index=0;
  const before = sent.length;
  for (;index<invalid.length+6;index++) {
    await checkDelta(index===0?1:0,()=>assert.rejects(malformed.submit(edits),
      {name:'Error',message:'We could not confirm your request. Please retry.'}));
    assert.equal(sent.length,before+index+1);
    assert.equal(sent.at(-1).requestKey,malformed.requestKey);
    assert.deepEqual(effects,[]);
  }
  workspace.dismiss();
  let lose=true;
  const retry=open(async payload=>{
    const response=await send(payload);
    if (!lose) return response;
    lose=false;
    return new Response('');
  });
  await checkDelta(1,()=>assert.rejects(retry.submit(edits),{name:'Error',message:'We could not confirm your request. Please retry.'}));
  await checkDelta(0,()=>retry.submit(edits));
  assert.deepEqual(effects.splice(0),['alice',[retry.requestKey,false]]);

  // Control promise resolution order at the real transport and summary boundaries.
  for (const event of ['dismiss','replace','stop','account','late summary','late error']) {
    const gate = Promise.withResolvers();
    const reached = Promise.withResolvers();
    const delayedRead = event.startsWith('late');
    if (delayedRead) setLoad(()=>{ reached.resolve(); return gate.promise; });
    const a = open(async payload=>{
      const response=await send(payload);
      if (!delayedRead) { reached.resolve(); await gate.promise; }
      return response;
    });
    const submitted = checkDelta(1,()=>a.submit(edits));
    await Promise.race([reached.promise,submitted.then(()=>assert.fail('Missing delay'))]);
    if (event==='stop') workspace.stop();
    else if (event==='account') {
      setLoad(async()=>({user:{id:'bob'}}));
      await workspace.refresh();
      assert.deepEqual(effects.splice(0),['changed']);
    } else workspace.dismiss();
    setLoad(normal);
    const b = event==='replace'||delayedRead ? open() : null;
    if (event==='late error') gate.reject(Error('Obsolete refresh'));
    else gate.resolve(await normal());
    const result=await submitted;
    assert.equal(stored(result.id).user_id,'alice');
    assert.match(result.id,/^req-[0-9a-f]{64}$/);
    assert.deepEqual(effects,[]);
    if (b) {
      const values={...edits,title:'Still editing'};
      const first=b.submit(values);
      assert.equal(first,b.submit(values));
      await first;
      assert.notEqual(b.requestKey,a.requestKey);
      assert.equal(sent.at(-1).title,'Still editing');
      assert.equal(sent.at(-1).requestKey,b.requestKey);
      assert.deepEqual(effects.splice(0),['alice',[b.requestKey,false]]);
    } else {
      await workspace.start();
      assert.deepEqual(effects.splice(0),['alice']);
    }
  }
  for (const id of ['alice','bob']) {
    const old = Promise.withResolvers();
    setLoad(()=>old.promise);
    const earlier=workspace.refresh();
    setLoad(async()=>({user:{id}}));
    await workspace.refresh();
    old.resolve(await normal());
    await earlier;
    assert.deepEqual(effects.splice(0),[id==='alice'?'alice':'changed']);
  }
  setLoad(normal);
  await workspace.start();
  effects.length=0;
}
