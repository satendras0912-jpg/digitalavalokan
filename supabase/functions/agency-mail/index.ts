// One opaque ticket authorizes at most one claim. No recipient or content comes from n8n.
Deno.serve(async (req: Request) => {
  const fail = (status: number) => new Response(null, {status});
  if (req.method !== "POST") return fail(405);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  const reader = req.body?.getReader();
  if (!reader) return fail(400);
  let text = "";
  const decoder = new TextDecoder();
  let bytes = 0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2048) { await reader.cancel(); return fail(413); }
      text += decoder.decode(value, {stream:true});
    }
    const {action,id,ticket,message_id = ""} = JSON.parse(text + decoder.decode());
    if (!["claim","ack"].includes(action) || typeof id !== "string" || typeof ticket !== "string" || !uuid.test(id) || !uuid.test(ticket) ||
        typeof message_id !== "string" || message_id.length > 512) return fail(400);
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const result = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/handle_agency_mail", {
      method: "POST", headers: {apikey:key, Authorization:"Bearer "+key, "Content-Type":"application/json"},
      body: JSON.stringify({p_action:action,p_id:id,p_ticket:ticket,p_message_id:message_id})
    });
    if (!result.ok) return fail(503);
    const record = await result.json();
    return record ? Response.json(record, {headers:{"Cache-Control":"no-store"}}) : fail(403);
  } catch { return fail(400); }
});
