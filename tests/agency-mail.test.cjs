const test=require('node:test');
const assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const vm=require('node:vm');
const fs=require('node:fs');

function setup(name,reply) {
  let handle;
  const calls=[];
  const ctx={URLSearchParams,Blob,Response,Request,crypto,TextDecoder,
    Deno:{serve:fn=>handle=fn,env:{get:k=>k==='SUPABASE_URL'?'https://db.example.org':'fixture'}},
    fetch:async (url,opts)=>{calls.push([url,JSON.parse(opts.body)]);return Response.json(reply)}};
  vm.runInNewContext(stripTypeScriptTypes(fs.readFileSync('supabase/functions/'+name+'/index.ts','utf8').replace(/^import .*;$/gm,'')),ctx);
  const send=(body,type='application/json')=>handle(new Request('https://example.org',{method:'POST',headers:{'Content-Type':type,accept:'application/json',origin:'https://digitalavalokan.com'},body}));
  return {calls,send};
}
test('valid consent version is captured and address lists and header injection are refused',async()=>{
  const {send,calls}=setup('workflow-review','received');
  const submit=(overrides={})=>send(new URLSearchParams({consent:"yes",name:"QA",business:"QA",workflow:"Test enquiry only",email:"test+one@example.org",...overrides}).toString(),"application/x-www-form-urlencoded");
  for(const email of ["a@b.com,c@d.com","a@b.com;cc@test.com","test@foo.com\nBcc:two@test.com","<a@b.com>"])
    assert.equal((await submit({email})).status,422);
  assert.equal((await submit({consent:""})).status,422);
  assert.equal(calls.length,0);
  assert.equal((await submit()).status,200);
  assert.equal(calls[0][1].p_body.consent_version,undefined);
  assert.equal((await submit({consent_version:"workflow-review-v2"})).status,200);
  assert.equal(calls[1][1].p_body.consent_version,"workflow-review-v2");
});
test('webhook accepts only paired tickets, never external recipients or email content',async()=>{
  const {send,calls}=setup('agency-mail',null);
  const id=crypto.randomUUID(), ticket=crypto.randomUUID();
  for(const item of [{id,ticket:[ticket],action:"claim"},{id,action:"claim"},{id,ticket,action:"send"}])
    assert.equal((await send(JSON.stringify(item))).status,400);
  assert.equal((await send("x".repeat(2049))).status,413);
  assert.equal(calls.length,0);
  assert.equal((await send(JSON.stringify({id,ticket,action:"claim",recipient:"test@example.org",body:"x"}))).status,403);
  assert.deepEqual(calls[0],['https://db.example.org/rest/v1/rpc/handle_agency_mail',{p_id:id,p_ticket:ticket,p_action:"claim",p_message_id:""}]);
});
