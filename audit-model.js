"use strict";
// Deterministic, in-browser assessment. The numeric score only uses the four process questions.
const auditModel = (() => {
  const sectors = {
    property: ["Real estate", "Extract location, budget and visit interest from an enquiry. Have an advisor check the details before suggesting a property."],
    design: ["Interiors & construction", "Turn a project brief into a checklist of rooms, location and preferred dates. Ask a designer to check missing details before estimating."],
    retail: ["Retail & e-commerce", "Classify messages as product, delivery or returns questions. Draft a response from your catalogue for a team member to approve."],
    education: ["Education & training", "Group enquiries by course and preferred batch. Draft the relevant course information for a counsellor to check."],
    services: ["Professional services", "Summarise the requested service and deadline. Draft a short discovery agenda for the consultant who will call."],
    clinic: ["Clinics", "Group administrative requests by preferred callback time. Have reception confirm a slot. Keep patient details and medical questions outside marketing tools."],
    local: ["Local services", "Extract the requested service, area and preferred time. Let a team member confirm availability before promising a slot."],
    other: ["Other business", "Group enquiries by intent and draft a short summary. Have a team member verify the next action before contacting anyone."]
  };
  const tools = {
    inbox: ["Phone, email or WhatsApp", "Start with a shared enquiry register and a link back to each conversation."],
    sheet: ["Spreadsheet", "Add a unique enquiry ID, an owner, a next-action date and a status column to your sheet."],
    crm: ["CRM or sales app", "Use the existing CRM record for routing and reminders. Test for duplicates before adding a new integration."],
    custom: ["Custom software", "Map the input fields and test one handoff in your existing software with fictional data."],
    none: ["No consistent tool", "Set up one shared list before connecting any new tools."]
  };
  const checks = [
    {key:"capture", label:"Capture", ask:"Where do new enquiries get recorded?",
      answers:["Separate chats or notes","One list, updated manually","One list, updated automatically"],
      risk:["An enquiry can stay hidden in a personal inbox.","A manual copy can be missed or entered twice."],
      action:"Bring every channel into one list", fix:"Start with the busiest source. Save each enquiry with a reference and check for an existing contact before creating another record.",
      verify:"Compare the number received with the number recorded each day."},
    {key:"owner", label:"Ownership", ask:"Who is responsible for the next reply?",
      answers:["Whoever notices it","Someone is assigned manually","A named owner is set by rule"],
      risk:["Two people may assume the other person has replied.","Enquiries can wait while someone assigns them."],
      action:"Give each enquiry an owner", fix:"Assign new requests by service or availability. Send anything unassigned to a named backup.",
      verify:"Count enquiries still unassigned at the end of each shift."},
    {key:"reply", label:"Response", ask:"During working hours, how soon does a person usually reply?",
      answers:["Over a day or unknown","16 minutes to one day","Within 15 minutes"],
      risk:["Late replies may go unnoticed without a first-response time.","People who want a quick answer may wait through a busy period."],
      action:"Flag unanswered enquiries", fix:"Record the arrival time. Notify the owner when the agreed reply window is close and offer a draft response for review.",
      verify:"Compare median time to the first human reply before and after the pilot."},
    {key:"follow", label:"Follow-up", ask:"How do you remember to follow up?",
      answers:["Memory or chat history","A manual list or calendar","Automatic reminders with a due date"],
      risk:["A promised callback may disappear under newer messages.","A date can pass without anyone seeing the missed task."],
      action:"Turn callbacks into dated tasks", fix:"Set a due time when you agree a callback. Remind the owner once and stop reminders when the request closes.",
      verify:"Count overdue callbacks and completed callbacks separately."}
  ];
  function number(value,min,max) {
    if(!/^\d+$/.test(String(value)) || Number(value)<min || Number(value)>max) throw Error("Check the numeric fields.");
    return Number(value);
  }
  const format = hours => hours > 0 && hours < 0.1 ? "under 0.1" :
    hours.toLocaleString("en-IN",{maximumFractionDigits:1});
  function evaluate(data) {
    if(!Object.hasOwn(sectors,data.sector)||!Object.hasOwn(tools,data.tool)) throw Error("Choose a business and tool.");
    const volume=number(data.volume,0,1000000), people=number(data.people,1,100000);
    const minutes=number(data.minutes,0,480), share=number(data.share,0,100);
    const entries=checks.map(c=>{
      const level=number(data[c.key],0,2);
      return {...c, level, answer:c.answers[level], points:level*12.5, gap:c.risk[level]};
    });
    const gaps=entries.filter(c=>c.level<2).sort((a,b)=>a.level-b.level);
    const score=Math.round(entries.reduce((sum,c)=>sum+c.points,0));
    const hours=volume*minutes/60, saved=hours*share/100;
    const sector=sectors[data.sector], tool=tools[data.tool];
    const first=gaps[0];
    const action=first?.action || "Check how exceptions are handled";
    const fix=first?.fix || "Test a duplicate enquiry, an absent advisor and a cancelled callback. Check that the right person sees each exception.";
    const verify=first?.verify || "Review exceptions weekly and check that no closed task receives another reminder.";
    const team=people===1 ? "Use a personal daily queue with protected time for callbacks." :
      "Make one person responsible for reviewing exceptions across your team of "+people+".";
    const summary=[
      "Readiness "+score+"/100 · "+sector[0]+" · "+tool[0],
      volume+" enquiries/month · "+people+" on the team · "+minutes+" manual min/enquiry",
      ...entries.map(c=>c.label+" — "+c.answer),
      "Time scenario — "+share+"% of "+format(hours)+" hours = "+format(saved)+" hours/month",
      "First priority — "+action
    ].join("\n");
    return {entries,gaps,score,sector,tool,team,hours,saved,volume,minutes,share,people,action,fix,verify,summary};
  }
  function validSlot(value,now=Date.now()) {
    if(!value) return true;
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return false;
    const ist=new Date(value+":00Z"), local=ist.getUTCHours();
    return Number.isFinite(ist.valueOf()) && ist.toISOString().slice(0,16)===value &&
      ist.getUTCDay()!==0 && local>=9 && local<18 && ist.getUTCFullYear()<=2099 &&
      ist.valueOf()-19800000>now;
  }
  function brief(result, preferred, include, notes) {
    const lines=["Automation audit | Consultation request"];
    if(preferred) lines.push("Preferred time (unconfirmed) — "+preferred.replace("T"," ")+" IST");
    if(include) lines.push(result.summary);
    if(notes.trim()) lines.push("Notes — "+notes.trim());
    return lines.join("\n");
  }
  return {sectors,tools,checks,evaluate,format,validSlot,brief};
})();
if(typeof module!=="undefined") module.exports=auditModel;
