// Node 24. Local fixtures only. No credentials or external traffic.
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const {webcrypto,createHmac}=require("node:crypto");
const source=stripTypeScriptTypes(fs.readFileSync("supabase/functions/agency-dm/index.ts","utf8"));
const page="110397348218957",ig="17841000000000000",now=Date.now();
function fixture(){
  const calls=[];
  const env={DA_APP_SECRET:"test-only",DA_INSTAGRAM_ID:ig,DA_DM_START_UTC:new Date(now-60000).toISOString(),DA_VERIFY_TOKEN:"offline-only-verification-fixture"};
  let handle;
  vm.runInNewContext(source,{crypto:webcrypto,Response,URL,AbortSignal,TextDecoder,TextEncoder,Uint8Array,
    Deno:{env:{get:k=>env[k]},serve:cb=>handle=cb},fetch:async(url,init)=>{calls.push(JSON.parse(init.body));return Response.json(null);}});
  const send=async(event,valid=true)=>{
    const body=JSON.stringify(event);
    const sig=createHmac("sha256",valid?env.DA_APP_SECRET:"invalid").update(body).digest("hex");
    return handle(new Request("https://offline.invalid/",{method:"POST",body,headers:{"x-hub-signature-256":"sha256="+sig}}));
  };
  return {handle,env,calls,send};
}
function incoming(text,account=page){
  return {object:account===ig?"instagram":"page",entry:[{id:account,messaging:[{sender:{id:"123456789"},recipient:{id:account},timestamp:now,message:{mid:"m_01",text}}]}]};
}
test("subscription challenge requires a configured matching token",async()=>{
  const {handle,env}=fixture();
  const challenge=key=>handle(new Request("https://offline.invalid/?hub.mode=subscribe&hub.challenge=12345&hub.verify_token="+key));
  assert.equal((await challenge("other")).status,403);
  assert.equal(await (await challenge(env.DA_VERIFY_TOKEN)).text(),"12345");
  env.DA_VERIFY_TOKEN="";assert.equal((await challenge("")).status,403);
});
test("only signed, recent, correct-recipient DMs with standalone agency codes pass",async()=>{
  const {calls,send}=fixture();
  assert.equal((await send(incoming("DA AUDIT"),false)).status,403);
  for(const text of ["Hi","AUDIT","book cost","DA VIDEO book","DA AUDIT ebook","DA GROWTH!","DA AUDIT\nDA FLOW","DA BOOKS","₹249","DA VIDEO Playbook"])assert.equal((await send(incoming(text))).status,200);
  for(const patch of [{timestamp:now-180000},{recipient:{id:"555555555"}},{sender:{id:page}},
      {message:{text:"DA FLOW",mid:"x",is_echo:true}},{message:{text:"DA FLOW",mid:"x",attachments:[{}]}}]){
    const event=incoming("DA AUDIT");Object.assign(event.entry[0].messaging[0],patch);await send(event);
  }
  await send(incoming("DA FLOW","222222222"));
  assert.equal(calls.length,0);
  for(const account of [page,ig]){
    for(const k of "audit visit clips area design flow search demo cost quote desk intent walk slot video growth".split(" ")){
      assert.equal((await send(incoming(" da  "+k+" ",account))).status,200);
      assert.deepEqual(calls.at(-1),{p_channel:account===ig?"instagram":"messenger",p_sender:"123456789",p_keyword:"DA "+k.toUpperCase(),p_at:new Date(now).toISOString()});
    }
  }
  assert.equal(calls.length,32);
});
test("owner lists and filters DMs without treating a keyword as a booking",()=>{
  const src=fs.readFileSync("owner.js","utf8").replace(/init\(\);\s*$/,"");
  const {flatten,summary,matchesType}=vm.runInNewContext(src+";({flatten,summary,matchesType})");
  const list=flatten({enquiries:[],tracking:["messenger","instagram"].map((channel,id)=>({id,channel,stage:"new",created_at:new Date(),label:"DA FLOW",dm_keyword:"DA FLOW"}))});
  assert.equal(summary(list,0,now).booked,0);
  assert.equal(list.filter(r=>matchesType(r,"dm")).length,2);
  assert.equal(list.filter(r=>matchesType(r,"instagram")).length,1);
  assert.equal(list.filter(r=>matchesType(r,"other")).length,0);
});
