"use strict";

(() => {
  const stages = [ "Identified", "Contacted", "Interested", "Qualified", "Demo completed", "Proposal sent", "Won", "Lost" ];
  const services = [ "Digital Marketing", "Automation Setup", "Business Growth System", "Business SEO", "Other" ];
  const today = () => stamp(Date.now()).slice(0, 10);
  const empty = () => ({
    prospects: [],
    tasks: [],
    clients: [],
    proposals: [],
    transactions: [],
    team: []
  });
  let db = empty(), busy = false, epoch = 0;
  const ownerName = id => id === "Founder" ? "Founder" : db.team.find((m => m.id === id))?.name || "Unassigned";
  const memberIds = () => [ "Founder", ...db.team.filter((t => t.status !== "Inactive")).map((t => t.id)) ];
  const members = () => [ {
    id: "Founder",
    name: "Founder",
    role: "Agency owner",
    status: "Active"
  }, ...db.team ];
  const crmRef = '<a class="crmRef" href="/owner">Open CRM</a>';
  let state = {
    view: "overview",
    month: today().slice(0, 7),
    search: "",
    filter: "All",
    modal: null
  };
  const navs = [ [ "overview", "Overview", "▦" ], [ "prospects", "Prospects", "◎" ], [ "pipeline", "Sales Pipeline", "▤" ], [ "tasks", "Meetings & Follow-ups", "◷" ], [ "proposals", "Proposals", "▧" ], [ "clients", "Clients", "◇" ], [ "revenue", "Revenue & Expenses", "₹" ], [ "recurring", "Recurring Revenue", "↻" ], [ "team", "Team Performance", "◉" ], [ "analytics", "Business Analytics", "▥" ] ];
  const headings = {
    overview: [ "Business overview", "Track revenue, opportunities and next actions in one place." ],
    prospects: [ "Prospect management", "Record qualified businesses, requirements and next follow-ups." ],
    pipeline: [ "Sales pipeline", "Move opportunities through each sales stage." ],
    tasks: [ "Meetings & follow-ups", "Plan calls, demos, follow-ups and delivery reviews." ],
    proposals: [ "Proposals & quotations", "Track commercial proposals from draft to decision." ],
    clients: [ "Client management", "Track onboarding, service delivery and client relationships." ],
    revenue: [ "Revenue & expenses", "Track received revenue, costs and pending payments separately." ],
    recurring: [ "Recurring revenue", "Review active retainers, renewal dates and monthly commitments." ],
    team: [ "Team performance", "Review assigned opportunities and follow-up completion." ],
    analytics: [ "Business analytics", "Understand the sales funnel, sources, actual collections and goals." ]
  };
  const ru = n => "₹" + Number(n || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2
  }), num = n => Number(n || 0).toLocaleString("en-IN"), esc = x => String(x ?? "").replace(/[&<>"']/g, (a => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[a]))), fmt = d => d ? new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(d + "T00:00:00Z")) : "—", short = d => d ? new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC"
  }).format(new Date(d + "T00:00:00Z")) : "—", monthName = m => new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(m + "-01T00:00:00Z"));
  const sum = (arr, k) => arr.reduce(((s, x) => s + Math.round(Number(x[k] || 0) * 100)), 0) / 100, openPros = () => db.prospects.filter((p => ![ "Won", "Lost", "Inactive" ].includes(p.stage))), inMonth = x => x.slice(0, 7) === state.month, monthRecords = () => db.transactions.filter((x => inMonth(x.date))), paid = type => monthRecords().filter((x => x.type === type && x.status === "Paid" && x.date <= today())), income = () => sum(paid("Income"), "amount"), expense = () => sum(paid("Expense"), "amount"), activeClients = () => db.clients.filter((c => c.status === "Active" && c.start <= today())), mrr = () => sum(activeClients(), "fee"), pendingTasks = () => db.tasks.filter((t => t.status === "Pending")).sort(((a, b) => (a.date + a.time).localeCompare(b.date + b.time))), pct = (a, b) => b ? Math.round(a / b * 100) : 0
  // Existing enquiries remain canonical in the CRM. Never import legacy won totals as cash.
  ;
  function project(rows, crm) {
    const data = empty();
    for (const {id: id, kind: kind, payload: payload, version: version} of rows) {
      if (!Object.hasOwn(data, kind) || !Number.isSafeInteger(version)) throw Error("Unexpected record.");
      data[kind].push({
        ...payload,
        id: id,
        version: version
      });
    }
    const leads = flatten(crm).filter((r => r.stage !== "test"));
    const stageMap = {
      new: "Identified",
      qualified: "Qualified",
      meeting: "Qualified",
      proposal: "Proposal sent",
      won: "Won",
      lost: "Lost",
      inactive: "Inactive"
    };
    for (const r of leads) {
      const step = salesStep(r), d = r.deal || {}, name = d.client || r.business || "Agency enquiry";
      const due = r.appointment || r.review_at || (r.stage === "new" ? Date.parse(r.received_at) + 3600000 : r.stage === "contacted" ? Date.parse(r.contacted_at || r.version || r.received_at) + 86400000 : null);
      const when = due ? stamp(due) : "";
      const open = ![ "lost", "inactive", "won" ].includes(step);
      data.prospects.push({
        id: "crm-" + r.id,
        business: name,
        contact: "Agency CRM",
        location: d.area || "",
        source: labels[r.channel] || "CRM",
        service: packages[d.service]?.[0] || "To scope",
        stage: step === "new" && r.stage === "contacted" ? "Contacted" : stageMap[step],
        value: (d.value || 0) / 100,
        owner: "Founder",
        next: open ? when.slice(0, 10) : "",
        created: stamp(r.received_at).slice(0, 10),
        notes: ""
      });
      if (when && (open || isBooked(r))) data.tasks.push({
        id: "crm-" + r.id,
        business: name,
        title: isBooked(r) ? "Consultation" : r.stage === "new" ? "First reply" : "Review follow-up",
        date: when.slice(0, 10),
        time: when.slice(11),
        kind: isBooked(r) ? "Meeting" : "Follow-up",
        owner: "Founder",
        status: "Pending",
        notes: ""
      });
    }
    return data;
  }
  function clearSession(message = "") {
    ++epoch;
    token = "";
    clearTimeout(expiry);
    db = empty();
    busy = false;
    state = {
      view: "overview",
      month: today().slice(0, 7),
      filter: "All",
      search: "",
      modal: null
    };
    byId("workspace").hidden = true;
    byId("revenueGate").hidden = false;
    byId("workspace").inert = false;
    document.body.classList.remove("busy");
    byId("backdrop").inert = false;
    byId("signInMessage").textContent = message;
    byId("fields").replaceChildren();
    byId("content").replaceChildren();
    byId("toast").classList.remove("show");
    byId("toast").textContent = "";
    byId("backdrop").classList.remove("open");
    byId("backdrop").setAttribute("aria-hidden", "true");
    byId("sidebar").classList.remove("open");
    byId("mobileOverlay").classList.remove("open");
    lastFocus = null;
    window.google?.accounts.id.disableAutoSelect();
  }
  function lock(on) {
    busy = on;
    byId("workspace").inert = on;
    byId("backdrop").inert = on;
    document.body.classList.toggle("busy", on);
  }
  async function syncRevenue(write = null) {
    if (!token || busy) return;
    const session = epoch;
    lock(true);
    let saved = false;
    try {
      if (write) {
        const result = await request(write);
        if (session !== epoch) return;
        if (!result.ok) throw Error("Save was not confirmed.");
        saved = true;
        if (state.modal) closeModal();
      }
      const [ledger, crm] = await Promise.all([ request({
        action: "revenue_list"
      }), request({
        action: "list"
      }) ]);
      if (session !== epoch) return;
      db = project(ledger.rows, crm);
      byId("month").value = state.month;
      byId("workspace").hidden = false;
      byId("revenueGate").hidden = true;
      render();
      if (saved) showToast("Saved. Dashboard refreshed.");
    } catch (err) {
      if (session !== epoch) return;
      if (saved) {
        clearSession("Saved, but refresh failed. Sign in again to reload the dashboard.");
        return;
      }
      if (byId("workspace").hidden) {
        clearSession("Unable to load agency data. Check access and try again.");
        return;
      }
      showToast(write ? "Save not confirmed. Close and refresh before retrying. Check dates, amounts and record version." : "Refresh failed. Showing previously loaded records.");
    } finally {
      if (session === epoch) lock(false);
    }
  }
  async function commit(kind, id, data) {
    if (busy || !token || id.startsWith("crm-")) return;
    const current = db[kind].find((r => r.id === id));
    const command = {
      action: data ? "revenue_save" : "revenue_archive",
      kind: kind,
      id: id,
      version: current?.version || 0
    };
    if (data) command.payload = Object.fromEntries(definitions[kind].map((f => [ f.key, data[f.key] ])));
    await syncRevenue(command);
  }
  function startRevenue() {
    window.revenueLogout = clearSession;
    byId("signOut").onclick = () => clearSession();
    byId("reloadData").onclick = () => syncRevenue();
    window.addEventListener("pagehide", (() => clearSession()));
    const script = node("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onerror = () => {
      byId("signInMessage").textContent = "Google sign-in could not load. Reload to try again.";
    };
    script.onload = () => {
      google.accounts.id.initialize({
        client_id: clientId,
        auto_select: false,
        callback: res => {
          if (token || !res.credential) return;
          token = res.credential;
          expiry = setTimeout((() => clearSession("Session expired. Sign in again.")), 55 * 60000);
          byId("signInMessage").textContent = "Checking owner access…";
          syncRevenue();
        }
      });
      google.accounts.id.renderButton(byId("google"), {
        type: "standard",
        size: "large",
        theme: "outline"
      });
    };
    document.head.append(script);
  }
  function cls(status) {
    return [ "Won", "Paid", "Completed", "Active", "Accepted" ].includes(status) ? "success" : [ "Lost", "Rejected", "Cancelled", "Churned", "Overdue" ].includes(status) ? "danger" : [ "Pending", "Onboarding", "Proposal sent", "Sent", "Planned", "Today" ].includes(status) ? "warning" : [ "Demo completed", "Qualified", "Interested", "Under review" ].includes(status) ? "blue" : "";
  }
  const statusBadge = s => '<span class="badge ' + cls(s) + '">' + esc(s) + "</span>";
  const btn = (label, action, kind = "secondary", extra = "") => '<button class="btn ' + kind + " " + extra + '" data-action="' + esc(action) + '">' + esc(label) + "</button>";
  const ghost = (label, action) => '<button class="ghost small" data-action="' + esc(action) + '">' + esc(label) + "</button>";
  const sub = (title, value, note) => '<div class="card"><small>' + esc(title) + '</small><div class="big">' + esc(value) + "</div><small>" + esc(note) + "</small></div>";
  function kpi(label, value, note, icon, color = "") {
    return '<div class="kpi"><div class="label">' + esc(label) + '<span class="miniicon ' + color + '">' + esc(icon) + '</span></div><div class="metric">' + esc(value) + '</div><div class="k-sub">' + esc(note) + "</div></div>";
  }
  function table(headers, rows) {
    return rows.length ? '<div class="table-wrap"><table><thead><tr>' + headers.map((h => "<th>" + esc(h) + "</th>")).join("") + "</tr></thead><tbody>" + rows.map((r => "<tr>" + r.map((c => "<td>" + c + "</td>")).join("") + "</tr>")).join("") + "</tbody></table></div>" : '<div class="empty">No matching records.</div>';
  }
  const card = (title, subtitle, body, action = "") => '<section class="card"><div class="card-top"><div><h2>' + esc(title) + "</h2>" + (subtitle ? "<p>" + esc(subtitle) + "</p>" : "") + "</div>" + action + "</div>" + body + "</section>";
  function options(vals, value) {
    return vals.map((v => "<option " + (v === value ? "selected" : "") + ">" + esc(v) + "</option>")).join("");
  }
  function stageOpts(vals, current) {
    return vals.map((v => '<option value="' + esc(v) + '" ' + (v === current ? "selected" : "") + ">" + esc(v) + "</option>")).join("");
  }
  function filterBar(list, placeholder = "Search records…") {
    return '<div class="toolbar"><input id="search" class="search" placeholder="' + esc(placeholder) + '" value="' + esc(state.search) + '" aria-label="Search records"><select id="filter" aria-label="Filter records">' + options([ "All", ...list ], state.filter) + "</select></div>";
  }
  function matching(rows, field) {
    let q = state.search.trim().toLowerCase();
    return rows.filter((x => (!q || [ ...Object.values(x), ownerName(x.owner) ].some((v => String(v).toLowerCase().includes(q)))) && (state.filter === "All" || x[field] === state.filter)));
  }
  const rowActions = (kind, id) => id.startsWith("crm-") ? crmRef : '<div class="cell-actions">' + ghost("Edit", "edit:" + kind + ":" + id) + ghost("Archive", "delete:" + kind + ":" + id) + "</div>";
  function chart() {
    let weeks = [ 1, 2, 3, 4, 5 ].map((w => ({
      label: "W" + w,
      rev: 0,
      exp: 0
    })));
    for (const t of monthRecords().filter((t => t.status === "Paid" && t.date <= today()))) {
      let w = Math.min(4, Math.floor((Number(t.date.slice(8)) - 1) / 7));
      weeks[w][t.type === "Income" ? "rev" : "exp"] += +t.amount;
    }
    let max = Math.max(10000, ...weeks.flatMap((w => [ w.rev, w.exp ])));
    max = Math.ceil(max / 10000) * 10000;
    return '<div class="legend"><span><i class="dot c-rev"></i>Collected revenue</span><span><i class="dot c-exp"></i>Paid expenses</span></div><div class="chart-shell"><div class="yaxis">' + [ max, .75 * max, .5 * max, .25 * max, 0 ].map((v => "<span>" + ru(v) + "</span>")).join("") + '</div><div class="chart">' + weeks.map((w => '<div class="chart-col"><div class="bar-pair"><div class="bar rev" style="height:' + w.rev / max * 100 + '%" title="' + w.label + " revenue " + ru(w.rev) + '"></div><div class="bar exp" style="height:' + w.exp / max * 100 + '%" title="' + w.label + " expenses " + ru(w.exp) + '"></div></div><small>' + w.label + "</small></div>")).join("") + "</div></div>";
  }
  function pipeSummary() {
    const p = openPros(), ls = stages.slice(0, 6).map((s => ({
      s: s,
      n: p.filter((x => x.stage === s)).length
    }))), max = Math.max(1, ...ls.map((x => x.n)));
    return ls.map(((x, i) => '<div class="pipe-row"><span>' + esc(x.s) + '</span><div class="track"><div class="fill" style="width:' + 100 * x.n / max + "%;background:" + [ "#9cbdba", "#7aadab", "#509c98", "#2b9189", "#148579", "#0d6d64" ][i] + '"></div></div><span class="pipe-count">' + x.n + "</span></div>")).join("") + '<div class="pipe-footer"><span>Open pipeline value</span><strong>' + ru(sum(p, "value")) + "</strong></div>";
  }
  function taskList() {
    let items = pendingTasks().slice(0, 4);
    return items.length ? '<div class="list dashboard-tasks">' + items.map((t => '<div class="list-item"><div class="date-box">' + esc(t.date.slice(-2)) + "<small>" + esc(short(t.date).split(" ").slice(1).join(" ")) + '</small></div><div class="grow"><b>' + esc(t.title) + "</b><small>" + esc(t.business) + " · " + esc(t.time) + "</small></div>" + statusBadge(t.date < today() ? "Overdue" : t.date === today() ? "Today" : "Upcoming") + "</div>")).join("") + "</div>" : '<div class="empty">No pending follow-ups.</div>';
  }
  function overview() {
    const rev = income(), ex = expense();
    return '<div class="kpis">' + kpi("Collected revenue", ru(rev), "Paid income · selected month", "₹") + kpi("Operating surplus", ru(rev - ex), "Collected income less paid expenses", "↗", "amber") + kpi("Monthly recurring", ru(mrr()), activeClients().filter((c => c.fee > 0)).length + " active retainer clients", "↻", "blue") + kpi("Open opportunities", num(openPros().length), ru(sum(openPros(), "value")) + " pipeline value", "◇") + '</div><div class="layout">' + card("Revenue & expenses", monthName(state.month), chart() + '<div class="goal"><div class="goal-line"><span>Monthly collection target</span><span>' + ru(rev) + ' / ₹1,00,000</span></div><div class="track"><div class="fill" style="width:' + Math.min(100, rev / 1000) + '%"></div></div><div class="note">' + pct(rev, 100000) + "% of illustrative target achieved</div></div>", ghost("View ledger", "nav:revenue")) + card("Sales pipeline", "Open prospects by current stage", pipeSummary(), ghost("View pipeline", "nav:pipeline")) + '</div><div class="layout">' + card("Priority prospects", "Open opportunities with next action", table([ "Business", "Stage", "Value", "Next follow-up" ], openPros().slice().sort(((a, b) => (a.next || "9999").localeCompare(b.next || "9999"))).slice(0, 4).map((p => [ "<b>" + esc(p.business) + "</b><small>" + esc(p.service) + "</small>", statusBadge(p.stage), '<span class="number">' + ru(p.value) + "</span>", esc(short(p.next)) ]))), ghost("View all", "nav:prospects")) + card("Upcoming follow-ups", "Pending tasks · IST", taskList(), ghost("View calendar", "nav:tasks")) + "</div>";
  }
  function prospects() {
    let rows = matching(db.prospects, "stage");
    return '<div class="summary">' + sub("Total prospects", num(db.prospects.length), "All-time registered prospects") + sub("Open pipeline", ru(sum(openPros(), "value")), openPros().length + " open opportunities") + sub("Closed won", num(db.prospects.filter((p => p.stage === "Won")).length), "Won deals, not collected cash") + "</div>" + card("Prospect register", "CRM enquiries and manually added opportunities", filterBar([ ...stages, "Inactive" ], "Search business, location or owner…") + '<div id="records">' + prospectTable(rows) + "</div>", btn("Export CSV", "export:prospects", "secondary", "small"));
  }
  function prospectTable(rows) {
    return table([ "Business", "Location / source", "Service", "Stage", "Value", "Follow-up", "Owner", "Actions" ], rows.map((p => [ "<b>" + esc(p.business) + "</b><small>" + esc(p.contact) + "</small>", esc(p.location) + "<small>" + esc(p.source) + "</small>", esc(p.service), statusBadge(p.stage), '<span class="number">' + ru(p.value) + "</span>", esc(short(p.next)), esc(ownerName(p.owner)), rowActions("prospects", p.id) ])));
  }
  function pipeline() {
    return '<div class="summary">' + sub("Open opportunities", num(openPros().length), "Not won or lost") + sub("Open value", ru(sum(openPros(), "value")), "Estimated deal value, not revenue") + sub("Won value", ru(sum(db.prospects.filter((p => p.stage === "Won")), "value")), "Not yet verified cash") + '</div><div class="kanban">' + [ ...stages, "Inactive" ].map((s => {
      let rows = db.prospects.filter((p => p.stage === s));
      return '<div class="kanban-col"><div class="kanban-header"><b>' + esc(s) + '</b><span class="pill">' + rows.length + '</span></div><div class="note" style="margin:0 0 12px">' + ru(sum(rows, "value")) + "</div>" + rows.map((p => p.id.startsWith("crm-") ? '<div class="kanban-card"><b>' + esc(p.business) + "</b><small>" + esc(p.service) + '</small><div class="price">' + ru(p.value) + "</div>" + crmRef + "</div>" : '<div class="kanban-card"><button data-action="edit:prospects:' + p.id + '">' + esc(p.business) + "</button><small>" + esc(p.service) + '</small><div class="price">' + ru(p.value) + "</div><small>" + esc(ownerName(p.owner)) + " · " + esc(short(p.next)) + '</small><select aria-label="Move ' + esc(p.business) + ' to stage" data-stage="' + p.id + '">' + stageOpts(stages, s) + "</select></div>")).join("") + (rows.length ? "" : '<div class="empty" style="padding:15px">No prospects</div>') + "</div>";
    })).join("") + '</div><p class="note">Edit existing CRM stages in Agency Sales CRM. Marking a prospect Won does not create a payment or automatically count it as received revenue.</p>';
  }
  function taskTable(rows) {
    return table([ "Task / meeting", "Business", "Date & time", "Assigned to", "Status", "Action" ], rows.slice().sort(((a, b) => (a.date + a.time).localeCompare(b.date + b.time))).map((t => [ "<b>" + esc(t.title) + "</b><small>" + esc(t.kind) + "</small>", esc(t.business), esc(fmt(t.date)) + "<small>" + esc(t.time) + "</small>", esc(ownerName(t.owner)), statusBadge(t.status === "Pending" && t.date < today() ? "Overdue" : t.status), t.id.startsWith("crm-") ? crmRef : '<div class="cell-actions">' + (t.status === "Pending" ? ghost("Complete", "complete:" + t.id) : ghost("Reopen", "reopen:" + t.id)) + ghost("Edit", "edit:tasks:" + t.id) + ghost("Archive", "delete:tasks:" + t.id) + "</div>" ])));
  }
  function tasks() {
    return '<div class="summary">' + sub("Pending", num(pendingTasks().length), "Open meetings and follow-ups") + sub("Overdue", num(pendingTasks().filter((t => t.date < today())).length), "Before " + fmt(today()) + "") + sub("Completed", num(db.tasks.filter((t => t.status === "Completed")).length), "All recorded completed tasks") + "</div>" + card("Follow-up worklist", "Today · " + fmt(today()) + " IST", filterBar([ "Pending", "Completed", "Cancelled" ], "Search tasks or companies…") + '<div id="records">' + taskTable(matching(db.tasks, "status")) + "</div>", btn("Export CSV", "export:tasks", "secondary", "small"));
  }
  function proposalTable(rows) {
    return table([ "Business", "Service", "Proposal value", "Sent / draft date", "Valid until", "Status", "Actions" ], rows.map((q => [ "<b>" + esc(q.business) + "</b><small>" + esc(ownerName(q.owner)) + "</small>", esc(q.service), '<span class="number">' + ru(q.amount) + "</span>", esc(fmt(q.date)), esc(fmt(q.valid)), statusBadge(q.stage), rowActions("proposals", q.id) ])));
  }
  function proposals() {
    return '<div class="summary">' + sub("Proposal value", ru(sum(db.proposals, "amount")), "All proposal statuses") + sub("Open proposals", num(db.proposals.filter((q => [ "Draft", "Sent", "Under review" ].includes(q.stage))).length), "Draft, sent or under review") + sub("Accepted value", ru(sum(db.proposals.filter((q => q.stage === "Accepted")), "amount")), "Accepted, not necessarily paid") + "</div>" + card("Commercial proposals", "Draft proposal register. No emails or external quotes are sent.", filterBar([ "Draft", "Sent", "Under review", "Accepted", "Rejected" ], "Search proposals…") + '<div id="records">' + proposalTable(matching(db.proposals, "stage")) + "</div>", btn("Export CSV", "export:proposals", "secondary", "small"));
  }
  function clientTable(rows) {
    return table([ "Client", "Service", "Monthly fee", "Start date", "Next renewal", "Status", "Actions" ], rows.map((c => [ "<b>" + esc(c.name) + "</b><small>" + esc(ownerName(c.owner)) + "</small>", esc(c.service), ru(c.fee), esc(fmt(c.start)), esc(fmt(c.renew)), statusBadge(c.status), rowActions("clients", c.id) ])));
  }
  function clients() {
    return '<div class="summary">' + sub("Active clients", num(activeClients().length), "Current active service relationships") + sub("Onboarding", num(db.clients.filter((c => c.status === "Onboarding")).length), "Setup pending") + sub("MRR", ru(mrr()), "Active monthly contracted fees") + "</div>" + card("Client register", "Manage services and renewal dates", filterBar([ "Onboarding", "Active", "Paused", "Churned" ], "Search clients…") + '<div id="records">' + clientTable(matching(db.clients, "status")) + "</div>", btn("Export CSV", "export:clients", "secondary", "small"));
  }
  function transactionTable(rows) {
    return table([ "Date", "Type", "Category / party", "Amount", "Payment status", "Actions" ], rows.slice().sort(((a, b) => b.date.localeCompare(a.date))).map((t => [ esc(fmt(t.date)), statusBadge(t.type === "Income" ? "Income" : "Expense"), "<b>" + esc(t.category) + "</b><small>" + esc(t.party) + "</small>", '<span class="number" style="color:' + (t.type === "Income" ? "#087c73" : "#183444") + '">' + (t.type === "Income" ? "+" : "−") + ru(t.amount) + "</span>", statusBadge(t.status), rowActions("transactions", t.id) ])));
  }
  function revenue() {
    return '<div class="kpis">' + kpi("Received income", ru(income()), "Paid income, selected month", "₹") + kpi("Paid expenses", ru(expense()), "Paid expenses, selected month", "−", "amber") + kpi("Operating surplus", ru(income() - expense()), "Cash income less cash expenses", "↗", "blue") + kpi("Pending income", ru(sum(monthRecords().filter((t => t.type === "Income" && t.status === "Pending")), "amount")), "Not counted in revenue", "◷") + "</div>" + card("Revenue trend", monthName(state.month), chart()) + '<div style="height:16px"></div>' + card("Transaction ledger", monthName(state.month) + " · manual ledger · INR", filterBar([ "Income", "Expense" ], "Search transaction, category or party…") + '<div id="records">' + transactionTable(matching(monthRecords(), "type")) + "</div>", btn("Export month CSV", "export:transactions", "secondary", "small"));
  }
  function recurring() {
    let ret = db.clients.filter((c => c.fee > 0)), a = ret.filter((c => c.status === "Active" && c.start <= today())), due = a.filter((c => c.renew && c.renew.slice(0, 7) === state.month));
    return '<div class="summary">' + sub("Active contracted MRR", ru(mrr()), "Recurring monthly fees, not collected cash") + sub("Active retainers", num(a.length), "Active monthly agreements") + sub("Renewals this month", num(due.length), ru(sum(due, "fee")) + " contracted monthly fees") + "</div>" + card("Retainer and renewal register", "Edit client renewal dates and status. No automatic invoicing or charging.", table([ "Client", "Plan", "Monthly fee", "Renewal", "Status", "Actions" ], ret.slice().sort(((a, b) => (a.renew || "9999").localeCompare(b.renew || "9999"))).map((c => [ esc(c.name), esc(c.service), ru(c.fee), esc(fmt(c.renew)), statusBadge(c.status), ghost("Edit client", "edit:clients:" + c.id) ]))), btn("Add client", "add:clients", "primary", "small"));
  }
  function team() {
    return card("Team workload", "Workload by assignment. Adding a member here grants no login access.", table([ "Role / name", "Status", "Open prospects", "Pending tasks", "Completed tasks", "Actions" ], members().map((m => [ "<b>" + esc(m.name) + "</b><small>" + esc(m.role) + "</small>", statusBadge(m.status), num(openPros().filter((p => p.owner === m.id)).length), num(pendingTasks().filter((t => t.owner === m.id)).length), num(db.tasks.filter((t => t.owner === m.id && t.status === "Completed")).length), m.id === "Founder" ? "Owner" : rowActions("team", m.id) ])))) + '<div style="height:16px"></div>' + card("Daily operating rhythm", "Suggested workflow for the agency team", '<ul class="flat-list">' + [ [ "9:00–10:00", "Prospect research" ], [ "10:00–12:00", "Personalized outreach" ], [ "12:00–13:00", "Follow-ups" ], [ "14:00–16:00", "Demos and discovery calls" ], [ "16:00–17:00", "Proposals" ], [ "17:00–18:00", "Client delivery and review" ] ].map((x => "<li><b>" + x[1] + '</b><span class="sub">' + x[0] + "</span></li>")).join("") + "</ul>");
  }
  function analytics() {
    let closed = db.prospects.filter((p => [ "Won", "Lost" ].includes(p.stage))), wins = closed.filter((p => p.stage === "Won")), sources = [ ...new Set(db.prospects.map((p => p.source))) ];
    return '<div class="summary">' + sub("Closed-deal win rate", closed.length ? pct(wins.length, closed.length) + "%" : "N/A", wins.length + " won / " + closed.length + " closed opportunities") + sub("Open value", ru(sum(openPros(), "value")), "Opportunity value, not revenue") + sub("Collections / goal", pct(income(), 100000) + "%", ru(income()) + " of illustrative ₹1,00,000 target") + '</div><div class="layout">' + card("Revenue & expenses", monthName(state.month), chart()) + card("Open sales pipeline", "All-time prospect stage counts", pipeSummary()) + "</div>" + card("Prospect source performance", "Registered prospects by source; no causal attribution", table([ "Source", "Prospects", "Open", "Won", "Pipeline value" ], sources.map((s => {
      let a = db.prospects.filter((p => p.source === s)), o = a.filter((p => ![ "Won", "Lost" ].includes(p.stage)));
      return [ esc(s), num(a.length), num(o.length), num(a.filter((p => p.stage === "Won")).length), ru(sum(o, "value")) ];
    }))));
  }
  const views = {
    overview: overview,
    prospects: prospects,
    pipeline: pipeline,
    tasks: tasks,
    proposals: proposals,
    clients: clients,
    revenue: revenue,
    recurring: recurring,
    team: team,
    analytics: analytics
  };
  const addMap = {
    overview: [ "New prospect", "prospects" ],
    prospects: [ "Add prospect", "prospects" ],
    pipeline: [ "Add prospect", "prospects" ],
    tasks: [ "Add meeting / task", "tasks" ],
    proposals: [ "New proposal", "proposals" ],
    clients: [ "Add client", "clients" ],
    revenue: [ "Add transaction", "transactions" ],
    recurring: [ "Add client", "clients" ],
    team: [ "Add team role", "team" ]
  };
  function render() {
    document.querySelector("#nav").innerHTML = navs.map((([id, label, icon], i) => (i === 5 ? '<div class="side-label">Business management</div>' : "") + '<button class="' + (id === state.view ? "active" : "") + '" data-action="nav:' + id + '" ' + (id === state.view ? 'aria-current="page"' : "") + '><span class="ni" aria-hidden="true">' + icon + "</span>" + esc(label) + "</button>")).join("");
    document.querySelector("#crumb").textContent = navs.find((n => n[0] === state.view))[1];
    let [h, s] = headings[state.view], add = addMap[state.view];
    document.querySelector("#content").innerHTML = '<div class="head"><div><div class="eyebrow">' + (state.view === "overview" ? "Agency performance" : monthName(state.month)) + "</div><h1>" + esc(h) + '</h1><p class="sub">' + esc(s) + '</p></div><div class="actions">' + (state.view === "overview" ? btn("Schedule follow-up", "add:tasks") : "") + (add ? btn("+ " + add[0], "add:" + add[1], "primary") : "") + '</div></div><div class="notice"><span class="tag">Owner only</span><span>CRM enquiries are read-only here. Record each payment once in the ledger. CRM amounts never auto-post. The month filter applies to cash activity and renewals.</span></div>' + views[state.view]() + '<footer class="footer"><span>Digital Avalokan AI · Agency revenue dashboard</span><span>Reporting month: ' + esc(monthName(state.month)) + " · IST dates</span></footer>";
  }
  function refreshRecords() {
    let spot = document.querySelector("#records");
    if (!spot) return;
    const map = {
      prospects: () => prospectTable(matching(db.prospects, "stage")),
      tasks: () => taskTable(matching(db.tasks, "status")),
      proposals: () => proposalTable(matching(db.proposals, "stage")),
      clients: () => clientTable(matching(db.clients, "status")),
      revenue: () => transactionTable(matching(monthRecords(), "type"))
    };
    if (map[state.view]) spot.innerHTML = map[state.view]();
  }
  const field = (key, label, type = "text", opts = null, required = true) => ({
    key: key,
    label: label,
    type: type,
    opts: opts,
    required: required
  });
  const definitions = {
    prospects: [ field("business", "Business name"), field("contact", "Contact / reference", "text", null, false), field("location", "Location"), field("source", "Source", "select", [ "Existing network", "Referral", "LinkedIn", "Research", "Webinar", "Organic content", "Other" ]), field("service", "Service", "select", services), field("stage", "Sales stage", "select", stages), field("value", "Estimated deal value (₹)", "number"), field("owner", "Assigned to", "select", memberIds), field("next", "Next follow-up", "date", null, false), field("created", "Created on", "date"), field("notes", "Notes", "textarea", null, false) ],
    tasks: [ field("title", "Task / meeting title"), field("business", "Business"), field("date", "Date", "date"), field("time", "Time (IST)", "time"), field("kind", "Type", "select", [ "Follow-up", "Meeting", "Demo", "Delivery review", "Other" ]), field("owner", "Assigned to", "select", memberIds), field("status", "Status", "select", [ "Pending", "Completed", "Cancelled" ]), field("notes", "Notes", "textarea", null, false) ],
    proposals: [ field("business", "Business"), field("service", "Service", "select", services), field("amount", "Proposal value (₹)", "number"), field("date", "Proposal date", "date"), field("valid", "Valid until", "date"), field("stage", "Status", "select", [ "Draft", "Sent", "Under review", "Accepted", "Rejected" ]), field("owner", "Owner", "select", memberIds), field("notes", "Scope / notes", "textarea", null, false) ],
    clients: [ field("name", "Client name"), field("service", "Service", "select", services), field("owner", "Account manager", "select", memberIds), field("status", "Status", "select", [ "Onboarding", "Active", "Paused", "Churned" ]), field("fee", "Monthly fee (₹)", "number"), field("setup", "Setup fee (₹)", "number"), field("start", "Start date", "date"), field("renew", "Next renewal", "date", null, false), field("notes", "Notes", "textarea", null, false) ],
    transactions: [ field("date", "Date", "date"), field("type", "Type", "select", [ "Income", "Expense" ]), field("category", "Category", "select", [ "Monthly retainer", "Setup fee", "Delivery", "Software", "Operations", "Marketing", "Other" ]), field("party", "Party / reference"), field("amount", "Amount (₹)", "number"), field("status", "Payment status", "select", [ "Pending", "Paid", "Cancelled" ]), field("notes", "Notes", "textarea", null, false) ],
    team: [ field("name", "Team member / role name"), field("role", "Role"), field("status", "Status", "select", [ "Active", "Planned", "Inactive" ]), field("notes", "Responsibilities", "textarea", null, false) ]
  };
  const defaults = () => ({
    prospects: {
      stage: "Identified",
      value: 14999,
      owner: "Founder",
      created: today()
    },
    tasks: {
      date: today(),
      time: "11:00",
      owner: "Founder",
      status: "Pending"
    },
    proposals: {
      date: today(),
      valid: stamp(Date.now() + 14 * 86400000).slice(0, 10),
      stage: "Draft",
      amount: 14999,
      owner: "Founder"
    },
    clients: {
      start: today(),
      fee: 14999,
      setup: 0,
      status: "Onboarding"
    },
    transactions: {
      date: today(),
      type: "Income",
      category: "Monthly retainer",
      amount: 0,
      status: "Pending"
    },
    team: {
      status: "Planned"
    }
  });
  const names = {
    prospects: "prospect",
    tasks: "meeting / task",
    proposals: "proposal",
    clients: "client",
    transactions: "transaction",
    team: "team role"
  };
  let lastFocus = null;
  function openModal(kind, id) {
    let rec = id ? db[kind].find((x => x.id === id)) : {
      ...defaults()[kind]
    };
    if (!rec || id?.startsWith("crm-") || busy) return;
    if (!id && kind === "transactions" && state.month !== today().slice(0, 7)) rec.date = state.month + "-01";
    state.modal = {
      kind: kind,
      id: id,
      uid: id || crypto.randomUUID()
    };
    lastFocus = document.activeElement;
    document.querySelector("#modalTitle").textContent = (id ? "Edit " : "Add ") + names[kind];
    document.querySelector("#fields").innerHTML = definitions[kind].map((f => {
      let val = rec[f.key] ?? "", req = f.required ? "required" : "", control = "";
      if (f.type === "select") {
        let opts = typeof f.opts === "function" ? f.opts() : f.opts;
        if (val && !opts.includes(val)) opts = [ val, ...opts ];
        control = '<select name="' + f.key + '" id="f_' + f.key + '" ' + req + ">" + (f.key === "owner" ? opts.map((o => '<option value="' + esc(o) + '" ' + (o === val ? "selected" : "") + ">" + esc(ownerName(o)) + "</option>")).join("") : stageOpts(opts, val)) + "</select>";
      } else if (f.type === "textarea") control = '<textarea id="f_' + f.key + '" name="' + f.key + '" ' + req + ">" + esc(val) + "</textarea>"; else control = '<input id="f_' + f.key + '" name="' + f.key + '" type="' + f.type + '" value="' + esc(val) + '" ' + req + " " + (f.type === "number" ? 'min="0" step="0.01" max="100000000"' : 'maxlength="180"') + ">";
      return '<div class="field ' + (f.type === "textarea" ? "full" : "") + '"><label for="f_' + f.key + '">' + esc(f.label) + (f.required ? " *" : "") + "</label>" + control + "</div>";
    })).join("");
    let b = document.querySelector("#backdrop");
    b.classList.add("open");
    b.setAttribute("aria-hidden", "false");
    document.querySelector("#fields input,#fields select").focus();
  }
  function closeModal() {
    state.modal = null;
    let b = document.querySelector("#backdrop");
    b.classList.remove("open");
    b.setAttribute("aria-hidden", "true");
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  }
  let timer;
  function showToast(msg) {
    let el = document.querySelector("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(timer);
    timer = setTimeout((() => el.classList.remove("show")), 3100);
  }
  function navigate(view) {
    if (!views[view]) return;
    state.view = view;
    state.search = "";
    state.filter = "All";
    document.querySelector("#sidebar").classList.remove("open");
    document.querySelector("#mobileOverlay").classList.remove("open");
    window.scrollTo({
      top: 0,
      behavior: "instant"
    });
    render();
  }
  function csvExport(kind) {
    let rows = kind === "transactions" ? monthRecords() : db[kind];
    if (!rows?.length) {
      showToast("No records to export.");
      return;
    }
    let keys = definitions[kind].map((f => f.key)), safe = v => {
      v = String(v ?? "");
      if (/^[\s]*[=+@-]/.test(v)) v = "'" + v;
      return '"' + v.replace(/"/g, '""') + '"';
    }, str = "\ufeff" + keys.map(safe).join(",") + "\n" + rows.map((r => keys.map((k => safe(k === "owner" ? ownerName(r[k]) : r[k]))).join(","))).join("\n");
    let url = URL.createObjectURL(new Blob([ str ], {
      type: "text/csv;charset=utf-8;"
    })), a = document.createElement("a");
    a.href = url;
    a.download = "DA-Agency-" + kind + (kind === "transactions" ? "-" + state.month : "") + ".csv";
    a.click();
    setTimeout((() => URL.revokeObjectURL(url)), 1000);
    showToast("CSV download requested.");
  }
  document.addEventListener("click", (e => {
    let el = e.target.closest("[data-action]");
    if (!el) return;
    let [act, kind, id] = el.dataset.action.split(":");
    if (act === "nav") navigate(kind);
    if (act === "add") openModal(kind);
    if (act === "edit") openModal(kind, id);
    if (act === "delete") {
      const row = db[kind].find((x => x.id === id));
      if (!row || id.startsWith("crm-")) return;
      if (kind === "team" && [ ...db.prospects, ...db.tasks, ...db.proposals, ...db.clients ].some((x => x.owner === id))) {
        showToast("Reassign this member’s records before archiving.");
        return;
      }
      if (confirm("Archive this record and exclude it from reports?")) commit(kind, id, null);
    }
    if (act === "complete" || act === "reopen") {
      const t = db.tasks.find((t => t.id === kind));
      if (t) commit("tasks", t.id, {
        ...t,
        status: act === "complete" ? "Completed" : "Pending"
      });
    }
    if (act === "export") csvExport(kind);
  }));
  document.addEventListener("input", (e => {
    if (e.target.id === "search") {
      state.search = e.target.value;
      refreshRecords();
    }
  }));
  document.addEventListener("change", (e => {
    if (e.target.id === "filter") {
      state.filter = e.target.value;
      refreshRecords();
    }
    if (e.target.id === "month" && e.target.value && e.target.validity.valid) {
      state.month = e.target.value;
      render();
    }
    if (e.target.matches("[data-stage]")) {
      let p = db.prospects.find((p => p.id === e.target.dataset.stage));
      if (p) {
        const stage = e.target.value;
        e.target.value = p.stage;
        commit("prospects", p.id, {
          ...p,
          stage: stage
        });
      }
    }
  }));
  document.querySelector("#recordForm").addEventListener("submit", (e => {
    e.preventDefault();
    if (!state.modal) return;
    let {kind: kind, id: id, uid: uid} = state.modal, form = new FormData(e.target), record = {};
    for (const f of definitions[kind]) {
      let val = String(form.get(f.key) || "").trim();
      if (f.required && val === "") {
        showToast("Fill in all required fields.");
        return;
      }
      record[f.key] = f.type === "number" ? Number(val) : val;
    }
    if (kind === "proposals" && record.valid < record.date) {
      showToast("Validity date must be on or after proposal date.");
      return;
    }
    if (kind === "clients" && record.renew && record.renew < record.start) {
      showToast("Renewal must be on or after start date.");
      return;
    }
    if (kind === "team" && members().some((m => m.id !== id && m.name.toLowerCase() === record.name.toLowerCase()))) {
      showToast("This team member already exists.");
      return;
    }
    if (kind === "transactions" && (record.amount <= 0 || record.status === "Paid" && record.date > today())) {
      showToast("Enter a positive amount. Paid dates cannot be in the future.");
      return;
    }
    commit(kind, uid, record);
  }));
  document.querySelector("#closeModal").onclick = closeModal;
  document.querySelector("#cancel").onclick = closeModal;
  document.querySelector("#backdrop").addEventListener("click", (e => {
    if (e.target.id === "backdrop") closeModal();
  }));
  document.addEventListener("keydown", (e => {
    if (busy) return;
    if (e.key === "Escape") {
      if (state.modal) closeModal(); else {
        document.querySelector("#sidebar").classList.remove("open");
        document.querySelector("#mobileOverlay").classList.remove("open");
      }
    }
    if (e.key === "Tab" && state.modal) {
      let all = [ ...document.querySelectorAll(".modal button,.modal input,.modal select,.modal textarea") ].filter((x => !x.disabled)), first = all[0], last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }));
  document.querySelector("#menu").onclick = () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#mobileOverlay").classList.toggle("open");
  };
  document.querySelector("#mobileOverlay").onclick = () => {
    document.querySelector("#sidebar").classList.remove("open");
    document.querySelector("#mobileOverlay").classList.remove("open");
  };
  startRevenue();
})();
