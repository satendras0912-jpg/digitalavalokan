"use strict";
(() => {
  const planner = document.querySelector("#budget");
  const plan = planner.querySelector("#management");
  const spend = planner.querySelector("#spend");
  const total = planner.querySelector("#total");
  const currency = new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 0,
  });
  function calculate() {
    const fee = Number(plan.value);
    const media = spend.valueAsNumber;
    const valid = Number.isSafeInteger(media + fee) && media >= 0 && media <= 999999999;
    planner.querySelector("#fee").textContent = currency.format(fee);
    planner.querySelector("#media").textContent = valid ? currency.format(media) : "—";
    spend.setAttribute("aria-invalid", String(!valid));
    total.classList.toggle("invalid", !valid);
    total.textContent = valid
      ? currency.format(media + fee)
      : "Enter a whole amount from ₹0 to ₹99,99,99,999.";
  }
  plan.addEventListener("change", calculate);
  spend.addEventListener("input", calculate);
  calculate();
  planner.hidden = false;
  document.querySelector("#planner-link").hidden = false;
})();
