import { recordLead } from "../_shared/measurement.ts";
const SITE_ORIGINS = new Set(["https://digitalavalokan.com", "https://www.digitalavalokan.com"]);
const MAX_BYTES = 32 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  const headers = {
    "Access-Control-Allow-Origin": SITE_ORIGINS.has(origin) ? origin : "https://digitalavalokan.com",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "accept, content-type",
    "Cache-Control": "no-store",
    "Vary": "Origin, Accept"
  };
  const wantsJSON = request.headers.get("accept")?.includes("application/json");
  function reply(status: number, value: {reference?: string; error?: string}) {
    return new Response(wantsJSON ? JSON.stringify(value) : (value.error ??
      "Digital Avalokan received your workflow review request. Your reference is " + value.reference + ". We will follow up by email."), {
      status, headers: {...headers, "Content-Type": wantsJSON ? "application/json" : "text/plain; charset=utf-8"}
    });
  }
  if (origin && !SITE_ORIGINS.has(origin)) return reply(403, {error: "Submit your request on digitalavalokan.com/contact."});
  if (request.method === "OPTIONS") return new Response(null, {status: 204, headers});
  if (request.method !== "POST") return reply(405, {error: "Use the workflow review form to send your request."});
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") {
    return reply(415, {error: "Use the workflow review form to send your request."});
  }
  const reader = request.body?.getReader();
  if (!reader) return reply(400, {error: "Complete the required fields and try again."});
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) {
        await reader.cancel();
        return reply(413, {error: "Please shorten your request and try again."});
      }
      chunks.push(value);
    }
    const data = new URLSearchParams(await new Blob(chunks as BlobPart[]).text());
    const field = (key: string) => (data.get(key) || "").trim();
    const body = {
      ...(field("consent_version")==="workflow-review-v2" ? {consent_version:"workflow-review-v2"} : {}),
      name: field("name"), business: field("business"), email: field("email").toLowerCase(),
      lead_sources: field("lead_sources"), workflow: field("workflow"),
      utm_source: field("utm_source"), utm_medium: field("utm_medium"), utm_campaign: field("utm_campaign")
    };
    const id = data.has("request_id") ? field("request_id") : crypto.randomUUID();
    if (field("consent") !== "yes" || field("website_confirm") || !uuid.test(id) ||
        !body.name || body.name.length > 100 || !body.business || body.business.length > 160 ||
        body.email.length > 254 || !/^[a-z0-9_+%.'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(body.email) ||
        body.workflow.length < 10 || body.workflow.length > 2000 || body.lead_sources.length > 200 ||
        [body.utm_source, body.utm_medium, body.utm_campaign].some(tag => tag.length > 100)) {
      return reply(422, {error: "Check your name, business, email, workflow description and consent, then try again."});
    }
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const response = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/record_workflow_review", {
      method: "POST", headers: {apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json"},
      body: JSON.stringify({p_id: id, p_body: body})
    });
    if (response.ok) {
      const result = await response.json();
      if (result === "received") {
        if(field("event_key")&&SITE_ORIGINS.has(origin)){
          EdgeRuntime.waitUntil(recordLead(id,field,request.headers.get("user-agent")||"")
            .catch(()=>console.warn("Agency enquiry measurement failed")));
        }
        return reply(200, {reference: id});
      }
      if (result === "limited") return reply(429, {error: "Please wait before sending another request, or email the agency directly."});
      if (result === "conflict") return reply(409, {error: "Refresh the page to start a new request."});
    }
  } catch { /* Keep submitted details and internal errors out of the response. */ }
  return reply(503, {error: "We could not confirm delivery. Please retry or email contact@digitalavalokan.com."});
});
