// Keep local checks and deployment previews out of the production property.
if (
  ["digitalavalokan.com", "www.digitalavalokan.com"].includes(location.hostname)
) {
  const measurementId = "G-7B8Y4SK4V4";
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
  document.head.append(script);

  window.dataLayer = window.dataLayer || [];
  function track() {
    window.dataLayer.push(arguments);
  }
  track("js", new Date());
  track("config", measurementId);
  document.addEventListener("agency:review-received", () => {
    track("event", "agency_workflow_review_submitted", {lead_type: "agency_workflow_review"});
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-event]");
    if (link) track("event", link.dataset.event);
  });
}

// Carry campaign tags through the site's navigation for this tab.
const agencyCampaignFields = ["utm_source", "utm_medium", "utm_campaign"];
const entryQuery = new URLSearchParams(location.search);
if (agencyCampaignFields.some((field) => entryQuery.get(field))) {
  try {
    const campaign = Object.fromEntries(agencyCampaignFields.map((field) => [
      field, (entryQuery.get(field) || "").slice(0, 100)
    ]));
    sessionStorage.setItem("agencyCampaign", JSON.stringify(campaign));
  } catch { /* The form also works when browser storage is unavailable. */ }
}
