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
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-event]");
    if (link) track("event", link.dataset.event);
  });
}
