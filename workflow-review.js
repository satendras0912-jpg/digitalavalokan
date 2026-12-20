(() => {
  const form = document.getElementById("workflow-review");
  const status = document.getElementById("enquiry-status");
  const button = form.querySelector("button[type=submit]");
  const topics = {
    "ad-video-production": "Ad video production",
    "meta-ads": "Meta Ads management",
    "google-ads": "Google Ads management",
    "business-ai-automation": "Custom AI automation",
  };
  const packages = {
    "video": "AI video ads (two 15-second videos)",
    "meta": "Meta Ads monthly management",
    "google": "Google Ads monthly management",
    "both": "Meta and Google Ads monthly management",
    "automation": "AI workflow setup",
    "growth": "Complete Growth monthly package",
    "enterprise": "Enterprise automation quote",
  };
  const examples = {
    "salessetu": "Lead workflow",
    "kavyarpit-realty": "Property website",
    "avalokan-books": "Digital storefront",
  };
  const industries = {
    "real-estate": ["Real estate", "For example, we need to connect property enquiries with confirmed site visits."],
    "interior-designers": ["Interior design", "For example, we need project briefs for kitchen and wardrobe design calls."],
    "coaching-institutes": ["Coaching institute", "For example, route course enquiries to the right batch and follow up on demo attendance."],
    "clinics": ["Clinic marketing", "Describe the front desk process only. Please leave out patient and medical details."],
    "local-businesses": ["Local business", "For example, route WhatsApp requests to our available staff for booking confirmation."]
  };
  const query = new URLSearchParams(location.search);
  const industry = query.get("industry");
  const packageKey = query.get("package");
  const serviceKey = query.get("service");
  const example = query.get("example");
  const topic = !document.getElementById("review-title") ? ""
    : Object.hasOwn(packages, packageKey) ? packages[packageKey]
    : Object.hasOwn(topics, serviceKey) ? topics[serviceKey]
    : Object.hasOwn(examples, example) ? examples[example]
    : Object.hasOwn(industries, industry) ? industries[industry][0] : "";
  const brief = form.elements.namedItem("workflow");
  if (topic) {
    document.getElementById("review-title").textContent = topic + " enquiry";
    brief.maxLength = 2000 - topic.length - 3;
    if (Object.hasOwn(industries, industry) && topic === industries[industry][0]) {
      brief.placeholder = industries[industry][1];
      if (industry === "clinics") {
        document.getElementById("review-title").nextElementSibling.textContent =
          "For clinic teams only. Do not submit patient details or medical questions. All fields are required unless marked optional.";
      }
    }
  }
  let requestId, fingerprint, eventKey, withdrawalKey;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const payload = new URLSearchParams(new FormData(form));
    if (topic) payload.set("workflow", topic + " — " + brief.value.trim());
    try {
      const campaign = JSON.parse(
        sessionStorage.getItem("agencyCampaign") || "{}",
      );
      for (const field of ["utm_source", "utm_medium", "utm_campaign"]) {
        if (campaign[field]) payload.set(field, campaign[field]);
      }
    } catch {
      /* Optional campaign context. */
    }
    if (fingerprint !== payload.toString()) {
      fingerprint = payload.toString();
      requestId = crypto.randomUUID();
      eventKey = crypto.randomUUID();
      withdrawalKey = crypto.randomUUID();
    }
    payload.set("request_id", requestId);
    try {window.agencyMeasurement?.(payload,eventKey,withdrawalKey);} catch { /* Always allow enquiry delivery. */ }
    button.disabled = true;
    status.textContent = "Sending your request…";
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: payload,
        credentials: "omit",
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json();
      if (!response.ok || result.reference !== requestId) {
        status.textContent =
          result.error ||
          "We could not confirm your request. Please retry or email the agency.";
        return;
      }
      status.textContent =
        "Your request has been received. Your reference is " +
        result.reference +
        ". We’ll follow up by email.";
      form.reset();
      fingerprint = undefined;
      const accepted=new Event("agency:review-received");
      accepted.measurementId=eventKey;
      document.dispatchEvent(accepted);
    } catch {
      status.textContent =
        "We could not confirm delivery. Please retry with the same details or email the agency.";
    } finally {
      button.disabled = false;
      status.focus();
    }
  });
})();
