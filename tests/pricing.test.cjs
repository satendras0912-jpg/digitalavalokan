const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = file => fs.readFileSync(file, "utf8");
const page = read("pricing.html");
const packages = ["video", "meta", "google", "both", "automation", "growth", "enterprise"];

test("pricing is discoverable, with a single canonical and sitemap entry", () => {
  const url = "https://digitalavalokan.com/pricing";
  assert(page.includes('rel="canonical" href="' + url + '"'));
  assert.equal(read("sitemap.xml").split("<loc>" + url + "</loc>").length, 2);
  for (const file of ["index.html", "contact.html", "services.html",
    ...["services", "industries"].flatMap(dir => fs.readdirSync(dir)
      .filter(file => file.endsWith(".html")).map(file => dir + "/" + file))]) {
    assert.match(read(file), /href="\/pricing(#[a-z]+)?"/, file);
  }
  for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert(page.includes('id="' + id + '"'));
  assert(read("industries/interior-designers.html").includes('id="sample-ad"'));
  for (const price of ["₹14,999", "₹22,999", "₹24,999", "₹49,999"]) assert(page.includes(price));
});

test("only recognised packages label the agency brief and preserve its campaign", async () => {
  const labels = new Set();
  for (const key of [...packages, "unknown", "constructor", "__proto__"]) {
    const known = packages.includes(key);
    if (known) assert(page.includes('href="/contact?package=' + key + '#workflow-review"'));
    let submit, sent;
    const field = {value: "Please discuss our launch", maxLength: 2000};
    const title = {textContent: "Your enquiry"};
    const nodes = {
      "review-title": title, "enquiry-status": {focus() {}},
      "workflow-review": {
        action: "mock", querySelector: () => ({}), elements: {namedItem: () => field},
        reset() {}, addEventListener: (_, fn) => { submit = fn; }
      }
    };
    vm.runInNewContext(read("workflow-review.js"), {
      document: {getElementById: id => nodes[id], dispatchEvent() {}},
      sessionStorage: {getItem: () => JSON.stringify({utm_campaign:"gbp_test"})},
      location: {search:"?package=" + key}, crypto, Event, URLSearchParams, AbortSignal,
      FormData: class {constructor() {return [["workflow", field.value]];}},
      fetch: async (_, opts) => {
        sent = opts.body;
        return Response.json({reference: sent.get("request_id")});
      }
    });
    await submit({preventDefault() {}});
    const prefix = known ? title.textContent.replace(/ enquiry$/, "") + " — " : "";
    if (known) labels.add(prefix);
    else assert.equal(title.textContent, "Your enquiry");
    assert.equal(sent.get("workflow"), prefix + field.value);
    assert.equal(sent.get("utm_campaign"), "gbp_test");
    assert.equal(field.maxLength + prefix.length, 2000);
  }
  assert.equal(labels.size, packages.length);
});

test("planner adds media once and rejects invalid spend", () => {
  const nodes = {};
  const select = key => nodes[key] ??= {
    querySelector: select, addEventListener(name, cb) {this[name] = cb;},
    classList: {toggle() {}}, setAttribute() {}
  };
  const plan = select("#management"), spend = select("#spend"), total = select("#total");
  spend.valueAsNumber = 30000;
  vm.runInNewContext(read("pricing.js"), {document: {querySelector: select}});
  for (const [fee, amount] of [[14999,"₹44,999"],[22999,"₹52,999"],[49999,"₹79,999"]]) {
    assert(page.includes('value="' + fee + '"'));
    plan.value = String(fee);
    plan.change();
    assert.equal(total.textContent, amount);
  }
  for (const invalid of [NaN, -1, 1.5, 1e9]) {
    spend.valueAsNumber = invalid;
    spend.input();
    assert.match(total.textContent, /Enter a whole amount/);
  }
});
