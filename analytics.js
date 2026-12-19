const productionDomain = [
  "digitalavalokan.com",
  "www.digitalavalokan.com",
].includes(location.hostname);
const preferenceKey = "agencyAnalytics";
let choice;
try {
  choice = localStorage.getItem(preferenceKey);
} catch {
  /* Analytics stays optional. */
}
// First-party totals contain only a fixed channel, an action and the server's IST day.
let landingSent = false;
function countActivity(event) {
  if (!productionDomain || choice !== "allow") return;
  try {
    const query = new URLSearchParams(location.search);
    const ref = document.referrer ? new URL(document.referrer).hostname : "";
    const internal = ["digitalavalokan.com", "www.digitalavalokan.com"].includes(ref);
    const tag = query.get("utm_campaign") || "";
    const source = (query.get("utm_source") || "").toLowerCase();
    const tagged = !!(source || tag || query.get("utm_medium"));
    const googleRef = /(^|\.)google\.(com|co\.in)$/.test(ref);
    const entry = !internal || tagged;
    let channel = source === "google" && /^(google_business_profile$|gbp_)/.test(tag)
      ? "gbp" : source === "google" || (!tagged && googleRef) ? "google" : "other";
    try {
      if (entry) sessionStorage.setItem("agencyClickSource", channel);
      else channel = sessionStorage.getItem("agencyClickSource") || "other";
    } catch { /* Counters work without storage. */ }
    if (event === "landing") {
      if (landingSent || !entry || performance.getEntriesByType("navigation")[0]?.type === "reload") return;
      landingSent = true;
    }
    fetch("https://fgtxbwvpghpkurpabvor.supabase.co/functions/v1/agency-owner", {
      method:"POST", credentials:"omit", keepalive:true, referrerPolicy:"no-referrer",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"count",event,channel}),
    }).catch(()=>{});
  } catch { /* Optional metrics never block an enquiry. */ }
}

let started = false;
function startAnalytics() {
  if (!productionDomain || started || choice !== "allow") return;
  started = true;
  countActivity("landing");
  const measurementId = "G-7B8Y4SK4V4";
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
  document.head.append(script);

  window.dataLayer = window.dataLayer || [];
  function track() {
    if (choice === "allow") window.dataLayer.push(arguments);
  }
  track("js", new Date());
  track("config", measurementId);
  document.addEventListener("agency:review-received", () => {
    track("event", "agency_workflow_review_submitted", {
      lead_type: "agency_workflow_review",
    });
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-event]");
    if (link) track("event", link.dataset.event);
    if (link?.dataset.event === "agency_call_click") countActivity("call");
    if (link?.dataset.event === "agency_whatsapp_click") countActivity("whatsapp");
  });
}

function showPreference() {
  const status = document.querySelector("[data-consent-status]");
  if (status)
    status.textContent =
      choice === "allow" ? "Analytics is allowed." : "Analytics is off.";
}

if (!choice && !document.querySelector("[data-consent-status]")) {
  const panel = document.createElement("aside");
  panel.className = "consent-panel";
  panel.setAttribute("aria-label", "Optional website analytics");
  panel.innerHTML =
    '<div class="wrap"><p>May we use Google Analytics and our own counters to measure visits, contact clicks and enquiries? <a href="/cookie-policy">Cookie policy</a></p><div class="actions"><button type="button" class="button" data-consent="allow">Allow analytics</button><button type="button" class="button secondary" data-consent="decline">Decline analytics</button></div></div>';
  document.querySelector("footer")?.before(panel);
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-consent]");
  if (!button) return;
  choice = button.dataset.consent;
  try {
    localStorage.setItem(preferenceKey, choice);
  } catch {
    /* Use this page's choice. */
  }
  window["ga-disable-G-7B8Y4SK4V4"] = choice !== "allow";
  if (choice === "decline") {
    try { sessionStorage.removeItem("agencyClickSource"); } catch {}
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.split("=")[0].trim();
      if (!/^_ga(?:_|$)/.test(name)) continue;
      for (const domain of [
        "",
        "; Domain=" + location.hostname,
        "; Domain=digitalavalokan.com",
      ]) {
        document.cookie = name + "=; Max-Age=0; Path=/" + domain;
      }
    }
  }
  document.querySelector(".consent-panel")?.remove();
  showPreference();
  startAnalytics();
});
showPreference();
startAnalytics();

// Carry campaign tags through the site's navigation for this tab.
const agencyCampaignFields = ["utm_source", "utm_medium", "utm_campaign"];
const entryQuery = new URLSearchParams(location.search);
if (agencyCampaignFields.some((field) => entryQuery.get(field))) {
  try {
    const campaign = Object.fromEntries(
      agencyCampaignFields.map((field) => [
        field,
        (entryQuery.get(field) || "").slice(0, 100),
      ]),
    );
    sessionStorage.setItem("agencyCampaign", JSON.stringify(campaign));
  } catch {
    /* The form also works when browser storage is unavailable. */
  }
}
