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
let started = false;
function startAnalytics() {
  if (!productionDomain || started || choice !== "allow") return;
  started = true;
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
    '<div class="wrap"><p>May we use Google Analytics to measure visits and agency enquiries? <a href="/cookie-policy.html">Cookie policy</a></p><div class="actions"><button type="button" class="button" data-consent="allow">Allow analytics</button><button type="button" class="button secondary" data-consent="decline">Decline analytics</button></div></div>';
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
