// Inbound only. No transcripts, message logs, profile lookups, outbound messages or ad events.
const allowed=new Set(["DA AUDIT","DA VISIT","DA CLIPS","DA AREA","DA DESIGN","DA FLOW","DA SEARCH",
  "DA DEMO","DA COST","DA QUOTE","DA DESK","DA INTENT","DA WALK","DA SLOT","DA VIDEO","DA GROWTH"]);
const env=(name:string)=>Deno.env.get(name)||"";
const encoder=new TextEncoder();
const reply=(status:number,body="")=>new Response(body,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain"}});
const MAX=1024*1024;
async function readBytes(request:Request){
  const reader=request.body?.getReader();
  if(!reader)return null;
  let size=0;
  const parts:Uint8Array[]=[];
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>MAX){await reader.cancel();return null;}
    parts.push(value);
  }
  const raw=new Uint8Array(size);
  let at=0;
  for(const part of parts){raw.set(part,at);at+=part.length;}
  return raw;
}
function selectEvents(payload:any,now:number){
  const channel=payload?.object==="page"?"messenger":payload?.object==="instagram"?"instagram":null;
  const account=channel==="messenger"?"110397348218957":env("DA_INSTAGRAM_ID");
  const since=Date.parse(env("DA_DM_START_UTC"));
  if(!channel||!/^\d{5,32}$/.test(account)||!Number.isFinite(since)||!Array.isArray(payload.entry))return [];
  const selected=[];
  for(const entry of payload.entry){
    if(entry?.id!==account||!Array.isArray(entry.messaging))continue;
    for(const event of entry.messaging){
      const msg=event?.message,sender=event?.sender?.id,at=event?.timestamp;
      if(!msg||msg.is_echo||msg.is_deleted||msg.is_unsupported||msg.attachments||event.postback||event.reaction||
        typeof msg.mid!=="string"||!msg.mid||typeof msg.text!=="string"||msg.text.length>40||
        typeof sender!=="string"||!/^\d{5,32}$/.test(sender)||sender===account||event.recipient?.id!==account||
        !Number.isSafeInteger(at)||at<Math.max(since,now-86400000)||at>now+300000)continue;
      const keyword=msg.text.trim().replace(/[ \t]+/g," ").toUpperCase();
      if(!allowed.has(keyword))continue;
      selected.push({p_channel:channel,p_sender:sender,p_keyword:keyword,p_at:new Date(at).toISOString()});
    }
  }
  return selected;
}
Deno.serve(async(req:Request)=>{
  if(req.method==="GET"){
    const params=new URL(req.url).searchParams;
    const token=env("DA_VERIFY_TOKEN"),challenge=params.get("hub.challenge")||"";
    if(token.length<24||params.get("hub.mode")!=="subscribe"||params.get("hub.verify_token")!==token||
      !/^\d{1,64}$/.test(challenge))return reply(403);
    return reply(200,challenge);
  }
  if(req.method!=="POST")return reply(405);
  const secret=env("DA_APP_SECRET");
  if(!secret||!env("DA_DM_START_UTC")||!Number.isFinite(Date.parse(env("DA_DM_START_UTC"))))return reply(503);
  const header=req.headers.get("x-hub-signature-256")||"";
  if(!/^sha256=[a-f0-9]{64}$/i.test(header))return reply(403);
  try{
    const body=await readBytes(req);
    if(!body)return reply(413);
    const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
    const sig=Uint8Array.from(header.slice(7).match(/../g)!,s=>parseInt(s,16));
    if(!await crypto.subtle.verify("HMAC",key,sig,body))return reply(403);
    let event;
    try{event=JSON.parse(new TextDecoder().decode(body));}catch{return reply(400);}
    if(event?.object==="instagram"&&!/^\d{5,32}$/.test(env("DA_INSTAGRAM_ID")))return reply(503);
    for(const row of selectEvents(event,Date.now())){
      const admin=env("SUPABASE_SERVICE_ROLE_KEY");
      const res=await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/agency_receive_dm",{
        method:"POST",headers:{"Content-Type":"application/json",apikey:admin,Authorization:"Bearer "+admin},
        body:JSON.stringify(row),signal:AbortSignal.timeout(5000)
      });
      if(!res.ok)return reply(503);
    }
    return reply(200,"EVENT_RECEIVED");
  }catch{return reply(503);}
});
