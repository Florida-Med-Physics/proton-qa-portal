"use strict";

// ---------------------------------------------------------------------------
// Small helpers. Everything is built with DOM nodes (never innerHTML) so user
// text cannot inject markup.
// ---------------------------------------------------------------------------

// Number fields must never step when a wheel/trackpad gesture scrolls the page.
document.addEventListener('wheel', () => {
  const input = document.activeElement;
  if (input instanceof HTMLInputElement && input.type === 'number') input.blur();
}, { capture: true, passive: true });

const state = { user: null, cache: {}, actingRole:(()=>{try{return sessionStorage.getItem('qa_admin_acting_role')||null;}catch{return null;}})() };
const app = document.getElementById("app");
// Nothing on the page may ever read "null" or "undefined": the main container drops empty children instead of
// turning them into text (native append/replaceChildren would), and flattens arrays of elements.
const present = (kids) => kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false);
for (const method of ["append", "prepend", "replaceChildren"]) {
  const native = app[method].bind(app);
  app[method] = (...kids) => native(...present(kids));
}
const ROLE_LABEL = { admin: "Admin", physicist: "Physicist", therapist: "Therapist", mpa: "MPA" };
const STATE_LABEL = { overdue: "Overdue", due: "Due", done: "Done today", upcoming: "Upcoming" };
const FREQ_LABEL = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", semiannual: "Semiannual", annual: "Annual", custom: "Custom interval",
  asneeded: "As needed (e.g. SRS days)" };
// Daily QA is due at 6 AM; other lists are due at the end of the scheduled day.
const DAILY_DUE_TIME = "06:00";
function dueIn(iso, frequency, now = Date.now()) {
  if (!iso) return "As needed";
  const end = new Date(iso + (frequency === "daily" ? `T${DAILY_DUE_TIME}:00` : "T23:59:59"));
  if (!Number.isFinite(end.getTime())) return "Not scheduled";
  const hours = (end - now) / 3600000;
  if (hours <= 0) return "Due now";
  const count = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (hours < 24) return `Due in ${count(Math.ceil(hours), "hour")}`;
  return `Due in ${count(Math.ceil(hours / 24), "day")}`;
}
// `dateOf`: how a date reads; the Perform QA list passes compactDate, so a row stays one line.
function scheduleStatus(a, dateOf = shortDate) {
  if (!a.active) return "Paused";
  if (a.state === "overdue") return `Overdue since ${dateOf(a.next_due)}`;
  if (a.state === "due") return dueIn(a.next_due, a.frequency);
  if (a.state === "done") return "Done today";
  if (a.state === "ready") return a.last_done ? `As needed · last run ${dateOf(a.last_done)}` : "As needed";
  return dueIn(a.next_due, a.frequency);
}
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STATUS_RANK = { pass: 0, recorded: 0, warn: 1, fail: 2 };

function el(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else if (key === "value") node.value = value;
    else if (key === "checked") node.checked = !!value;
    // The server's Content Security Policy forbids inline style attributes; setting styles through the
    // CSSOM is allowed, so a "style" prop is applied that way.
    else if (key === "style") node.style.cssText = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function svg(tag, attrs, ...kids) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, value);
  for (const kid of kids.flat(Infinity)) if (kid) node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return node;
}

const STATUS_LABEL = { pass: "PASS", warn: "WARNING", fail: "ACTION", recorded: "Recorded" };
function chip(status, label) {
  return el("span", { class: `chip ${status || ""}` }, label || STATUS_LABEL[status] || capitalize(status || "-"));
}

const REVIEW_LABEL = { pending: "Awaiting Physics Review", approved: "Approved", rejected: "Rejected", imported: "Historical import" };

function reviewStatusText(run) {
  if(run.review_status==='pending') return run.therapist_approval_required&&(!run.therapist_approved_by||run.review_ready===false)?'Awaiting Therapy Review':'Awaiting Physics Review';
  return REVIEW_LABEL[run.review_status]||capitalize(run.review_status);
}
function reviewChip(runOrStatus, short = false) {
  const run=typeof runOrStatus==='object'?runOrStatus:{review_status:runOrStatus};
  const text=reviewStatusText(run);
  // In a table under a "Review" heading: "Awaiting therapy" (the whole on hover), so the row stays one line.
  const node=chip(run.review_status==='imported'?'':run.review_status,short?text.replace(/^Awaiting (\w+) Review$/,(m,who)=>`Awaiting ${who.toLowerCase()}`):text);
  if(short&&node.textContent!==text)node.title=text;
  return node;
}
// A table's date: "Nov 27" (with its year when not this year), the whole date on hover.
const tableDate = (iso) => el("span", { title: shortDate(iso) }, compactDate(iso));

function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(",")[1] || "" });
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function testLabel(t) {
  return !t.category || t.name.startsWith(t.category) ? t.name : `${t.category} – ${t.name}`;
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

function decimalsOf(values, cap = 3) {
  let d = 0;
  for (const v of values) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) continue;
    const text = String(Math.round(Number(v) * 10000) / 10000);
    const i = text.indexOf(".");
    if (i >= 0) d = Math.max(d, Math.min(cap, text.length - i - 1));
  }
  return d;
}

function fmt(value, digits) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return digits === undefined ? String(Math.round(n * 10000) / 10000) : n.toFixed(digits);
}

// A Pass / Fail or Yes / No answer in History reads as its word, not as the stored 1 or 0 (Yes = pass = 1).
function answerWord(type, unit, value, status) {
  if (type === "status") return { pass: "Pass", warn: "Warning", fail: "Fail" }[status] || "—";
  return unit === "Yes/No" ? (value ? "Yes" : "No") : (value ? "Pass" : "Fail");
}

// Machine Trends shows numbers to two decimal places (77.68, 0.14); `signed` puts + or − on Δ values. Display only:
// stored values, the CSV export, the QA forms and Review keep their own precision. A missing value (or anything that is not
// a number or numeric text) shows "—".
function fmt2(value, signed = false) {
  if (typeof value === "string" ? !value.trim() : typeof value !== "number") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const text = Math.abs(n).toFixed(2);
  return (text === "0.00" ? "" : n < 0 ? "−" : signed ? "+" : "") + text;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function personName(name, username) {
  return name || username || "";
}

function activeRole() { return state.user?.role === "admin" && state.actingRole ? state.actingRole : state.user?.role; }

function can(permission) {
  const role = activeRole();
  const rules = { perform: ["admin", "physicist", "therapist", "mpa"], therapist_approve: ["therapist"], review: ["admin", "physicist"], configure: ["admin", "physicist"], manage_users: ["admin"] };
  return !!role && rules[permission].includes(role);
}

let toastTimer;
function toast(message, bad) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.className = `toast show${bad ? " bad" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.className = "toast"), bad ? 6000 : 2500);
}

// route() numbers each page it draws. A read (GET) that answers after the person has left that page (or it was drawn
// again) never settles, so the old page stops drawing instead of adding its late sections to the page now on screen.
// Writes (POST, PUT, ...) always finish, with their own toast or note. A read that is one step of a save calls
// request() instead, so the save does not stop half-way when a page is drawn meanwhile.
let routeGen = 0;
let topOnDraw = null;   // the route() whose page opens at its top, as page() draws it (the hashchange listener sets it)
function api(method, path, body) {
  const gen = routeGen, reply = request(method, path, body);
  if (method !== "GET") return reply;
  const left = () => gen !== routeGen;
  return reply.then((data) => (left() ? new Promise(() => {}) : data), (err) => (left() ? new Promise(() => {}) : Promise.reject(err)));
}

async function request(method, path, body) {
  // The browser-only build (GitHub Pages) answers every request from local storage instead of a server.
  if (window.localApi) return window.localApi(method,path,body,{actingRole:state.user?.role==='admin'?state.actingRole:null});
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Portal": "1", ...(state.user?.role==='admin'&&state.actingRole?{'X-Act-As-Role':state.actingRole}:{}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/api/login") {
    state.user = null;
    routeGen++;   // the page that was loading stops, as if left, instead of drawing under the sign-in form
    renderLogin();
    throw new Error(data.error || "Please sign in.");
  }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

// GET /api/assignments answers for every machine at once what GET /api/machines/:id/assignments answers for one, so a page
// showing several machines asks once, not once per machine. machineSchedules picks one machine's rows, in their own order.
function machineSchedules(schedules, machineId) { return schedules.filter((a) => Number(a.machine_id) === Number(machineId)); }

// Several GETs a page needs at once, in one request (GET /api/batch, at most 20 paths each): one round trip, and on a
// site that runs the backend once per request, one server call instead of several side by side. The answers come back
// in order; the first that failed is thrown, with the error it would have had on its own.
async function apiBatch(paths) {
  const parts = [];
  for (let i = 0; i < paths.length; i += 20) parts.push(api("GET", `/api/batch?paths=${encodeURIComponent(JSON.stringify(paths.slice(i, i + 20)))}`));
  return (await Promise.all(parts)).flat().map((r) => { if (!r.ok) throw new Error(r.error); return r.value; });
}

// A site that hosts these pages may set window.QA_HOST = { browserFolders: false } before this script loads. Then no
// page opens a folder (no folder picker, folder listing, folder reading, Import Folder or export folder): a list's import
// folder is typed text, read by a scheduled import elsewhere. Left out, everything works as before.
function browserFolders() { return window.QA_HOST?.browserFolders !== false; }

function formData(form) {
  const data = {};
  for (const node of form.elements) {
    if (!node.name) continue;
    if (node.type === "checkbox") data[node.name] = node.checked;
    else data[node.name] = node.value;
  }
  return data;
}

function field(label, input, cls) {
  return el("div", { class: `field ${cls || ""}` }, el("label", {}, label), input);
}

function select(name, options, value, props) {
  return el("select", { name, ...(props || {}) },
    options.map(([v, label]) => el("option", { value: v, selected: String(v) === String(value ?? "") }, label)));
}

function modal(title, body, onSave, saveLabel) {
  const error = el("p", { class: "error" });
  const form = el("form", { method: "dialog" }, el("h2", {}, title), body, error,
    el("div", { class: "buttons" },
      el("button", { type: "button", onclick: () => dialog.close() }, "Cancel"),
      el("button", { type: "submit", class: "primary" }, saveLabel || "Save")));
  const dialog = el("dialog", {}, form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    try {
      await onSave(formData(form), form);
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
    }
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const qaTableObservers = new Set();
function page(title, subtitle, actions) {
  for(const observer of qaTableObservers)observer.disconnect();qaTableObservers.clear();
  app.style.removeProperty('--review-actions-height');
  app.dataset.page = location.hash.split("?")[0].replace(/^#\//, "") || "home";
  app.replaceChildren(el("div", { class: "page-head" },
    el("div", {}, el("h1", {}, title), subtitle ? el("div", { class: "muted" }, subtitle) : null),
    el("div", { class: "row" }, actions || [])));
  if (topOnDraw === routeGen) { topOnDraw = null; scrollTo(0, 0); }   // with the new page, not before it has loaded
}

function table(headers, rows, emptyText) {
  if (!rows.length) return el("div", { class: "card empty" }, emptyText || "Nothing here yet.");
  return el("div", { class: "table-wrap" }, sortable(el("table", {},
    el("thead", {}, el("tr", {}, headers.map((h) => el("th", { class: h.startsWith("#") ? "num" : "" }, h.replace(/^#/, ""))))),
    el("tbody", {}, rows))));
}

// Click a column header to sort its table by that column (numbers as numbers, text as text); click again to reverse.
// Rows under a group header (e.g. a machine) stay in their group; rows with hidden children (quick trends) move together.
function sortable(tableEl) {
  const heads = [...tableEl.querySelectorAll("thead > tr:first-child > th")];
  heads.forEach((th, index) => {
    if (!th.textContent.trim()) return;
    th.classList.add("sortable");
    th.append(el("span", { class: "sort-arrow", "aria-hidden": "true" }, "⇅"));
    th.addEventListener("click", () => {
      const dir = th.dataset.sort === "asc" ? "desc" : "asc";
      heads.forEach((h) => { delete h.dataset.sort; const a = h.querySelector(".sort-arrow"); if (a) a.textContent = "⇅"; });
      th.dataset.sort = dir;
      th.querySelector(".sort-arrow").textContent = dir === "asc" ? "↑" : "↓";
      const body = tableEl.tBodies[0];
      const groups = [];
      for (const row of [...body.rows]) {
        if (row.classList.contains("machine-row") || row.querySelector("td[colspan]") && row.cells.length === 1) groups.push({ head: row, rows: [] });
        else if (row.classList.contains("quick-trend") && groups.length && groups[groups.length - 1].rows.length) groups[groups.length - 1].rows[groups[groups.length - 1].rows.length - 1].push(row);
        else { if (!groups.length) groups.push({ head: null, rows: [] }); groups[groups.length - 1].rows.push([row]); }
      }
      const key = (row) => { const cell = row.cells[index]; return cell ? (cell.dataset.sortValue ?? cell.textContent).trim() : ""; };
      const cmp = (a, b) => {
        const ka = key(a[0]), kb = key(b[0]);
        const na = parseFloat(ka.replace(/[^\d.+-]/g, "")), nb = parseFloat(kb.replace(/[^\d.+-]/g, ""));
        const bothNum = ka !== "" && kb !== "" && !isNaN(na) && !isNaN(nb) && /^[-+±]?\d/.test(ka) && /^[-+±]?\d/.test(kb);
        const r = bothNum ? na - nb : ka.localeCompare(kb, undefined, { numeric: true, sensitivity: "base" });
        return dir === "asc" ? r : -r;
      };
      body.replaceChildren(...groups.flatMap((g) => [g.head, ...g.rows.sort(cmp).flat()]).filter(Boolean));
    });
  });
  return tableEl;
}

// A box that narrows a table to the rows containing what is typed; a group header stays while any of its rows show.
function filterBox(wrap, placeholder) {
  const input = el("input", { type: "search", class: "filter-box", placeholder: placeholder || "Filter…", "aria-label": placeholder || "Filter" });
  input.addEventListener("input", () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const body = wrap.querySelector("tbody");
    if (!body) return;
    let group = null;
    for (const row of body.rows) {
      if (row.classList.contains("machine-row")) { group = row; row.hidden = true; continue; }
      if (row.classList.contains("quick-trend")) continue;
      const text = row.textContent.toLowerCase();
      row.hidden = !words.every((w) => text.includes(w));
      if (!row.hidden && group) group.hidden = false;
    }
  });
  return el("div", { class: "filter-row" }, input);
}

// A test's judging rule from its description: the Winston-Lutz rule, or a one-sided limit (Brook, 2026-11-30: "Add ≥ / ≤
// limits"): "[rule: at-least]", the Action value a threshold to reach (a resolution of at least 2.5 lp/mm), or "[rule:
// at-most]", one not to pass. Judged PASS or ACTION from the number alone: no baseline, no Δ (portal/qa.py, local-backend).
const ONE_SIDED = { "at-least": "≥", "at-most": "≤" };
function criterionOf(description) {
  const d = description || "";
  if (d.includes("[rule: wl-max-delta]")) return "wl-max-delta";
  return Object.keys(ONE_SIDED).find((rule) => d.includes(`[rule: ${rule}]`)) || null;
}
// An item whose limits do not say its rule takes it from its description (a server from before the rule says none).
function withCriterion(item) {
  const rule = item && item.limits && !item.limits.criterion ? criterionOf(item.description) : null;
  if (rule) item.limits = { ...item.limits, criterion: rule };
  return item;
}
// What a Warning ± or Action ± cell says: "±0.5", "±2 %", "≥ 2.5" (a one-sided limit), "≥ 1 mm" (the Winston-Lutz rule).
function limitCellText(type, limits, key) {
  const l = limits || {};
  if (type !== "numeric") return null;
  if (l.criterion === "wl-max-delta") return key === "fail" ? "≥ 1 mm" : null;
  if (ONE_SIDED[l.criterion]) return key === "fail" && l.fail != null ? `${ONE_SIDED[l.criterion]} ${fmt(l.fail)}` : null;
  return l[key] != null ? `±${fmt(l[key])}${l.tol_mode === "percent" ? " %" : ""}` : null;
}

function limitsText(limits, unit) {
  if (limits?.criterion === "wl-max-delta") return "Pass: Maximum delta < 1 mm";
  if (ONE_SIDED[limits?.criterion]) return limits.fail != null ? `Action ${ONE_SIDED[limits.criterion]} ${fmt(limits.fail)}${unit ? ` ${unit}` : ""}` : "No limits";
  if (!limits || limits.expected === null || limits.expected === undefined) {
    return limits && (limits.warn !== null || limits.fail !== null) ? "Limits need an expected value" : "No limits";
  }
  const suffix = limits.tol_mode === "percent" ? "%" : unit ? ` ${unit}` : "";
  const parts = [`${fmt(limits.expected)}${unit ? " " + unit : ""}`];
  if (limits.warn !== null && limits.warn !== undefined) parts.push(`Warning ±${fmt(limits.warn)}${suffix}`);
  if (limits.fail !== null && limits.fail !== undefined) parts.push(`Action ±${fmt(limits.fail)}${suffix}`);
  return parts.join(" · ");
}

// The quiet line under a measured test's name, the same on the QA form and a saved run: "Warning ±0.5 mm · Action ±1 mm"
// (limits read Warning / Action; the verdict chips stay PASS / WARNING / ACTION). Winston-Lutz: "Pass < 1 mm · Action ≥ 1 mm".
// Nothing when the test has no Warning or Action (its baseline is in the Baseline column).
function qaLimitsLine(limits, unit) {
  const l = limits || {};
  if (l.criterion === "wl-max-delta") return el("div", {class:"small"}, "Pass < 1 mm · Action ≥ 1 mm");
  if (ONE_SIDED[l.criterion]) return l.fail != null ? el("span", { class: "qa-limits" }, `Action ${ONE_SIDED[l.criterion]} ${fmt(l.fail)} ${unit || ""}`.trim()) : null;
  const suf = l.tol_mode === "percent" ? "%" : unit || "";
  const parts = [];
  if (l.warn !== null && l.warn !== undefined) parts.push(`Warning ±${fmt(l.warn)} ${suf}`.trim());
  if (l.fail !== null && l.fail !== undefined) parts.push(`Action ±${fmt(l.fail)} ${suf}`.trim());
  return parts.length ? el("span", { class: "qa-limits" }, parts.join(" · ")) : null;
}

const TYPE_LABELS = { numeric: "Numeric", boolean: "Pass / fail", status: "Pass / warning / fail", text: "Text", choice: "Multiple choice", derived: "Derived", direction: "Direction: section", direction_next: "Direction: test below" };

// "(Δ +0.30 mm)" in plain text after the Result chip (the chip carries the colour): the difference from the reference,
// sign always shown, unit after the number. Nothing when there is no reference or no value.
// One number only (Brook, 2026-11-04): a percent limit shows the percent, "(Δ +1.20 %)", the number it is judged on.
function deviationText(value, limits, unit) {
  if (!Number.isFinite(value) || !limits || limits.expected === null || limits.expected === undefined || ONE_SIDED[limits.criterion]) return null;
  const d = value - limits.expected;
  // (The unit is a part of its own: a narrow X / Y / Z slot leaves it to the block's name, app.css. A percent stays.)
  const text = limits.tol_mode === "percent" && limits.expected
    ? [`(Δ ${signed((100 * d) / limits.expected, 2)} %)`]
    : [`(Δ ${signed(d)}`, unit ? el("span", { class: "dev-unit" }, ` ${unit}`) : null, ")"];
  return el("span", { class: "result-dev", title: `Difference from the reference ${fmt(limits.expected)} ${unit || ""}`.trim() }, [el("span", {}, text)]);
}

// Mirrors portal/qa.py evaluate(); the server re-checks on submit.
function evaluate(type, value, limits) {
  if (limits.criterion === "wl-max-delta") return Number(value) >= 0 && Number(value) < 1 ? "pass" : "fail";
  if (type === "boolean") return value === "pass" ? "pass" : "fail";
  if (type === "status") return ["pass", "warn", "fail"].includes(value) ? value : "fail";
  if (type === "text") return "recorded";
  if (ONE_SIDED[limits.criterion]) {
    if (limits.fail === null || limits.fail === undefined) return "recorded";
    return (limits.criterion === "at-least" ? Number(value) < limits.fail - 1e-9 : Number(value) > limits.fail + 1e-9) ? "fail" : "pass";
  }
  if (limits.expected === null || limits.expected === undefined) return "recorded";
  let dev = value - limits.expected;
  if (limits.tol_mode === "percent") {
    if (limits.expected === 0) return "recorded";
    dev = (100 * dev) / limits.expected;
  }
  const size = Math.abs(dev);
  const eps = 1e-9;
  if (limits.fail !== null && limits.fail !== undefined && size > limits.fail + eps) return "fail";
  if (limits.warn !== null && limits.warn !== undefined && size > limits.warn + eps) return "warn";
  if ((limits.fail === null || limits.fail === undefined) && (limits.warn === null || limits.warn === undefined)) return "recorded";
  return "pass";
}

// ---------------------------------------------------------------------------
// Shell, login, routing
// ---------------------------------------------------------------------------

// Three places to go, as in myQA: Perform QA (the worklist, review and past results), QA Setup, QA Trends.
const NAV = [
  ["#/", "Dashboard", null, ["#/", "#"], "Dashboard"],
  ["#/perform-qa", "Perform QA", null, ["#/perform-qa", "#/perform"]],
  ["#/review", "Review QA", null, ["#/review", "#/runs"]],
  ["#/setup", "Setup QA", "configure", ["#/setup", "#/queues", "#/tests", "#/audit", "#/machines", "#/assignments", "#/equipment"]],
  ["#/trends", "Machine Trends", null, ["#/trends"]],
  ["#/admin", "Data Administration", "configure", ["#/admin", "#/users"]],
];

function personIcon() {
  return svg("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true", class: "person-icon" },
    svg("circle", { cx: 12, cy: 8, r: 4, fill: "currentColor" }),
    svg("path", { d: "M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5", fill: "currentColor" }));
}

function trendIcon(size = 18) {
  const pts = [[14, 86], [32, 68], [50, 68], [68, 32], [86, 14]];                 // the rising spots, left to right
  const on = new Set(pts.map(([x, y]) => `${x},${y}`));
  const grid = [];
  for (const y of [14, 32, 50, 68, 86]) for (const x of [14, 32, 50, 68, 86]) if (!on.has(`${x},${y}`)) grid.push(svg("circle", { cx: x, cy: y, r: 7 }));
  return svg("svg", { viewBox: "0 0 100 100", width: size, height: size, "aria-hidden": "true", class: "trend-icon" },
    svg("g", { fill: "currentColor", opacity: 0.5 }, ...grid),
    svg("g", { fill: "#f37021" }, ...pts.map(([x, y]) => svg("circle", { cx: x, cy: y, r: 8 }))));
}

function homeIcon() {
  return svg("svg", { viewBox: "0 0 24 24", width: 20, height: 20, "aria-hidden": "true", class: "home-icon" },
    svg("path", { d: "M3 11.5 12 4l9 7.5", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }),
    svg("path", { d: "M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linejoin": "round" }));
}

// Dashboard: one look at every machine — today's QA, last result, and what is waiting for review.
const FREQ_ORDER = { daily: 0, weekly: 1, monthly: 2, quarterly: 3, semiannual: 4, annual: 5, custom: 6, asneeded: 7 };
// A machine's lists in the order the Dashboard and Perform QA show them: daily first, then monthly, …, then by name.
const scheduleOrder = (a, b) => (FREQ_ORDER[a.frequency] ?? 9) - (FREQ_ORDER[b.frequency] ?? 9) || a.queue_name.localeCompare(b.queue_name);

function frequentQaAssignments(data,runs,userId) {
  const schedules=data.machines.flatMap(m=>m.queues.filter(q=>q.active!==0).map(q=>({...q,machine_name:m.name})));
  return schedules.map(q=>{const history=runs.filter(r=>r.performed_by===userId&&r.assignment_id===q.id&&!r.trashed_at);return {...q,use_count:history.length,last_used:history.map(r=>r.qa_date).sort().at(-1)||''};})
    .filter(q=>q.use_count).sort((a,b)=>b.use_count-a.use_count||b.last_used.localeCompare(a.last_used)||a.queue_name.localeCompare(b.queue_name)).slice(0,4);
}

function applyDashboardRoleView(data) {
  if(activeRole()==='therapist')for(const machine of data.machines)machine.queues=machine.queues.filter(q=>q.frequency!=='monthly');
  return data;
}

async function renderHome() {
  // The dashboard and the recent runs in one request: one round trip, not two in a row.
  const [dashboard, runs] = await apiBatch(['/api/dashboard', '/api/runs?limit=400']);
  const data = applyDashboardRoleView(dashboard);
  page('Dashboard', new Date(data.today + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }));
  const due = data.machines.flatMap((m)=>m.queues).filter((q)=>['due','overdue'].includes(q.state)).length;
  const pendingTherapy=runs.filter(r=>r.review_status==='pending'&&r.therapist_approval_required&&(!r.therapist_approved_by||r.review_ready===false)).length;
  const pendingPhysics=runs.filter(r=>r.review_status==='pending'&&r.review_ready!==false).length;
  app.append(el('div',{class:'dashboard-counts'},...[
    ['Machine QA Due',due,'#/perform-qa'],
    ['QA Awaiting Therapy Review',pendingTherapy,'#/review?stage=therapy'],
    ['QA Awaiting Physics Review',pendingPhysics,'#/review?stage=physics']
  ].map(([label,count,href])=>el('a',{href,class:'card dashboard-count','aria-label':`${label}: ${count}`},el('strong',{class:'dashboard-count-number'},String(count)),el('span',{},label)))));

  const frequent=frequentQaAssignments(data,runs,state.user.id);
  if(can('perform')&&frequent.length){
    const cards=frequent.map(q=>{
      const status=q.state==='overdue'?'Overdue':q.state==='done'?'Done today':q.state==='ready'?'As needed':dueIn(q.next_due,q.frequency),name=`${q.machine_name} · ${q.queue_name}`;
      return el('div',{class:'home-qa-line frequent-qa-item'},
        el('a',{class:'start-dot home-go',href:`#/perform/${q.id}`,title:`Start QA: ${name}`,'aria-label':`Start QA: ${name}`},'▶'),
        el('div',{class:'home-qa-info'},el('span',{class:'home-qa-label',title:name},el('strong',{},machineLabel(q.machine_name)),` · ${q.queue_name}`),
          el('span',{class:`small ${status==='Overdue'?'home-overdue':'muted'}`},status)));
    });
    app.append(el('section',{class:'card frequent-qa'},el('h2',{},'Frequently used QA'),el('div',{class:'frequent-qa-grid'},cards)));
  }

  const grid=el('div',{class:'home-modality-grid'});
  for(const modality of MODALITIES){
    const machines=data.machines.filter((m)=>modalityOf(m.kind)===modality).sort((a,b)=>kindRank(a.kind)-kindRank(b.kind)||a.name.localeCompare(b.name));
    const title=modality==='Brachytherapy'?'Brachy':modality;
    const body=el('div',{class:'home-card-machines'});
    for(const m of machines){
      const schedules=[...m.queues].sort((a,b)=>(FREQ_ORDER[a.frequency]??9)-(FREQ_ORDER[b.frequency]??9)||a.queue_name.localeCompare(b.queue_name));
      const last=m.queues.filter((q)=>q.last_run).sort((a,b)=>b.last_run.qa_date.localeCompare(a.last_run.qa_date))[0]?.last_run;
      const scheduleRows=schedules.map((a)=>{
        const status=a.state==='overdue'?'Overdue':a.state==='ready'?'As needed':a.state==='done'?'Done today':dueIn(a.next_due,a.frequency);
        const label=a.frequency==='daily'?'Daily QA':a.frequency==='monthly'?'Monthly QA':a.frequency==='asneeded'?a.queue_name.replace(/\s*[–-]\s*HDR Flexitron$/i,''):(FREQ_LABEL[a.frequency]||a.queue_name);
        return el('div',{class:'home-qa-line'},
          can('perform')?el('a',{class:'start-dot home-go',href:`#/perform/${a.id}`,title:`Start ${label} for ${m.name}`,'aria-label':`Start ${label} for ${m.name}`},'▶'):null,
          el('div',{class:'home-qa-info'},el('span',{class:'home-qa-label',title:a.queue_name},label),el('span',{class:`small ${status==='Overdue'?'home-overdue':'muted'}`},status)),historyRing(a.history_counts,`#/trends?machine_id=${m.id}&list=${a.id}`,`${m.name} · ${a.queue_name}`));
      });
      body.append(el('div',{class:'home-machine-block'},
        el('div',{class:'home-machine-row'},el('a',{href:`#/machines/${m.id}`,class:'home-machine-name'},m.name),
          el('div',{class:'home-machine-actions'},last?el('span',{class:'home-last-result',title:`Last QA: ${last.qa_date}`},chip(last.overall)):null,
            m.queues.length?el('a',{class:'icon-link',href:`#/trends?machine_id=${m.id}`,title:`${m.name} trends`,'aria-label':`${m.name} trends`},trendIcon(20)):null)),
        scheduleRows.length?el('div',{class:'home-machine-schedules'},scheduleRows):el('p',{class:'muted small'},'No QA assigned')));
    }
    if(!machines.length)body.append(el('p',{class:'muted small'},'No active machines.'));
    grid.append(el('section',{class:`card home-modality-card ${modality.toLowerCase()}`,'aria-label':`${title} machines`},
      el('div',{class:'home-card-heading'},el('h2',{},title),el('span',{class:'muted small'},`${machines.length} ${machines.length===1?'machine':'machines'}`)),body));
  }
  app.append(grid);
}

// Dark mode on/off, remembered on this computer (same control as the TrueBeam Service Log).
function themeToggle() {
  const dark = () => document.documentElement.dataset.theme === "dark";
  const button = el("button", { type: "button", class: "theme-toggle", "aria-pressed": String(dark()) }, `Dark mode: ${dark() ? "On" : "Off"}`);
  button.addEventListener("click", () => {
    const next = dark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("qa-portal-theme", next); } catch { /* private window: still switches for this visit */ }
    button.textContent = `Dark mode: ${next === "dark" ? "On" : "Off"}`;
    button.setAttribute("aria-pressed", String(next === "dark"));
  });
  return button;
}

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "f") { const box = document.querySelector(".topbar-search"); if (box) { e.preventDefault(); box.focus(); box.select(); } }
});

// Move the original controls into phone drawers, then restore their exact desktop slots.
// No duplicate inputs: calculations, notes and autosave keep the same DOM nodes.
function phoneDrawer(container, nodes, title) {
  const details = el('details', {class:'phone-details'}, el('summary', {}, title));
  const body = el('div', {class:'phone-details-body'});
  details.append(body);
  const slots = nodes.map(node => {
    const slot = document.createComment('desktop control slot');
    node.parentNode.insertBefore(slot, node);
    return {node, slot};
  });
  container.append(details);
  const media = matchMedia('(max-width: 1200px)');
  const update = () => {
    if (!container.isConnected && slots.some(x=>!x.slot.isConnected)) return;
    for (const {node,slot} of slots) {
      if (media.matches) body.append(node);
      else slot.parentNode.insertBefore(node,slot.nextSibling);
    }
  };
  // The container is attached after construction; the initial move can run immediately.
  for (const {node} of slots) if (media.matches) body.append(node);
  media.addEventListener('change', update);
  return details;
}

function viewAsControl() {
  if(state.user?.role!=='admin') { state.actingRole=null; return null; }
  const pick=el('select',{'aria-label':'View As role'},...['admin','physicist','therapist','mpa'].map(role=>el('option',{value:role},ROLE_LABEL[role])));
  pick.value=state.actingRole||'admin';
  // The page stays when the chosen role may open its tab (the test renderShell uses for the tabs); otherwise the Dashboard.
  pick.addEventListener('change',()=>{state.actingRole=pick.value==='admin'?null:pick.value;if(state.actingRole)sessionStorage.setItem('qa_admin_acting_role',state.actingRole);else sessionStorage.removeItem('qa_admin_acting_role');if(!mayOpenTab(location.hash))location.hash='#/';renderShell();route();});
  return el('label',{class:'inline view-as-control',title:'Operate with the selected role. Your Admin identity remains in the audit trail.'},svg('svg',{viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':1.8,'aria-hidden':'true'},svg('path',{d:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z'}),svg('circle',{cx:12,cy:12,r:3})),'View As ',pick);
}
// Whether the role now in use may open the tab a page belongs to (a page in no tab, such as Search, is open to all), and
// the page itself: People (#/users) needs manage_users, more than its tab.
function mayOpenTab(hash) {
  const current = hash.split("?")[0].split("/").slice(0, 2).join("/") || "#/";
  if (current === "#/users") return can("manage_users");
  const tab = NAV.find(([, , , owns]) => owns.includes(current));
  return !tab || !tab[2] || can(tab[2]);
}

function renderShell() {
  const bar = document.getElementById("topbar");
  bar.hidden = !state.user;
  document.getElementById('acting-role-notice')?.remove();
  if (!state.user) return;
  bar.classList.remove('phone-menu-open');
  let menu = bar.querySelector('.phone-menu-toggle');
  if (!menu) {
    menu = el('button', {type:'button', class:'phone-menu-toggle', 'aria-controls':'nav who', onclick: () => {
      const open = bar.classList.toggle('phone-menu-open');
      menu.setAttribute('aria-expanded', String(open));
      menu.textContent = open ? 'Close menu' : 'Menu ☰';
    }}, 'Menu ☰');
    bar.insertBefore(menu, document.getElementById('nav'));
  }
  menu.setAttribute('aria-expanded','false');
  menu.textContent = 'Menu ☰';
  const current = location.hash.split("?")[0].split("/").slice(0, 2).join("/") || "#/";
  document.getElementById("nav").replaceChildren(...NAV.filter(([, , p]) => !p || can(p)).map(([href, label, , owns, title]) =>
    el("a", { href, title: title || null, "aria-label": title || null, class: `${owns.includes(current) ? "active" : ""}${title ? " home-link" : ""}` },
      title ? homeIcon() : label)));   // the Dashboard tab is the house icon alone
  const search = el("input", { type: "search", class: "topbar-search", placeholder: "Search | Ctrl+Shift+F", "aria-label": "Search machines, QA lists and tests",
    value: location.hash.startsWith("#/search") ? queryParams().get("q") || "" : "" });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter" && search.value.trim()) location.hash = `#/search?q=${encodeURIComponent(search.value.trim())}`; });
  document.getElementById("who").replaceChildren(
    search,
    ...[viewAsControl()].filter(Boolean),
    el("a", { href: "#/account", title: ROLE_LABEL[state.user.role], class: "person" }, personIcon(), personName(state.user.full_name, state.user.username)),
    el("button", { class: "link", onclick: logout }, "Sign out"),
    el('a',{href:'#/account',class:'button small password-link'},'Change password'),
    themeToggle());
  document.getElementById('acting-role-notice')?.remove();
  if(state.user.role==='admin'&&state.actingRole)bar.after(el('div',{id:'acting-role-notice',class:'acting-role-notice',role:'status'},`Viewing as ${ROLE_LABEL[state.actingRole]} · saved as ${personName(state.user.full_name,state.user.username)} (Admin)`));
}

function machineColorClass(name) {
  const text=String(name||'');
  if(/eyeline|eye\s*light/i.test(text))return 'machine-color machine-color-eyeline';
  const match=/\bG(?:TR)?\s*([125])\b/i.exec(text);
  return match?`machine-color machine-color-gtr${match[1]}`:'';
}
function machineLabel(name,colored=false) { return el('span',{class:colored?machineColorClass(name):''},name); }

// The same text every time for a date, worked out once (Machine Trends labels thousands of dots with their dates).
function shortDate(iso) {
  const memo = shortDate.memo || (shortDate.memo = new Map());
  if (!memo.has(iso)) memo.set(iso, new Date(iso + "T00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }));
  return memo.get(iso);
}
// A date in a narrow cell: "Nov 3" this year, "Jul 28, 2025" another year (the full date is on hover where it is used).
function compactDate(iso) {
  const d = new Date(iso + "T00:00");
  return d.toLocaleDateString(undefined, d.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

function renderLogin() {
  renderShell();
  const error = el("p", { class: "error" });
  const form = el("form", {},
    el("img", { class: "brand-logo", src: "uf-proton-logo.png", alt: "UF Health Proton Therapy Institute" }),
    el("h1", { class: "login-title" }, el("img", { class: "login-mark", src: "gatorqa-logo.svg", alt: "" }), "GatorQA"),
    el("p", { class: "muted login-sub" }, "UFHPTI Machine QA"),
    el("p", { class: "muted" }, window.localApi ? "Temporary demo sign-in. Data stays in this browser. Shared-server deployment provides real access protection." : "Sign in with your portal account."),
    field("Username", el("input", { name: "username", autocomplete: "username", required: true, autofocus: true })),
    field("Password", el("input", { name: "password", type: "password", autocomplete: "current-password", required: true })),
    error,
    el("button", { class: "primary", type: "submit" }, "Sign in"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const result = await api("POST", "/api/login", formData(form));
      state.user = result.user;
      route();
    } catch (err) {
      error.textContent = err.message;
    }
  });
  app.replaceChildren(el("div", { class: "card login" }, form));
}

async function logout() {
  state.actingRole=null;sessionStorage.removeItem('qa_admin_acting_role');
  await api("POST", "/api/logout").catch(() => {});
  state.user = null;
  routeGen++;   // a page still loading does not draw on the sign-in form
  location.hash = "#/";
  renderLogin();
}

const ROUTES = [
  [/^#?\/?$/, renderHome],
  [/^#\/perform-qa$/, renderDashboard],
  [/^#\/setup$/, renderSetup],
  [/^#\/admin$/, renderAdmin],
  [/^#\/machines$/, renderMachines],
  [/^#\/machines\/(\d+)$/, renderMachine],
  [/^#\/assignments\/(\d+)\/limits$/, renderLimits],
  [/^#\/perform\/(\d+)$/, renderPerform],
  [/^#\/queues$/, () => location.replace("#/setup")],   // old links: the one list of lists is Setup QA
  [/^#\/queues\/(new|\d+)$/, renderQueueEditor],
  [/^#\/tests$/, renderTests],
  [/^#\/equipment$/, renderEquipment],
  [/^#\/review$/, renderReview],
  [/^#\/runs$/, renderRuns],
  [/^#\/runs\/(\d+)$/, renderRun],
  [/^#\/trends$/, renderTrends],
  [/^#\/search$/, renderSearch],
  [/^#\/users$/, renderUsers],
  [/^#\/audit$/, renderAudit],
  [/^#\/account$/, renderAccount],
];

async function route() {
  if (!state.user) return renderLogin();
  const gen = ++routeGen;   // reads still on their way for an earlier page are dropped (api)
  renderShell();
  const hash = location.hash.split("?")[0] || "#/";
  for (const [pattern, handler] of ROUTES) {
    const match = hash.match(pattern);
    if (match) {
      try {
        await handler(...match.slice(1));
      } catch (err) {
        if (state.user && gen === routeGen) app.replaceChildren(el("div", { class: "card error" }, err.message));
      }
      return;
    }
  }
  app.replaceChildren(el("div", { class: "card empty" }, "Page not found."));
}

function queryParams() {
  return new URLSearchParams(location.hash.split("?")[1] || "");
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

// Proton gantries, then Photon (TrueBeam, Synergy, Ethos), then Simulation (CT and MRI simulators).
const MODALITIES = ["Proton", "Photon", "Brachytherapy", "Simulation"];
const modalityOf = (kind) => (/hdr|brachy/i.test(kind || "") ? "Brachytherapy" : /proton/i.test(kind || "") ? "Proton" : /simulat/i.test(kind || "") ? "Simulation" : "Photon");
const KIND_RANK = ["Proton gantry", "Linac", "Elekta Synergy", "Varian Ethos", "CT simulator", "MRI simulator", "HDR brachytherapy"];
const kindRank = (k) => { const i = KIND_RANK.indexOf(k); return i < 0 ? KIND_RANK.length : i; };
// One machine order for every machine menu, as on the Dashboard: by modality, then kind, then name (GTR1 first).
const machineOrder = (a, b) => MODALITIES.indexOf(modalityOf(a.kind)) - MODALITIES.indexOf(modalityOf(b.kind)) || kindRank(a.kind) - kindRank(b.kind) || a.name.localeCompare(b.name);

// A table with fixed column widths, so the Proton and Photon tables line up at the same width.
function fixedTable(columns, rows, emptyText) {
  for (const row of rows) {
    if (row.children.length === columns.length) [...row.children].forEach((cell, i) => { cell.dataset.label = columns[i][0].replace(/^#/, ""); });
  }
  if (!rows.length) return el("div", { class: "card empty" }, emptyText || "Nothing here yet.");
  return el("div", { class: "table-wrap fixed-wrap" }, sortable(el("table", { class: "fixed-table" },
    el("colgroup", {}, columns.map(([, width]) => { const col = el("col"); if (width) col.style.width = width; return col; })),
    el("thead", {}, el("tr", {}, columns.map(([h]) => el("th", { class: h.startsWith("#") ? "num" : "" }, h.replace(/^#/, ""))))),
    el("tbody", {}, rows))));
}

function modalityHead(name, count) {
  return el("h2", { class: `section-head modality-head ${name.toLowerCase()}` }, name, el("span", { class: "modality-count" }, count));
}

function historyRing(counts={}, href, label="") {
  const pass=counts.pass||0,warn=counts.warn||0,fail=counts.fail||0,total=pass+warn+fail;
  const p=total?pass/total*100:0,w=total?(pass+warn)/total*100:0;
  const percent=total&&pass===total?100:Math.min(99,Number(p.toPrecision(2)));
  const description=`${label?label+" · ":""}History, all dates: ${pass} pass, ${warn} warning, ${fail} fail. ${counts.recorded||0} unanswered or unjudged results excluded.`;
  // No result at all yet: the "—" is not a link (Machine Trends would have nothing to show).
  return el(total||counts.recorded?'a':'span',{href:total||counts.recorded?href:null,class:'history-rate',title:description,'aria-label':description},
    el('span',{class:'trend-pass-donut',style:total?`background:conic-gradient(var(--pass) 0% ${p}%,var(--warn) ${p}% ${w}%,var(--fail) ${w}% 100%)`:'background:var(--border)'},el('span',{class:'trend-pass-value'},total?`${percent}%`:'—')));
}

async function renderDashboard() {
  const data = applyDashboardRoleView(await api("GET", "/api/dashboard"));
  const queues = data.machines.flatMap((m) => m.queues);
  const todo = queues.filter((q) => q.state === "due" || q.state === "overdue").length;
  page("Perform QA", new Date(data.today + "T00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }));
  if (!data.machines.length) {
    app.append(el("div", { class: "card empty" }, "No machines yet. ",
      can("configure") ? el("a", { href: "#/machines" }, "Add your first machine.") : "Ask a physicist to add one."));
    return;
  }
  const banner = await databaseBanner();
  if (banner) app.append(banner);
  // Perform QA is for doing QA: runs awaiting review are listed on Review QA, not here.
  app.append(el("p", { class: "lead" },
    todo ? `${todo} QA ${todo === 1 ? "list" : "lists"} to do.` : "All QA is done for today.",
    " ", el("a", { class: "small", href: "#/runs" }, "All past results")));
  // Two tables, Proton then Photon, at the same width; each row is a QA list on a machine.
  for (const modality of MODALITIES) {
    const machines = data.machines.filter((m) => modalityOf(m.kind) === modality).sort((a, b) => kindRank(a.kind) - kindRank(b.kind) || a.name.localeCompare(b.name));
    if (!machines.length) continue;
    // Grouped by machine, as on Setup QA: a header row per machine, then its lists (daily first, then monthly, …).
    const rows = machines.flatMap((machine) => {
      const header = el("tr", { class: "machine-row" }, el("td", { colspan: 4, title: machine.kind || null }, el("strong", {}, machineLabel(machine.name))));
      if (!machine.queues.length) return [header, el("tr", {}, el("td", { class: "muted indent", colspan: 4 }, "Nothing scheduled."))];
      const lists = [...machine.queues].sort((a, b) => (FREQ_ORDER[a.frequency] ?? 9) - (FREQ_ORDER[b.frequency] ?? 9) || a.queue_name.localeCompare(b.queue_name));
      return [header, ...lists.map((q) => {
        const last = q.last_run;
        // A small green start button in front of the list name opens the list.
        const go = can("perform") ? el("a", { class: "start-dot", href: `#/perform/${q.id}`, title: `Start ${q.queue_name}`, "aria-label": `Start ${q.queue_name}` }, "▶") : null;
        return el("tr", { class: q.state === "overdue" ? "row-overdue" : "" },
          // An as-needed list says so once: "As needed" in Status, no schedule line, its last run under Last result.
          el("td", { class: "list-cell indent" }, go, el("span", { class: "list-name", title: [q.queue_name, q.frequency === "asneeded" ? null : q.schedule].filter(Boolean).join(" · ") }, shortListName(q.queue_name, machine))),
          // Every row is one line (Brook, 2026-11-30: "it should all be on one line"), in few words: the full status and
          // date are on hover.
          el("td", {class:"qa-schedule-status", title: q.state === "ready" ? "As needed" : scheduleStatus({ ...q, active: 1 })}, chip(q.state, statusWords(q))),
          el("td", { class: "last-result" }, last ? el("span", { class: "last-result-line" }, chip(last.overall), el("a", { class: "small", href: `#/runs/${last.id}?from=perform`, title: shortDate(last.qa_date) }, compactDate(last.qa_date))) : el("span", { class: "muted small", title: "No runs yet" }, "—")),
          el('td',{class:'center'},historyRing(q.history_counts,`#/trends?machine_id=${machine.id}&list=${q.id}`)));
      })];
    });
    app.append(modalityHead(modality, `${machines.length} ${machines.length === 1 ? "machine" : "machines"}`),
      fixedTable([["QA list", "36%"], ["Status", "27%"], ["Last result", "26%"], ["History", "11%"]], rows));
  }
}

// The Perform QA list in few words (Brook, 2026-11-30: "This just looks too messy with too many words"). A list's name
// under its machine: without "template" and without a last part that only repeats the machine or its kind ("… – Proton
// gantry (TG-224)" keeps "(TG-224)"); the full name is on hover.
function shortListName(name, machine = {}) {
  const full = String(name || ""), s = full.replace(/\s*\btemplate\b/gi, "").replace(/\s{2,}/g, " ").trim();
  const parts = s.split(/\s+[–-]\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1], lc = last.toLowerCase();
    const hit = [machine.name, machine.kind].filter(Boolean).map((w) => w.toLowerCase()).find((w) => lc.startsWith(w) || w.startsWith(lc));
    if (hit) { const rest = lc.startsWith(hit) ? last.slice(hit.length).trim() : ""; return `${parts.slice(0, -1).join(" – ")}${rest ? ` ${rest}` : ""}`; }
  }
  return s || full;
}
// A list's status in a word or two; the full wording is on hover.
function statusWords(q) {
  if (q.state === "overdue") return "Overdue";
  if (q.state === "done") return "Done";
  if (q.state === "ready") return "As needed";
  const t = dueIn(q.next_due, q.frequency), m = /^Due in (\d+ (?:hours?|days?))$/.exec(t);
  return m ? `In ${m[1]}` : t;
}

// Click a list's name to rename it in place; Enter or clicking away saves, Escape cancels.
function editableName(q, editable) {
  const label = el("strong", { class: editable ? "rename-target" : "", title: editable ? "Click to rename" : null }, q.name);
  if (!editable) return label;
  label.addEventListener("click", () => {
    const input = el("input", { value: q.name, class: "rename-input", "aria-label": "QA list name" });
    const done = async (save) => {
      const name = input.value.trim();
      if (!save || !name || name === q.name) { input.replaceWith(label); return; }
      try {
        const r = await api("POST", `/api/queues/${q.id}/rename`, { name });
        q.name = r.name;
        label.textContent = r.name;
        toast("Renamed");
      } catch (err) {
        toast(err.message, true);
      }
      input.replaceWith(label);
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); done(true); } if (e.key === "Escape") done(false); });
    input.addEventListener("blur", () => done(true));
    label.replaceWith(input);
    input.focus();
    input.select();
  });
  return label;
}

async function archiveList(q, archived) {
  try {
    await api("POST", `/api/queues/${q.id}/archive`, { archived });
    toast(archived ? `${q.name} archived` : `${q.name} restored`);
    route();
  } catch (err) {
    toast(err.message, true);
  }
}

async function deleteList(q) {
  if (!confirm(`Permanently delete "${q.name}" and its tests?

This cannot be undone. Lists with recorded results cannot be deleted; archive them instead.`)) return;
  try {
    await api("POST", `/api/queues/${q.id}/delete`, {});
    toast(`${q.name} deleted`);
    route();
  } catch (err) {
    toast(err.message, true);
  }
}

// Setup QA: shared QA template lists and their machine schedules.
async function renderSetup() {
  const editable = can("configure");
  page("Setup QA", "Open a list to edit its tests, order and limits.",
    editable ? [el("a", { class: "button primary", href: "#/queues/new" }, "New QA Template List"),
      el("button", { onclick: () => modal("Add machine", machineForm(), async (data) => {
        const machine = await api("POST", "/api/machines", data);
        toast("Machine added. Choose the QA lists it runs.");
        location.hash = `#/machines/${machine.id}`;
      }, "Add machine") }, "Add machine")] : []);
  const [queues, machines, all] = await apiBatch(["/api/queues", "/api/machines", "/api/assignments"]);
  const schedules = machines.flatMap((m) => machineSchedules(all, m.id));
  const setActive = async (a, active) => {
    try {
      await api("PUT", `/api/assignments/${a.id}`, { frequency: a.frequency, interval_days: a.interval_days, weekdays: String(a.weekdays).split(",").map(Number),
        start_date: a.start_date, import_folder: a.import_folder || "", active });
      toast(active ? "Set active: it is now scheduled on the machine" : "Set inactive: it stays on the machine but is not scheduled");
      route();
    } catch (err) {
      toast(err.message, true);
    }
  };
  // Archived templates are kept in their own restorable section.
  const lists = queues.filter((q) => q.active);
  const schedulesOf = (q) => schedules.filter((a) => a.queue_id === q.id);
  const machineOf = (a) => machines.find((m) => m.id === a.machine_id) || {};


  const iconBtn = (glyph, title, onclick, cls = "") => el("button", { type: "button", class: `icon-action ${cls}`, title, "aria-label": title, onclick }, glyph);
  const moreMenu = (items) => {
    const menu = el("div", { class: "more-menu", hidden: true }, ...items.filter(Boolean).map(([label, fn, title]) =>
      el("button", { type: "button", class: "more-item", title: title || null, onclick: () => { menu.hidden = true; fn(); } }, label)));
    const wrap = el("span", { class: "more-wrap" }, iconBtn("⋮", "More actions", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; }), menu);
    document.addEventListener("click", () => { menu.hidden = true; });
    return wrap;
  };
  const reevaluate = (q) => async () => {
    if (!confirm(`Re-evaluate every recorded result on "${q.name}" against the limits it has now (each machine's own values included)? Verdicts and stored limits are rewritten; this is logged.`)) return;
    try { const r = await api("POST", `/api/queues/${q.id}/reevaluate`, {}); toast(`Re-evaluated ${r.runs} runs; ${r.changed} verdicts changed.`); route(); }
    catch (err) { toast(err.message, true); }
  };
  const scheduleAction = async (a, action, data = {}) => {
    try {
      const result = await api("POST", `/api/assignments/${a.id}/${action}`, data);
      toast(action === "reevaluate" ? `Re-evaluated ${result.runs} runs; ${result.changed} results changed.` : "Machine schedule updated");
      route();
    } catch (err) { toast(err.message, true); }
  };
  const duplicateSchedule = (a, q, m) => modal(`Duplicate ${q.name} for ${m.name}`,
    el("div", {}, el("p", { class: "muted" }, "Creates a separate list with this machine's included tests and values. The copy starts inactive."),
      field("New list name", el("input", { name: "name", required: true, value: `${q.name} – ${m.name} (copy)` }))),
    async (data) => {
      await api("POST", `/api/assignments/${a.id}/duplicate`, data);
      toast("Copy created and set inactive"); route();
    }, "Duplicate");

  app.append(el("h2", { class: "section-head" }, "QA Template Lists"));
  const editPencil = (q) => iconBtn("✎", editable ? "Edit tests" : "View tests", () => (location.hash = `#/queues/${q.id}`));
  const templateRow = (q) => el("tr", {},
    el("td", {}, el("div", { class: "name-with-edit" }, editPencil(q), editable ? moreMenu([
      ["Edit", () => (location.hash = `#/queues/${q.id}`)],
      ["Schedule on machines", () => scheduleDialog(q, machines, schedules)],
      ["Duplicate", () => copyDialog(q), "Make a separate list under a new name"],
      ["Re-evaluate", reevaluate(q), "Re-judge every recorded result against the current limits (logged)"],
      ["Archive", () => archiveList(q, true), "Hide this template and its scheduled lists; keep results and machine settings"],
      ["Delete", () => deleteList(q), "Delete only if it has no results"],
    ]) : null, el("a", {href:`#/queues/${q.id}`,title:"Open template tests and defaults"},el("strong",{},q.name)))),
    el("td", {}, schedulesOf(q).length
      ? el("div", { class: "sched-chips" }, schedulesOf(q).sort((a, b) => String(machineOf(a).name).localeCompare(String(machineOf(b).name))).map((a) =>
        el("a", { class: `sched-chip${a.active ? "" : " off"}`, href: "#", title: "Schedule on machines", onclick: (event) => { event.preventDefault(); scheduleDialog(q, machines, schedules); } },
          machineOf(a).name, a.active ? null : " (Inactive)")))
      : el("a", { class: "small", href: "#", title: "Schedule on machines", onclick: (event) => { event.preventDefault(); scheduleDialog(q, machines, schedules); } }, "Not scheduled")),
    el("td", { class: "center" }, q.item_count),

    );
  const templateModalities = (q) => {
    const assigned = [...new Set(schedulesOf(q).map((a) => machines.find((m) => m.id === a.machine_id)).filter(Boolean).map((m) => modalityOf(m.kind)))];
    if (assigned.length) return assigned;
    // Unscheduled departmental templates still belong with their modality.
    const name = q.name.toLowerCase();
    if (/proton|sphinx|eyeline|tg.?224/.test(name)) return ["Proton"];
    if (/hdr|flexitron|brachy/.test(name)) return ["Brachytherapy"];
    if (/simulator|\bct\b|big.?bore|\bmri\b|tg.?66/.test(name)) return ["Simulation"];
    if (/truebeam|linac|ethos|synergy|tg.?142|tg.?198/.test(name)) return ["Photon"];
    return ["Unassigned"];
  };
  const templateSections = el("div");
  const sortedTemplates = lists.slice().sort((a, b) => String(b.modified_at || '').localeCompare(String(a.modified_at || '')) || (b.modified_order || 0) - (a.modified_order || 0) || a.name.localeCompare(b.name));
  for (const modality of [...MODALITIES, "Unassigned"]) {
    const group = sortedTemplates.filter((q) => templateModalities(q).includes(modality));
    if (!group.length) continue;
    const listTable = fixedTable([["QA Template List", "52%"], ["Scheduled On", "38%"], ["Tests", "10%"]], group.map(templateRow), "No QA template lists.");
    templateSections.append(el("section", { class: "template-modality", "aria-label": `${modality} QA Template Lists` },
      el("h3", { class: "section-head" }, modality), listTable));
  }
  const templateSearch = el("input", { type: "search", class: "filter-box", placeholder: "Search QA Template Lists", "aria-label": "Search QA Template Lists", oninput: (e) => {
    const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const section of templateSections.children) {
      let visible = 0;
      for (const row of section.querySelectorAll("tbody tr")) {
        row.hidden = !words.every((word) => `${section.getAttribute("aria-label")} ${row.textContent}`.toLowerCase().includes(word));
        if (!row.hidden) visible++;
      }
      section.hidden = !visible;
    }
  } });
  app.append(el("div", { class: "filter-row" }, templateSearch), templateSections);
  if (!queues.length) templateSections.append(el("p", { class: "muted" }, "No QA template lists yet. Make one with New QA list."));

  const archivedTemplates = queues.filter((q) => !q.active);
  if (archivedTemplates.length) app.append(el("details", { class: "archived" },
    el("summary", {}, `Archived templates (${archivedTemplates.length})`),
    el("p", { class: "muted small" }, "Archived templates are hidden from active QA. Results and each machine's settings are kept."),
    table(["QA Template List", "Tests", ""], archivedTemplates.sort((a, b) => a.name.localeCompare(b.name)).map((q) => el("tr", {},
      el("td", {}, el("a", { href: `#/queues/${q.id}` }, q.name)), el("td", { class: "num" }, q.item_count),
      el("td", {}, editable ? el("button", { type: "button", onclick: () => archiveList(q, false) }, "Restore") : null))))));

  // Each machine's schedules: which of the lists it runs, how often, and any values of its own.
  const KIND_ORDER = ["Proton gantry", "Proton eyeline", "Linac", "CT simulator", "MRI simulator", "HDR brachytherapy"];
  const kindRankOf = (m) => { const i = KIND_ORDER.indexOf(m.kind); return i < 0 ? KIND_ORDER.length : i; };
  app.append(el("h2", { class: "section-head" }, "Machine Schedules"),
    el("p", { class: "muted small" }, "Manage each machine's QA here. Use the three-dot menu for machine-specific actions."));
  const scheduleRows = machines.filter((m) => schedules.some((a) => a.machine_id === m.id && !a.archived && lists.some((q) => q.id === a.queue_id)))
    .sort((x, y) => kindRankOf(x) - kindRankOf(y) || x.name.localeCompare(y.name)).flatMap((m) => {
      const mine = schedules.filter((a) => a.machine_id === m.id && !a.archived).map((a) => ({ a, q: lists.find((q) => q.id === a.queue_id) })).filter((x) => x.q)
        .sort((x, y) => (y.a.active - x.a.active) || (FREQ_ORDER[x.a.frequency] ?? 9) - (FREQ_ORDER[y.a.frequency] ?? 9) || x.q.name.localeCompare(y.q.name));
      return [el("tr", { class: "machine-row" }, el("td", { colspan: 4 }, el("a", { class: "machine-link", href: `#/machines/${m.id}`, title: "Schedules, import folders and details for this machine" },
        el("strong", {}, m.name)), m.kind ? el("span", { class: "muted small" }, ` · ${m.kind}`) : null)),
      ...mine.map(({ a, q }) => el("tr", { class: a.active ? "" : "muted" },
        el("td", { class: "indent" }, el("div", { class: "name-with-edit" },
          editable ? iconBtn("✎", `Edit schedule for ${q.name} on ${m.name}`, () => modal(`${m.name}: ${q.name} schedule`, scheduleForm(a), async (data, form) => {
            await api("PUT", `/api/assignments/${a.id}`, scheduleData(data, form));
            toast("Machine schedule saved"); route();
          }, "Save schedule")) : null,
          editable ? moreMenu([
            [a.active ? "Set Inactive" : "Set Active", () => setActive(a, !a.active)],
            ["Values for this machine", () => (location.hash = `#/assignments/${a.id}/limits`)],
            ["Duplicate", () => duplicateSchedule(a, q, m)],
            ["Re-evaluate", () => { if (confirm(`Re-evaluate recorded results for "${q.name}" on ${m.name} using its current values? This updates stored results and is logged.`)) scheduleAction(a, "reevaluate"); }],
            ["Archive", () => scheduleAction(a, "archive", { archived: true }), "Archive only this machine's schedule"],
            ["Delete", () => { if (confirm(`Delete "${q.name}" from ${m.name}? The shared template stays. Schedules with recorded results must be archived instead.`)) scheduleAction(a, "delete"); }, "Remove only this machine's schedule; available only without results"],
          ]) : null,
          el("span", {}, el("strong", { title: "Shared tests are edited under QA Template Lists" }, q.name),
            a.active ? el("span", { class: "active-tag" }, " (Active)") : el("span", { class: "inactive-tag" }, " (Inactive)")))),
        el("td", { class: "small" }, el("span", {}, a.schedule)),
        el("td", {}, el("label", { class: "check" },
          el("input", { type: "checkbox", role: "switch", checked: !!a.active, disabled: !editable,
            "aria-label": `Active: ${q.name} on ${m.name}`,
            onchange: async (e) => { e.target.disabled = true; await setActive(a, e.target.checked); e.target.disabled = false; e.target.checked = !!a.active; },
          }))),
        el("td", { class: "center" }, a.override_count
          ? el("a", { href: `#/assignments/${a.id}/limits`, title: "Values that differ on this machine" }, `${a.override_count} ${a.override_count === 1 ? "test" : "tests"}`)
          : el("span", { class: "muted small" }, "Default")),
        ) )];
    });
  const scheduleTable = fixedTable([["QA List", "45%"], ["Schedule", "25%"], ["Active", "15%"], ["Machine Values", "15%"]], scheduleRows,
    "No lists scheduled yet. Use Schedule on machines in a template's three-dot menu.");
  scheduleTable.classList.add("machine-schedules-table");
  app.append(filterBox(scheduleTable, "Search machine schedules"), scheduleTable);
  const archivedSchedules = schedules.filter((a) => a.archived);
  if (archivedSchedules.length) app.append(el("details", { class: "archived" },
    el("summary", {}, `Archived machine schedules (${archivedSchedules.length})`),
    table(["Machine", "QA List", ""], archivedSchedules.map((a) => el("tr", {},
      el("td", {}, machineOf(a).name), el("td", {}, a.queue_name),
      el("td", {}, editable ? el("button", { onclick: () => scheduleAction(a, "archive", { archived: false }) }, "Restore") : null))))));


  // Equipment is a button here, beside Manage machines (Brook, 2026-11-30: "I liked the equipment button being at the
  // bottom next to manage machiens"), after a day as Setup QA's first section.
  app.append(el("h2", { class: "section-head" }, "More"), el("p", { class: "row" },
    el("a", { class: "button small", href: "#/equipment" }, "Equipment"),
    el("a", { class: "button small", href: "#/machines" }, "Manage machines"),
    el("a", { class: "button small", href: "#/tests" }, "All tests"),
    can("manage_users") ? el("a", { class: "button small", href: "#/users" }, "People") : null,
    el("a", { class: "button small", href: "#/audit" }, "Audit log")));


}

// ── Equipment (Setup QA) ────────────────────────────────────────────────────────────────────────────────────────────
// The devices QA lists choose from and the values each one fills on the QA form (Brook, 2026-11-25: "Put in equipment
// inventory", "Chamber selection", "Ndw … aren't editable"). Nothing new is stored: a list chooses a device with a
// multiple-choice test tagged [device: chamber] or [device: electrometer], and a test filled from that choice carries a
// lookup (QADerived, kind "lookup") with a value per device. This page is those tests of every list, one table per
// kind: a row per device, a column per quantity (the tests of several lists that are the same quantity share one:
// DEVICE_QUANTITIES). Saving writes each test back through /api/tests, so the lists'
// own audit applies, and a recorded result keeps the value it was recorded with. Values are typed here by a Physicist
// or Admin; none is ever made up.
// A calculated field shows three significant figures (QADerived.setInput); a value a device fills shows as it was typed
// here, so a k_s of 1.003 does not read 1.00. What is recorded is the full value either way.
function setDerived(input, value) {
  QADerived.setInput(input, value);
  if (input.dataset.derivedExact && input.dataset.derivedValue) input.value = input.dataset.derivedValue;
  // On a line of several tests a box is narrow: one that holds a long value, as a device's factor typed in full, is
  // as wide as what it holds.
  if (input.dataset.derivedExact) input.style.minWidth = input.value.length > 6 ? `${Math.ceil(input.value.length * 1.1) + 1}ch` : "";
}
const DEVICE_KINDS = [["chamber", "Chamber", "Chambers"], ["electrometer", "Electrometer", "Electrometers"]];
const deviceKindOf = (test) => (/\[device: (chamber|electrometer)\]/.exec(test.description || "") || [])[1] || null;
function lookupRuleOf(test) { try { const rule = QADerived.read(test.description); return rule && rule.kind === "lookup" ? rule : null; } catch { return null; } }
// A device's value is one value, whatever list it fills (Brook, 2026-12-03: "for equipment inventory, the Ndw is the same
// thing as the calibration factor"): the tests of different lists that are the same quantity share one column, typed
// once and written to each list's test in that test's own unit. A chamber's N_Dw is the proton monthly list's "N_Dw
// [cGy/nC]" and the PBS daily and Eyeline daily lists' "Chamber Cal. Factor … Gy/C" (1 cGy/nC = 10⁷ Gy/C). Other tests
// share a column when their names, less their units, are the same (an electrometer's calibration factor on both daily
// lists). A test whose unit cannot be converted to its column's keeps a column of its own.
const DEVICE_QUANTITIES = { chamber: [{ key: "ndw", label: "N_Dw [cGy/nC]", unit: "cGy/nC", match: /\bN_?D,?w\b|\bcal(?:ibration)?\.?\s*factor\b/i }] };
const SI_PREFIX = { "": 1, k: 1e3, c: 1e-2, m: 1e-3, "µ": 1e-6, "μ": 1e-6, u: 1e-6, n: 1e-9, p: 1e-12 };
// How many Gy/C one `unit` is ("cGy/nC": 10⁷), or null for a unit that is not a dose per charge.
function gyPerC(unit) { const m = /^\s*([kcmµμunp]?)Gy\s*\/\s*([kcmµμunp]?)C\s*$/.exec(unit || ""); return m ? SI_PREFIX[m[1]] / SI_PREFIX[m[2]] : null; }
// What a value in `from` is multiplied by to be in `to`: 1 for the same unit, null when one cannot be converted to the other.
function unitScale(from, to) { if ((from || "") === (to || "")) return 1; const a = gyPerC(from), b = gyPerC(to); return a && b ? a / b : null; }
const unitOfTest = (t) => t.unit || (/\[([^\]]+)\]\s*$/.exec(t.name || "") || [])[1] || "";
const plainTestName = (name) => String(name || "").replace(/\s*\[[^\]]*\]\s*$/, "").replace(/,\s*[^,]*\/[^,]*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
const tidyNumber = (v) => Number(Number(v).toPrecision(12));   // 5.393 × 10⁷, not 53930000.00000001
const sameNumber = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
const powerOfTen = (s) => { const n = Math.round(Math.log10(s)); return Math.abs(10 ** n - s) <= 1e-9 * s ? `10${String(n).replace(/./g, (c) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)])}` : String(tidyNumber(s)); };
function equipmentModel(tests) {
  const owner = (t) => t.owner_queue_id ?? null;
  return DEVICE_KINDS.map(([kind, one, many]) => {
    const selections = tests.filter((t) => t.type === "choice" && deviceKindOf(t) === kind).sort((x, y) => (owner(x) ?? 0) - (owner(y) ?? 0) || x.id - y.id);
    const factors = [];
    for (const t of tests) {
      const rule = t.type === "numeric" ? lookupRuleOf(t) : null;
      const selection = rule && selections.find((s) => owner(s) === owner(t) && s.name === rule.inputs[0].name && (s.category || "") === rule.inputs[0].category);
      if (selection) factors.push({ test: t, rule, selection });
    }
    factors.sort((x, y) => (owner(x.test) ?? 0) - (owner(y.test) ?? 0) || x.test.id - y.test.id);   // in the lists' order
    // The kind's columns, a quantity's tests together; `scale`: what a value of the column is multiplied by for a test.
    const columns = [];
    for (const f of factors) {
      const unit = unitOfTest(f.test);
      const q = (DEVICE_QUANTITIES[kind] || []).find((x) => x.match.test(f.test.name) && unitScale(x.unit, unit) !== null);
      const key = q ? q.key : `name:${plainTestName(f.test.name)}`;
      let col = columns.find((c) => c.key.split("|")[0] === key && unitScale(c.unit, unit) !== null);
      if (!col) columns.push(col = { key: columns.some((c) => c.key.split("|")[0] === key) ? `${key}|${unit}` : key, label: q ? q.label : f.test.name, unit: q ? q.unit : unit, tests: [] });
      col.tests.push({ ...f, scale: unitScale(col.unit, unit) });
    }
    // Every device any of the kind's lists offers, in the order first met: its value in each column (in the column's
    // unit), or none; what each test holds for it (`own`); and the columns whose lists hold different values for it
    // (`differs`), which show no value until one is typed for them all.
    const devices = [...new Set(selections.flatMap((s) => choiceOptions(s.description)))].map((name) => {
      const values = {}, own = {}, differs = {};
      for (const col of columns) {
        const held = [];
        for (const f of col.tests) {
          const v = f.rule.values.find((row) => row.choice === name)?.value ?? null;
          own[f.test.id] = v;
          if (v !== null && Number.isFinite(Number(v))) held.push(Number(v) / f.scale);
        }
        values[col.key] = held.length ? tidyNumber(held[0]) : null;
        if (held.some((v) => !sameNumber(v, held[0]))) { differs[col.key] = true; values[col.key] = null; }
      }
      return { name, values, own, differs };
    });
    return { kind, one, many, selections, factors, columns, devices, sample: factors.some((f) => f.rule.sample) };
  });
}
// What a test is saved with when only its choices or its lookup change: everything else as it is.
const testAsSaved = (t) => ({ name: t.name, category: t.category, unit: t.unit, description: t.description, expected: t.expected, warn: t.warn,
  fail: t.fail, tol_mode: t.tol_mode, active: t.active, owner_queue_id: t.owner_queue_id });
// What Save writes for a kind: every selection test takes the devices as its choices, every filled test a value per
// device (blank where none is given), the column's value in the test's own unit. Only tests that change are written.
// `devices`: [{ name, values: { columnKey: n }, own: { testId: n }, differs: { columnKey: true } }] (equipmentModel); a
// column whose lists hold different values for a device leaves each list's own until a value is typed for it.
function equipmentSaves(group, devices) {
  const names = devices.map((d) => String(d.name || "").trim());
  if (names.some((n) => !n)) throw new Error("Give every device a name.");
  if (new Set(names).size !== names.length) throw new Error("Two devices have the same name.");
  if (names.some((n) => n.length > 200)) throw new Error("A device name can be up to 200 characters.");
  if (names.length > 100) throw new Error("A kind of device can have up to 100 entries.");
  const saves = [];
  for (const s of group.selections)
    if (JSON.stringify(choiceOptions(s.description)) !== JSON.stringify(names)) saves.push({ id: s.id, body: { ...testAsSaved(s), type: "choice", choices: names } });
  const blank = (v) => v === null || v === undefined || v === "";
  for (const col of group.columns) {
    if (devices.some((d) => !d.differs?.[col.key] && !blank(d.values[col.key]) && !Number.isFinite(Number(d.values[col.key])))) throw new Error(`${col.label}: give a number, or leave it blank.`);
    for (const f of col.tests) {
      const rows = devices.map((d, i) => ({ choice: names[i], value: d.differs?.[col.key] ? d.own?.[f.test.id] ?? null : blank(d.values[col.key]) ? null : tidyNumber(Number(d.values[col.key]) * f.scale) }));
      const pairs = (list) => JSON.stringify(list.map((row) => [row.choice, row.value ?? null]));
      if (pairs(f.rule.values) !== pairs(rows)) saves.push({ id: f.test.id, body: { ...testAsSaved(f.test), type: "derived", derived: { kind: "lookup", inputs: f.rule.inputs, values: rows } } });
    }
  }
  return saves;
}
// Connecting a list: its test that names the device becomes the selection (multiple choice, tagged with the kind, the
// kind's devices as its choices), and the tests it fills each get a lookup from it, blank until values are typed.
function equipmentConnection(group, selection, filled) {
  const names = group.devices.map((d) => d.name);
  const description = `${String(selection.description || "").replace(/\s*\[device: [^\]]+\]/g, "")} [device: ${group.kind}]`.trim();
  return [{ id: selection.id, body: { ...testAsSaved(selection), description, type: "choice", choices: names } },
    ...filled.map((t) => ({ id: t.id, body: { ...testAsSaved(t), type: "derived",
      derived: { kind: "lookup", inputs: [{ name: selection.name, category: selection.category || "" }], values: names.map((choice) => ({ choice, value: null })) } } }))];
}

async function renderEquipment() {
  page("Equipment", "Chambers and electrometers. A device chosen on a QA form fills its values.",
    [el("a", { class: "button", href: "#/setup" }, "Back")]);
  const [tests, queues] = await apiBatch(["/api/tests", "/api/queues"]);
  equipmentCards(app, tests, queues);
}
// The cards of the Equipment page: one per kind of device, put into `into`. Returns the kinds (equipmentModel).
function equipmentCards(into, tests, queues) {
  const editable = can("configure");
  const live = new Set(queues.filter((q) => q.active).map((q) => q.id));
  const listed = tests.filter((t) => t.active !== 0 && (t.owner_queue_id === null || t.owner_queue_id === undefined || live.has(t.owner_queue_id)));
  const listName = (t) => t.owner_name || (queues.find((q) => q.id === t.owner_queue_id) || {}).name || "";
  const write = async (saves, done) => {
    for (const s of saves) await api("PUT", `/api/tests/${s.id}`, s.body);
    toast(done);
    route();
  };
  const groups = equipmentModel(listed);
  for (const group of groups) {
    const devices = group.devices.map((d) => ({ name: d.name, values: { ...d.values }, own: { ...d.own }, differs: { ...d.differs } }));
    // What each list holds where they differ, and which lists a column fills (in their units), for the title on hover.
    const heldText = (col, d) => `The lists hold different values: ${col.tests.map((f) => `${listName(f.test)}: ${d.own[f.test.id] ?? "none"}${unitOfTest(f.test) ? ` ${unitOfTest(f.test)}` : ""}`).join(" · ")}. A value typed here fills them all.`;
    const fillsText = (col) => col.tests.map((f) => `${listName(f.test)}: ${f.test.name}${f.scale !== 1 ? ` (× ${powerOfTen(f.scale)})` : ""}`).join("\n");
    const status = el("span", { class: "muted small", role: "status" });
    const save = el("button", { type: "button", class: "primary", disabled: true, onclick: async () => {
      status.textContent = "";
      try { const saves = equipmentSaves(group, devices); save.disabled = true; await write(saves, `${group.many} saved`); }
      catch (err) { save.disabled = false; status.textContent = err.message; status.className = "error small"; }
    } }, "Save");
    const changed = () => { let n = 0; try { n = equipmentSaves(group, devices).length; status.textContent = ""; } catch { n = 1; } save.disabled = !n; };
    const body = el("tbody");
    // A box is at least as wide as what it holds, so a long name or a nine-digit factor is never cut off: its column
    // follows, and the table scrolls inside its card if the window is too narrow for it all.
    const fit = (input, least) => { input.style.minWidth = `${Math.max(least, Math.ceil(String(input.value).length * 1.1) + 1)}ch`; return input; };
    const draw = () => body.replaceChildren(...devices.map((d, i) => el("tr", {},
      el("td", {}, fit(el("input", { type: "text", value: d.name, disabled: !editable, "aria-label": `${group.one} ${i + 1}: name`, placeholder: "Model / serial",
        oninput: (e) => { d.name = e.target.value; fit(e.target, 12); changed(); } }), 12)),
      group.columns.map((col) => el("td", {}, fit(el("input", { type: "text", inputmode: "decimal", value: d.values[col.key] ?? "", disabled: !editable,
        placeholder: d.differs?.[col.key] ? "differs" : "—", title: d.differs?.[col.key] ? heldText(col, d) : null,
        "aria-label": `${d.name || `${group.one} ${i + 1}`}: ${col.label}`,
        oninput: (e) => { const typed = e.target.value.trim(); d.values[col.key] = typed === "" ? null : Number(typed); (d.differs ||= {})[col.key] = false;
          e.target.placeholder = "—"; e.target.removeAttribute("title"); fit(e.target, 5); changed(); } }), 5))),
      el("td", { class: "right" }, editable ? el("button", { type: "button", class: "icon-btn", title: `Remove ${d.name || "this device"}`, "aria-label": `Remove ${d.name || "this device"}`,
        onclick: () => { devices.splice(i, 1); draw(); changed(); } }, "✕") : null))));
    draw();
    changed();   // lists that do not offer the same devices yet: Save brings them level
    const used = group.selections.map((s) => `${listName(s)}: ${s.name}`);
    const card = el("section", { class: "card equipment-card", "aria-label": group.many },
      el("div", { class: "row" }, el("h2", {}, group.many), el("span", { class: "spacer" }),
        editable && group.selections.length ? el("button", { type: "button", class: "small", onclick: () => { devices.push({ name: "", values: {}, own: {}, differs: {} }); draw(); changed(); body.lastChild.querySelector("input").focus(); } }, `＋ ${group.one}`) : null,
        editable ? el("button", { type: "button", class: "small", onclick: () => connectEquipmentDialog(group, listed, queues.filter((q) => q.active), write) }, "Connect a QA List…") : null),
      group.sample ? el("p", { class: "muted" }, "Sample devices and placeholder values. Replace them with your own.") : null,
      !group.selections.length ? el("p", { class: "muted" }, `No QA list chooses ${group.kind === "electrometer" ? "an" : "a"} ${group.one.toLowerCase()} yet.`)
        : el("div", { class: "table-wrap" }, el("table", { class: "equipment-table" },
            // A column per quantity; the lists it fills are named on hover.
            el("thead", {}, el("tr", {}, el("th", { scope: "col" }, group.one), group.columns.map((col) => el("th", { scope: "col", title: fillsText(col) }, col.label)), el("th", {}))),
            body)),
      group.selections.length && !devices.length ? el("p", { class: "muted" }, `No ${group.many.toLowerCase()} yet.`) : null,
      used.length ? el("p", { class: "muted small" }, `Chosen on: ${used.join(" · ")}`) : null,
      editable && group.selections.length ? el("div", { class: "row" }, save, status) : null);
    into.append(card);
  }
  return groups;
}

// Connect a QA list to a kind of device: which of its tests names the device, and which tests after it (in the same
// category) the device fills. A test that is calculated or already filled from a device is not offered.
async function connectEquipmentDialog(group, tests, queues, write) {
  const ofList = (id) => tests.filter((t) => t.owner_queue_id === id);
  const lists = queues.filter((q) => ofList(q.id).some((t) => t.type === "text" || t.type === "choice"));
  const list = select("queue_id", [["", "Choose the QA list…"], ...lists.map((q) => [q.id, q.name])], "", { "aria-label": "QA list" });
  const pick = select("selection", [["", "Choose the list first"]], "", { "aria-label": `Test that names the ${group.one.toLowerCase()}`, disabled: true });
  const boxes = el("div", { class: "equipment-filled" });
  let ordered = [];
  const offer = () => {
    const selection = ordered.find((t) => String(t.id) === pick.value);
    const after = selection ? ordered.slice(ordered.indexOf(selection) + 1).filter((t) => t.type === "numeric" && (t.category || "") === (selection.category || "")
      && !/\[(?:calc|derived): /.test(t.description || "")) : [];
    boxes.replaceChildren(...(after.length ? after.map((t) => el("label", { class: "check" }, el("input", { type: "checkbox", name: `fill-${t.id}` }), t.name))
      : [el("p", { class: "muted" }, selection ? "No typed number follows it in its category." : "")]));
  };
  list.addEventListener("change", async () => {
    pick.disabled = true; boxes.replaceChildren();
    if (!list.value) return;
    const items = (await api("GET", `/api/queues/${list.value}`)).items.slice().sort((a, b) => a.position - b.position);
    const byId = new Map(tests.map((t) => [t.id, t]));
    ordered = items.map((i) => byId.get(i.test_id)).filter(Boolean);
    const candidates = ordered.filter((t) => (t.type === "text" || t.type === "choice") && !deviceKindOf(t) && !/\[(?:direction|auto): /.test(t.description || ""));
    pick.replaceChildren(...[["", candidates.length ? "Choose the test…" : "No text or multiple-choice test in this list"], ...candidates.map((t) => [t.id, t.name])]
      .map(([v, label]) => el("option", { value: v }, label)));
    pick.disabled = !candidates.length;
  });
  pick.addEventListener("change", offer);
  modal(`Connect a QA List: ${group.many}`, el("div", {},
    el("p", { class: "muted" }, `Its test that names the ${group.one.toLowerCase()} becomes a choice from this page, and the tests you tick are filled from the ${group.one.toLowerCase()} chosen. They stop being typed on the QA form.`),
    field("QA List", list), field(`Test That Names the ${group.one}`, pick), el("strong", {}, "Filled From It"), boxes),
    async (data) => {
      const selection = ordered.find((t) => String(t.id) === pick.value);
      if (!selection) throw new Error("Choose the QA list and its test.");
      const filled = ordered.filter((t) => data[`fill-${t.id}`]);
      await write(equipmentConnection(group, selection, filled), "QA list connected");
    }, "Connect");
}

// Browser-only build: the whole database can live in a file the user picks (a shared drive, say).
function databaseLocationCard() {
  const body = el("div", {}, "…");
  const card = el("div", { class: "card" }, body);
  const refresh = async () => {
    const info = await api("GET", "/api/dbfile");
    const choose = el("button", { class: "primary", onclick: async () => {
      try {
        const name = await window.localDbFile.choose();
        if (name) { toast(`Database saved to ${name}`); route(); }
      } catch (err) {
        if (err.name !== "AbortError") toast(err.message, true);
      }
    } }, info.name ? "Choose a different file…" : "Choose where to save the database…");
    const rows = [];
    if (!info.supported) rows.push(el("p", { class: "muted" }, "Choosing a file needs Chrome or Edge. In this browser the data stays in browser storage; use Backup below."));
    else if (!info.name) rows.push(el("p", { class: "muted" }, "Data is stored only in this browser. Choose a file (for example on the shared drive) and every change is written there too; the page loads from that file when it opens."), el("div", { class: "row" }, choose));
    else {
      rows.push(el("p", {}, el("strong", {}, info.name), info.permission === "granted" ? el("span", { class: "muted" }, " · connected: every change is written to this file.")
        : el("span", { class: "error" }, " · not connected: changes stay in this browser until you reconnect.")));
      rows.push(el("div", { class: "row" },
        info.permission !== "granted" ? el("button", { class: "primary", onclick: async () => {
          const p = await window.localDbFile.reconnect();
          toast(p === "granted" ? "Database file reconnected" : "Access was not granted", p !== "granted");
          route();
        } }, "Reconnect") : null,
        choose,
        el("button", { class: "link", onclick: async () => { await window.localDbFile.clear(); toast("Using browser storage only"); route(); } }, "Stop using this file")));
    }
    body.replaceChildren(...rows);
  };
  refresh().catch((err) => body.replaceChildren(el("span", { class: "error" }, err.message)));
  return card;
}

// Admin (server build): switch the portal to another database file, e.g. one on the shared drive.
function dbSwitchForm(current) {
  const input = el("input", { placeholder: "e.g. U:\Physics\QA\portal.db", value: "" });
  const go = el("button", { class: "primary", onclick: async () => {
    const path = input.value.trim();
    if (!path) return toast("Enter the full path of a .db file.", true);
    if (!confirm(`Switch the portal from
${current}
to
${path}?

Everyone will need to sign in again. If the file does not exist yet, an empty database is created and your admin account is copied into it. The current database is not changed or deleted.`)) return;
    try {
      const r = await api("POST", "/api/dbswitch", { path });
      toast(`Now using ${r.path}. Please sign in again.`);
      state.user = null;
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      toast(err.message, true);
    }
  } }, "Switch database");
  return el("div", {}, el("label", {}, "Use a different database file"), el("div", { class: "row nowrap" }, input, go),
    el("p", { class: "muted small" }, "The choice is remembered when the portal restarts (unless it is started with --db or PROTON_QA_DB)."));
}

// Shown on Today when a database file is set but this page may not read it yet (after a restart, say).
async function databaseBanner() {
  if (!window.localApi) return null;
  const info = await api("GET", "/api/dbfile").catch(() => null);
  if (!info || !info.name || info.permission === "granted") return null;
  return el("div", { class: "card warn-card row" },
    el("span", {}, `The database file ${info.name} is not connected, so anything you record now stays only in this browser.`),
    el("button", { class: "primary", onclick: async () => {
      const p = await window.localDbFile.reconnect();
      toast(p === "granted" ? "Database file reconnected" : "Access was not granted", p !== "granted");
      route();
    } }, "Reconnect"));
}

// ---------------------------------------------------------------------------
// Machines and their scheduled queues
// ---------------------------------------------------------------------------

async function deleteMachine(machine) {
  if (!confirm(`Delete ${machine.name} and its schedules? Shared QA templates stay. Machines with recorded results must be retired instead.`)) return;
  try { await api("POST", `/api/machines/${machine.id}/delete`, {}); toast("Machine deleted"); location.hash = "#/machines"; route(); }
  catch (err) { toast(err.message, true); }
}
async function retireMachine(machine) {
  try { await api("PUT", `/api/machines/${machine.id}`, { ...machine, active: !machine.active }); toast(machine.active ? "Machine retired; history preserved" : "Machine restored"); route(); }
  catch (err) { toast(err.message, true); }
}

function machineForm(machine) {
  machine = machine || { active: 1 };
  return el("div", { class: "form-grid" },
    field("Name", el("input", { name: "name", value: machine.name || "", required: true, placeholder: "e.g. G1" })),
    field("Type", el("input", { name: "kind", value: machine.kind || "", placeholder: "e.g. Gantry, PBS" })),
    field("Location", el("input", { name: "location", value: machine.location || "" })),
    field("Notes", el("textarea", { name: "notes" }, machine.notes || ""), "wide"),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "active", checked: !!machine.active }), "Active"));
}

// Machines: create machines and decide which QA lists each one runs, and how often. Same layout as Perform QA.
async function addListDialog(machine, assigned) {
  const all = await api("GET", "/api/queues");
  const offered = all.filter((q) => q.active && !assigned.some((a) => a.queue_id === q.id));
  if (!offered.length) return toast("Every QA list is already on this machine. Make a new one under Setup QA.", true);
  const sameKind = offered.find((t) => (t.name || "").toLowerCase().includes((machine.kind || "~").toLowerCase()));
  const pick = el("div", { class: "form-grid" },
    field("QA list", select("queue_id", offered.map((q) => [q.id, q.name]), (sameKind || offered[0]).id), "wide"),
    scheduleForm(null));
  modal(`Add a QA list to ${machine.name}`, pick, async (data, form) => {
    await api("POST", "/api/assignments", { ...scheduleData(data, form), machine_id: machine.id, queue_id: Number(data.queue_id) });
    toast("QA list added");
    route();
  }, "Add");
}

async function renderMachines() {
  const editable = can("configure");
  page("Machines", "Each machine and the QA lists it runs.", editable ? [el("button", {
    class: "primary",
    onclick: () => modal("Add machine", machineForm(), async (data) => {
      await api("POST", "/api/machines", data);
      toast("Machine added");
      route();
    }),
  }, "Add machine")] : []);
  const [machines, all, queueList] = await apiBatch(["/api/machines", "/api/assignments", "/api/queues"]);
  const assignments = Object.fromEntries(machines.map((m) => [m.id, machineSchedules(all, m.id)]));
  const queues = Object.fromEntries(queueList.map((q) => [q.id, q]));
  const active = machines.filter((m) => m.active);
  const scheduled = active.reduce((n, m) => n + assignments[m.id].filter((a) => a.active).length, 0);
  app.append(el("p", { class: "lead" }, `${active.length} machines · ${scheduled} scheduled QA ${scheduled === 1 ? "list" : "lists"}.`));
  if (!machines.length) return app.append(el("div", { class: "card empty" }, "No machines yet."));

  // Proton, then Photon (then any retired machines), all at the same width.
  for (const group of [...MODALITIES, "Retired"]) {
    const list = machines.filter((m) => (m.active ? modalityOf(m.kind) : "Retired") === group)
      .sort((a, b) => kindRank(a.kind) - kindRank(b.kind) || a.name.localeCompare(b.name));
    if (!list.length) continue;
    const rows = list.flatMap((machine) => {
      const mine = assignments[machine.id].filter((a) => (queues[a.queue_id] || {}).active !== 0);  // archived lists stay hidden
      const head = el("tr", { class: "machine-row" },
        el("td", { colspan: 4 }, el("strong", {}, machineLabel(machine.name)), el("span", { class: "muted small" }, ` · ${[machine.kind, machine.location].filter(Boolean).join(" · ")}`),
          machine.active ? null : [" ", chip("", "Retired")]),
        el("td", { class: "right" }, editable ? el("div", { class: "row nowrap end" },
          el("button", { class: "small", onclick: () => addListDialog(machine, mine) }, "Add a QA list"),
          el("button", { class: "small", onclick: () => modal(`Edit ${machine.name}`, machineForm(machine), async (data) => {
            await api("PUT", `/api/machines/${machine.id}`, data);
            toast("Machine saved");
            route();
          }) }, "Edit machine"),
          el("button", { class: "small", onclick: () => retireMachine(machine) }, machine.active ? "Retire" : "Restore"),
          el("button", { class: "small danger", onclick: () => deleteMachine(machine) }, "Delete")) : null));
      const lines = mine.length ? mine.map((a) => {
        const q = queues[a.queue_id] || {};
        return el("tr", { class: a.active ? "" : "muted" },
          el("td", { class: "indent" }, a.queue_name),
          el("td", {}, a.schedule),
          el("td", { title: scheduleStatus(a) }, chip(a.active ? a.state : "", a.active ? statusWords(a) : "Paused")),   // a word or two; the whole on hover
          el("td", { class: "num" }, q.item_count ?? ""),
          el("td", { class: "right" }, el("div", { class: "row nowrap end" },
            el("a", { class: "button small", href: `#/queues/${a.queue_id}` }, editable ? "Edit tests" : "Tests"),
            editable ? el("a", { class: "button small", href: `#/assignments/${a.id}/limits` }, "Limits") : null,
            editable ? el("button", { class: "small", onclick: () => modal(`${a.queue_name}: schedule`, scheduleForm(a), async (d, form) => {
              await api("PUT", `/api/assignments/${a.id}`, scheduleData(d, form));
              toast("Schedule saved");
              route();
            }) }, "Schedule") : null,
            editable ? el("button", { class: "small", onclick: () => importSphinxDialog(a) }, "Import") : null)));
      }) : [el("tr", {}, el("td", { class: "indent muted", colspan: 5 }, "No QA lists yet."))];
      return [head, ...lines];
    });
    app.append(modalityHead(group, `${list.length} ${list.length === 1 ? "machine" : "machines"}`),
      fixedTable([["QA list", "28%"], ["Schedule", "17%"], ["Status", "14%"], ["#Tests", "7%"], ["", "34%"]], rows));
  }
}

function scheduleForm(assignment, queues) {
  const a = assignment || { frequency: "daily", weekdays: "0,1,2,3,4", start_date: today(), active: 1 };
  const chosen = new Set(String(a.weekdays || "").split(",").filter(Boolean).map(Number));
  const weekdayBox = field("Days", el("div", { class: "weekdays" }, WEEKDAYS.map((d, i) =>
    el("label", { class: "check" }, el("input", { type: "checkbox", "data-day": i, checked: chosen.has(i) }), d))), "wide");
  const intervalBox = field("Every (days)", el("input", { name: "interval_days", type: "number", min: 1, step: 1, value: a.interval_days || "" }));
  const freq = select("frequency", Object.entries(FREQ_LABEL), a.frequency);
  const sync = () => {
    weekdayBox.hidden = freq.value !== "daily";
    intervalBox.hidden = freq.value !== "custom";
  };
  freq.addEventListener("change", sync);
  sync();
  return el("div", { class: "form-grid" },
    queues ? field("QA queue", select("queue_id", [["", "Choose a queue"], ...queues.map((q) => [q.id, q.name])], "", { required: true }), "wide") : null,
    field("Frequency", freq),
    intervalBox,
    field("Start date", el("input", { type: "date", name: "start_date", value: a.start_date, required: true })),
    weekdayBox,
    importFolderField(a),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "active", checked: !!a.active }), "Active"));
}

// Where this list's export files (Sphinx, DQA3, ...) appear, so the Perform page can offer them without a file dialog.
// Without browser folders (browserFolders()) it is a typed path that the scheduled import reads instead, typed on a
// saved list only: "Schedule on machines" creates several lists at once, and each needs a folder of its own.
function importFolderField(a) {
  if (!a.id && !browserFolders()) return field("Default import folder", el("span", { class: "muted small" }, "Save this list first, then type its folder under Change schedule or in Data Administration."), "wide");
  if (!window.localApi || !browserFolders()) {
    const input = el("input", { name: "import_folder", value: a.import_folder || "", placeholder: "e.g. G:\\My Drive\\ProtonDaily\\G1 Sphinx" });
    return field("Default import folder", browserFolders() ? input : [input, el("div", { class: "muted small" }, "The scheduled import on a UFHPTI computer reads this folder.")], "wide");
  }
  // Browser-only build: the folder is chosen with the browser's folder picker and remembered on this computer.
  const label = el("span", { class: "muted small" }, a.import_folder ? `Folder: ${a.import_folder}` : "No folder chosen.");
  if (!a.id) return field("Default import folder", el("div", {}, el("span", { class: "muted small" }, "Save this list first, then choose its folder under Change schedule.")), "wide");
  if (!("showDirectoryPicker" in window)) return field("Default import folder", el("div", {}, label, el("div", { class: "muted small" }, "Choosing a folder needs Chrome or Edge.")), "wide");
  const choose = el("button", { type: "button", onclick: async () => {
    try {
      const name = await window.localFolders.choose(a.id);
      label.textContent = `Folder: ${name}`;
      window.dispatchEvent(new CustomEvent("import-folder-changed", { detail: a.id }));
      toast("Folder remembered. Scanning new files…");
    } catch (err) {
      if (err.name !== "AbortError") toast(err.message, true);
    }
  } }, "Choose folder…");
  const clear = el("button", { type: "button", class: "link small", onclick: async () => {
    await window.localFolders.clear(a.id);
    label.textContent = "No folder chosen.";
  } }, "Clear");
  return field("Default import folder", el("div", { class: "row" }, choose, clear, label), "wide");
}

// The files waiting in a list's default folder, newest first, each with a button that loads it into the form.
// Perform: the newest export not yet recorded is read in from the list's folder on its own; this is the one line that says so.
function autoReadLine(assignmentId, onPick, dateInput, previewBuilder=null) {
  const line=el('div',{class:'muted small auto-read'},'Checking the import folder…');
  const loaded=new Set(), previews=new Map();let busy=false;
  const scan=async()=>{
    if(busy || !line.isConnected)return;busy=true;
    const selectedDate=dateInput.value;
    try {
      const r=await api('GET',`/api/assignments/${assignmentId}/files`);
      if(r.permission && r.permission!=='granted') {
        line.replaceChildren(el('span',{},r.permission==='none'?'Choose an import folder in the schedule.':'Folder access needs permission. '),r.permission==='none'?null:el('button',{onclick:async()=>{await window.localFolders.request(assignmentId);scan();}},'Allow access'));return;
      }
      let problems=[];
      for(const file of r.files.filter(f=>!f.run_id)) {
        const key=selectedDate+'|'+file.path+'|'+file.modified+'|'+file.size;
        if(loaded.has(key))return;
        try {
          const cacheKey=file.path+'|'+file.modified+'|'+file.size;
          let cached=previews.get(cacheKey);
          if(!cached){const upload=await api('GET',`/api/assignments/${assignmentId}/file?path=${encodeURIComponent(file.path)}`);const preview=previewBuilder?await previewBuilder(upload):await api('POST',`/api/assignments/${assignmentId}/sphinx/preview`,{file:upload});cached={upload,preview};if(previews.size>=200)previews.clear();previews.set(cacheKey,cached);}
          const {upload,preview}=cached;
          if(dateInput.value!==selectedDate || !line.isConnected)return;
          if(preview.qa_date!==selectedDate || !preview.matched.length || preview.duplicate_run)continue;
          const applied=await onPick(upload,preview,true);
          loaded.add(key);
          line.textContent=applied ? `Filled from ${file.name} for ${selectedDate}. No upload needed.` : `Report ready: ${file.name}. Existing measurements were kept.`;
          return;
        } catch(err){problems.push(file.name+': '+err.message);}
      }
      line.textContent=`No matching unrecorded report for ${selectedDate}. This folder is checked automatically.`;
      if(problems.length)line.append(el('details',{},el('summary',{},'Files that could not be read'),problems.map(t=>el('div',{},t))));
    }catch(err){line.textContent=err.message;}finally{busy=false;}
  };
  dateInput.addEventListener('change',()=>{loaded.clear();scan();});
  const timer=setInterval(()=>{if(!line.isConnected)clearInterval(timer);else scan();},30000);
  setTimeout(scan,0);
  return line;
}

function scheduleData(data, form) {
  data.weekdays = [...form.querySelectorAll("[data-day]")].filter((n) => n.checked).map((n) => Number(n.dataset.day));
  return data;
}

async function renderMachine(id) {
  const [machines, assignments] = await Promise.all([api("GET", "/api/machines"), api("GET", `/api/machines/${id}/assignments`)]);
  const machine = machines.find((m) => String(m.id) === id);
  if (!machine) throw new Error("Machine not found.");
  // The one main action, then the machine's own actions in one ⋮ menu (as on Setup QA), last so the menu opens on screen.
  const actions = [];
  if (can("configure")) {
    actions.push(el("button", { class: "primary", onclick: async () => {
      const all = await api("GET", "/api/queues");
      const offered = all.filter((q) => q.active && !assignments.some((a) => a.queue_id === q.id));
      if (!offered.length) return toast("Every QA list is already on this machine. Make a new one under Setup QA.", true);
      const pick = el("div", { class: "form-grid" },
        field("QA list", select("queue_id", offered.map((q) => [q.id, q.name]), offered[0].id), "wide"),
        scheduleForm(null));
      modal(`Schedule a QA list on ${machine.name}`, pick, async (data, form) => {
        await api("POST", "/api/assignments", { ...scheduleData(data, form), machine_id: Number(id), queue_id: Number(data.queue_id) });
        toast("QA list scheduled");
        route();
      }, "Schedule");
    } }, "Schedule a QA list"));
    actions.push(el("details", { class: "more" }, el("summary", { class: "icon-action", title: "More actions", "aria-label": "More actions" }, "⋮"),
      el("div", { class: "menu" },
        el("button", { class: "link", onclick: () => modal(`Edit ${machine.name}`, machineForm(machine), async (data) => {
          await api("PUT", `/api/machines/${id}`, data);
          toast("Machine saved");
          route();
        }) }, "Edit machine"),
        el("button", { class: "link", onclick: () => retireMachine(machine) }, machine.active ? "Retire machine" : "Restore machine"),
        el("button", { class: "link danger", onclick: () => deleteMachine(machine) }, "Delete machine"))));
  }
  page(machine.name, [machine.kind, machine.location, machine.active ? null : "Retired"].filter(Boolean).join(" · "), actions);
  if (machine.notes) app.append(el("p", { class: "muted" }, machine.notes));
  // The lists as the Dashboard and Perform QA show them: daily first, then by name; a therapist's without monthly lists.
  const lists = assignments.filter((a) => activeRole() !== "therapist" || a.frequency !== "monthly").sort(scheduleOrder);
  if (!lists.length) {
    app.append(el("div", { class: "card empty" }, "Nothing scheduled."));
    return;
  }
  app.append(el("div", { class: "stack" }, lists.map((a) => {
    const status = scheduleStatus(a);
    const more = can("configure") ? el("details", { class: "more" }, el("summary", { class: "icon-action", title: "More actions", "aria-label": `More actions for ${a.queue_name}` }, "⋮"),
      el("div", { class: "menu" },
        el("button", { class: "link", onclick: () => modal(`${a.queue_name}: schedule`, scheduleForm(a), async (data, form) => {
          await api("PUT", `/api/assignments/${a.id}`, scheduleData(data, form));
          toast("Schedule saved");
          route();
        }) }, "Change schedule"),
        el("a", { href: `#/assignments/${a.id}/limits` }, "Values for this machine"),
        el("button", { class: "link", onclick: () => importSphinxDialog(a) }, "Import past Sphinx files"))) : null;
    // A green ▶ before every list (as on Perform QA and the Dashboard), not a Start button on due lists only.
    return el("div", { class: "card list-row" },
      el("div", { class: "list-line" },
        a.active && can("perform") ? el("a", { class: "start-dot", href: `#/perform/${a.id}`, title: `Start ${a.queue_name}`, "aria-label": `Start ${a.queue_name}` }, "▶") : null,
        el("div", {}, el("strong", {}, a.queue_name), el("div", { class: "muted small" }, a.schedule))),
      chip(a.active ? a.state : "", status),
      el("div", { class: "row" },
        el("a", { class: "button", href: `#/runs?machine_id=${id}&queue_id=${a.queue_id}` }, "History"),
        more));
  })));
}

async function renderLimits(assignmentId) {
  const t = await api("GET", `/api/assignments/${assignmentId}/template`);
  page(`Values for ${t.machine.name} · ${t.queue.name}`,
    "Only fill in what is different on this machine. Blank fields use the list's value, shown in grey.");
  const numeric = t.items.filter((i) => i.type === "numeric");
  if (!numeric.length) {
    app.append(el("div", { class: "card empty" }, "This list has no measured values."));
    return;
  }
  const rows = numeric.map((item) => {
    const o = item.override || {};
    const q = item.queue_limits;
    return el("tr", { "data-test": item.test_id, class: "compact" },
      el("td", {}, el("strong", {}, item.name), item.unit ? el("div", { class: "muted small" }, item.unit) : null),
      el("td", {}, el("input", { name: "expected", type: "number", step: "any", value: o.expected ?? "", placeholder: fmt(q.expected) })),
      el("td", {}, el("input", { name: "warn", type: "number", step: "any", min: 0, value: o.warn ?? "", placeholder: fmt(q.warn) })),
      el("td", {}, el("input", { name: "fail", type: "number", step: "any", min: 0, value: o.fail ?? "", placeholder: fmt(q.fail) })),
      el("td", {}, select("tol_mode", [["absolute", "Absolute"], ["percent", "Percent"]], o.tol_mode || q.tol_mode || "absolute")));
  });
  app.append(table(["Test", "Baseline", "Warning ±", "Action ±", "Limits are"], rows));
  const error = el("p", { class: "error" });
  // Back (and after Save) to where this page was opened from: Setup QA, the machine page or the list editor; opened on
  // its own (a bookmark, a link from elsewhere), Setup QA.
  const back = () => { if (history.state?.gatorqaFrom) history.back(); else location.hash = "#/setup"; };
  app.append(error, el("div", { class: "row" },
    el("a", { class: "button", href: "#/setup", onclick: (e) => { e.preventDefault(); back(); } }, "Back"),
    el("button", { class: "primary", onclick: async () => {
      error.textContent = "";
      const overrides = rows.map((row) => {
        const data = { test_id: Number(row.dataset.test) };
        row.querySelectorAll("[name]").forEach((n) => (data[n.name] = n.value));
        return data;
      });
      try {
        await api("PUT", `/api/assignments/${assignmentId}/overrides`, { overrides });
        toast("Limits saved");
        back();
      } catch (err) {
        error.textContent = err.message;
      }
    } }, "Save limits")));
}

// ---------------------------------------------------------------------------
// Performing a QA list
// ---------------------------------------------------------------------------

function passFailInput(name, withWarning, yesNo) {
  // A hidden value plus big buttons: one tap instead of opening a dropdown.
  // Pass / Fail for boolean tests; Pass / Warning / Fail for status tests (as on a RadMachine checklist).
  const value = el("input", { type: "hidden" });
  const buttons = [];
  const pick = (v) => () => {
    value.value = value.value === v ? "" : v;
    for (const b of buttons) b.classList.toggle("on", value.value === b.dataset.value);
    value.dispatchEvent(new Event("input"));
  };
  // Checks copied from RadMachine read Yes / No (Yes = pass); their unit is set to "Yes/No".
  const choices = withWarning ? [["pass", "Pass"], ["warn", "Warning"], ["fail", "Fail"]] : yesNo ? [["pass", "Yes"], ["fail", "No"]] : [["pass", "Pass"], ["fail", "Fail"]];
  for (const [v, label] of choices) {
    buttons.push(el("button", { type: "button", class: `seg ${v}`, "data-value": v, "aria-label": `${name}: ${label.toLowerCase()}`, onclick: pick(v) }, label));
  }
  return { value, control: el("div", { class: "segmented" }, ...buttons, value) };
}

// Directions are shown with the test, numbered as in the template (1.01, 2.04, ...).
const TEMPLATE_NUMBER = /^Template (\d+)\.(\d+[a-z]?)\.\s*/;
// Lists copied from RadMachine keep its own section names: "Template 1.04. [Section: PBS DailyQA GTR5 - Sphinx] ...".
const SECTION_NAME = /\[Section: ([^\]]+)\]\s*/;
const MARKER = /\[(auto|calc): ((?:[^\[\]]|\[[^\]]*\])+)\]\s*/;
const DEFAULT_MARK = /\[default: ([^\]]+)\]\s*/;         // "[default: Therapist]": the value a text field starts with   // the rule may itself contain "[mm]"         // "[auto: user]" / "[calc: 3d-offset]": the Perform page does it
// "[row: with above]" (Setup QA: "Same row as the test above"): the test is drawn on the row of the test above it, on the
// QA form and a saved run, and has no number of its own (blockNumbers). The first test of a list or section ignores it.
const ROW_MARK = /\[row: with above\]/;
// A direction (Setup QA: Result Type "Direction: …") is not a test but an instruction, shown behind an ⓘ on the QA form:
//   "[direction: next]"     for the test below it: behind that test's ⓘ, or its group's (X / Y / Z, per energy). Several
//                           directions in a row above one test are its steps, in the list's order;
//   "[direction: section]"  for its section: listed behind the ⓘ beside the section's title. A direction for the test
//                           below with no test below it in its section is listed there too.
// Nothing is entered or recorded for one, and it has no number (blockNumbers). It is kept as a Text item, which records
// nothing while it has no answer, so saving and judging a run are as before. Only a Text item is ever a direction: a
// test of another type that somehow carries the tag is still drawn and answered, since a run would hold a blank result
// for it.
const DIRECTION_MARK = /\[direction: (section|next)\]/;
const directionKind = (item) => (item && item.type === "text" ? (DIRECTION_MARK.exec(item.description || "") || [])[1] || null : null);
const isDirection = (item) => !!directionKind(item);
const directionType = (item) => ({ section: "direction", next: "direction_next" })[directionKind(item)] || null;   // as a Result Type
const typeLabel = (t) => TYPE_LABELS[directionType(t) || t.type];
const sectionNameOf = (item) => { const m = SECTION_NAME.exec(item.description || ""); return m ? m[1] : null; };
function infoDisclosure(content,label='Test information',open=false) {
  return el('details',{class:'qa-info',open},el('summary',{title:label,'aria-label':label},el('span',{'aria-hidden':'true'},'i')),el('div',{class:'qa-info-content'},content));
}

// Details in a box that opens on a click, so the page itself stays short: directions, a calculation, the protocol.
// `words`: a button that reads as those words rather than the round ⓘ.
function infoPopup(content,label='Calculation details',words=null,heading=null) {
  return el('button',{type:'button',class:words?'qa-info-words':'qa-calculation-info',title:label,'aria-label':words?null:label,'aria-haspopup':'dialog',onclick:()=>{
    const dialog=el('dialog',{class:'calculation-dialog'},el('h2',{},heading||label),content,el('button',{type:'button',onclick:()=>dialog.close()},'Close'));
    dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  }},words||'ⓘ');
}
// A saved run's note behind a pencil, as on the QA form: the note shows on hover, and in full in a box on a click.
function noteButton(text) {
  const button=infoPopup(el('p',{class:'pre'},text),'Note');
  button.className='icon-btn note-btn has-note';button.textContent='✎';button.title=text;button.setAttribute('aria-label',`Note: ${text}`);
  return button;
}
// Steps of the PBS daily list whose name is the whole instruction: the QA form and a saved run show this short label,
// and the instruction itself, word for word, opens from the ⓘ beside it (testDetailsButton) and shows on hover. Display
// only: the test keeps its name everywhere else (Setup QA, Machine Trends, the PDF report, files). A renamed test simply
// shows its new name. Draft labels for physicist review.
const QA_STEP_LABELS = {
  "Please connect the power cord and the chamber cable to the electrometer (DOSE-X) in the control room, then turn on the electrometer.": "Connect and turn on the electrometer (DOSE-X)",
  "Please log in to the 'MOSAIQ2' computer and launch the myQA software.": "Launch myQA on MOSAIQ2",
  "Please setup the Sphinx (index: H3) and move the couch BARS to the patient's right side to prevent potential collision during CBCT.": "Set up Sphinx (H3); couch bars to patient's right",
  "Please remove the range shifter to prevent collisions and beam delivery.": "Remove the range shifter",
  "Please connect the chamber cable in the treatment room.": "Connect chamber cable in treatment room",
  "Send the daily QA chart for this gantry from MOSAIQ to TCS and accept it at TCS.": "Send QA chart from MOSAIQ to TCS and accept it",
  "Use the hand pendant → Set-up to align PPS, gantry and snout automatically at the isocenter, one at a time.": "Align PPS, gantry and snout at isocenter",
  "Visually check that the room lasers align with the BB; offset must be less than 0.2 cm.": "Room lasers align with BB (offset < 0.2 cm)",
  "Visually check that the room lasers align with the BB; offset must be less than 2 mm.": "Room lasers align with BB (offset < 2 mm)",   // the wording before 2026-11-20, for a list that still carries it
  "Capture kV/kV images and align finely to the center of the BB image. Record the offset below, then move the couch to correct it.": "Capture kV/kV, align to BB center, record offset",
  "Acquire the CBCT image using a half scan in the clockwise direction.": "Acquire CBCT (half scan, clockwise)",
  "Use Auto to obtain the correction vector. Manually realign if the offset differs substantially from the reference.": "Get the correction vector with Auto",
  "In MOSAIQ, select the Daily QA field; the planned gantry angle should be 90°.": "Select the Daily QA field in MOSAIQ (gantry 90°)",
  "On the virtual hand pendant, choose Treatment → Gantry and move to 90°, or use Go to.": "Move the gantry to 90°",
  "Acquire kV/kV images and use Auto 3 to align, or manually align to the isocenter.": "Acquire kV/kV and align to isocenter",
  "Apply the recorded correction vector and move the couch.": "Apply the correction vector; move the couch",
  "Acquire another kV/kV image to verify BB alignment at the isocenter. Manually realign if needed.": "Verify BB alignment with another kV/kV",
  "Please review the isocenter position by selecting OB's DR image and apply a correction vector if necessary (if any axis exceeds 0.05 cm: x, y, or z).": "Review isocenter on OB's DR image (correct if > 0.05 cm)",
  "Go to MyQA, open your machine QA, connect Sphinx, and measure the background.": "MyQA: connect Sphinx, measure background",
};
const qaStepLabel = (item) => (item.type === "boolean" || item.type === "status") && Object.hasOwn(QA_STEP_LABELS, item.name) ? QA_STEP_LABELS[item.name] : null;
// A test's name as the QA form and a saved run show it. A step's short label carries its instruction on hover and opens
// it on a click, like the ⓘ beside it (`details`, testDetailsButton), which a phone's card does not show.
function qaTestName(item, shown, details) {
  const more = qaStepLabel(item) ? item.name : item.steps && item.steps.length ? "Directions" : null;   // a test with directions above it opens them the same way
  return more ? el("strong", { class: "qa-step-name", title: more, onclick: () => details?.click() }, shown) : el("strong", {}, shown);
}
function qaDisplayName(item) {
  if(item.category!=='HDR treatment-day QA')return qaStepLabel(item)||item.name;
  return ({
    'Emergency and operating procedures, emergency equipment, and TCS self-test':'Safety setup & TCS self-test',
    'Video system operational':'Video system', 'Intercom operational':'Intercom',
    'Survey meter operational':'Survey meter', 'Survey meter Cs-137 check source reading':'Cs-137 check reading',
    'Battery check OK':'Battery check',
    'Source air kerma strength and proper decay verification':'Source strength & decay',
    'Source air kerma strength — TCS Sk':'TCS Sk',
    'Source air kerma strength — decay table Sk':'Decay-table Sk',
    'Source air kerma strength — difference':'Source strength difference',
    'Position verification — console distance':'Position — console',
    'Position verification — ruler reading':'Position — ruler',
    'Position verification — console minus ruler':'Position difference',
    'Emergency stop test':'Emergency stop', 'Console stop test':'Console stop',
    'Catheter misconnect test':'Catheter misconnect', 'Catheter misconnect — channel':'Catheter channel',
    'Door open test':'Door interlock', 'Radiation monitor test':'Radiation monitor',
    'Dwell time test':'Dwell time check', 'Dwell time — set time':'Dwell time — set',
    'Dwell time — measured time':'Dwell time — measured', 'Dwell time — difference':'Dwell time difference',
    'Radiation warning light test':'Radiation warning light', 'Position indicator light test':'Position indicator light'
  })[item.name]||item.name;
}
// ── The QA table's columns ──────────────────────────────────────────────────────────────────────────────────────────
// The QA form and a saved run draw the same table, and its columns are defined once, here: the headings, the order of a
// row's cells, the widths and the Columns box all read this list. # and Test stay first. A person may hide any column
// but #, Test, Measured and Result, and put the others in any order. The choice is kept in this browser, per person and
// per page: "perform" is the QA form, where History starts hidden; "review" is a saved run. Widths are in px (Test takes
// the room that is left; History's grows with the dates shown). A test is one line of the table, as on the monthly
// worksheet (Brook, 2026-11-26: "take inspiration on how tabular that is"): its limits are in columns of their own,
// "Warning ±" and "Action ±", not on a line under its name; that line shows again only while both columns are hidden.
const QA_COLUMNS = [
  { key: 'n', cls: 'qa-n', title: '#', width: 64, pinned: true },
  { key: 'test', cls: 'qa-label', title: 'Test', width: 0, pinned: true },
  { key: 'baseline', cls: 'qa-baseline', title: 'Baseline', width: 124 },
  { key: 'measured', cls: 'qa-measured', title: 'Measured', width: 148, always: true },
  { key: 'unit', cls: 'qa-unit', title: 'Unit', width: 70 },
  { key: 'warn', cls: 'qa-warn', title: 'Warning ±', width: 140 },
  { key: 'action', cls: 'qa-action', title: 'Action ±', width: 124 },
  { key: 'result', cls: 'qa-result', title: 'Result', width: 300, always: true },   // fits "WARNING (Δ −12.35 mm)" on one line at the form's 22 px
  // A test's directions as a column (Brook, 2026-11-30: "allow the directions to be a column, but default to not choosing it").
  { key: 'directions', cls: 'qa-directions', title: 'Directions', width: 280 },
  { key: 'history', cls: 'history-cell', title: 'History', width: 112 },
  { key: 'comment', cls: 'qa-comment', title: 'Comment', label: 'Note', width: 72 },
  { key: 'trends', cls: 'qa-trends', title: 'Trends', label: 'Trend', width: 80 },
];
const QA_COLUMNS_HIDDEN = { perform: ['history', 'directions'], review: ['directions'] };   // the columns a page starts without
const QA_COLUMNS_NEW = ['directions'];   // added after people kept a choice: still off for them until they choose it
const QA_COLUMNS_KEY = 'gatorqa-columns-v1';
const QA_SHARED_COLUMNS = ['test', 'baseline', 'measured', 'unit', 'warn', 'action', 'result'];   // what a shared row's one cell covers (sharedCell)
const QA_LIMIT_COLUMNS = ['warn', 'action'];
const qaColumnMemory = {};   // this visit's choices, so one still applies where the browser keeps nothing (a private window)
function qaColumnChoice(view) {
  const who = `${state.user?.id ?? ''}`, here = `${who}|${view}`;
  if (here in qaColumnMemory) return qaColumnMemory[here];
  try { const mine = (JSON.parse(localStorage.getItem(QA_COLUMNS_KEY) || '{}') || {})[who]?.[view]; return mine && typeof mine === 'object' ? mine : null; }
  catch { return null; }
}
function saveQaColumnChoice(view, choice) {   // null: back to the page's own columns
  const who = `${state.user?.id ?? ''}`;
  qaColumnMemory[`${who}|${view}`] = choice;
  try {
    const all = JSON.parse(localStorage.getItem(QA_COLUMNS_KEY) || '{}') || {};
    all[who] = { ...(all[who] || {}) };
    if (choice) all[who][view] = choice; else delete all[who][view];
    localStorage.setItem(QA_COLUMNS_KEY, JSON.stringify(all));
  } catch { /* kept for this visit only */ }
}
// A QA table's columns in the person's order: `all` (each with its label and `off` when hidden) and `shown`.
// `sharedRows`: the table has a row whose tests share one cell; the columns that cell covers then stay side by side,
// in the person's order, ahead of the others, so every row still sits under its headings.
function qaColumns(view = 'perform', sharedRows = false) {
  const choice = qaColumnChoice(view), movable = QA_COLUMNS.filter((c) => !c.pinned);
  const picked = (Array.isArray(choice?.order) ? choice.order : []).map((key) => movable.find((c) => c.key === key)).filter(Boolean);
  // A column the person's kept order does not know (one added since) goes after the column it follows here, not last.
  let order = [...new Set(picked)];
  movable.forEach((c, i) => { if (!order.includes(c)) order.splice(i ? order.indexOf(movable[i - 1]) + 1 : 0, 0, c); });
  if (sharedRows) order = [...order.filter((c) => QA_SHARED_COLUMNS.includes(c.key)), ...order.filter((c) => !QA_SHARED_COLUMNS.includes(c.key))];
  const known = Array.isArray(choice?.order) ? choice.order : [], starts = QA_COLUMNS_HIDDEN[view] || [];
  const hidden = new Set(Array.isArray(choice?.hidden) ? [...choice.hidden, ...QA_COLUMNS_NEW.filter((k) => starts.includes(k) && !known.includes(k))] : starts);
  const all = [...QA_COLUMNS.filter((c) => c.pinned), ...order].map((c) => ({ ...c, label: c.label || c.title, off: hidden.has(c.key) && !c.pinned && !c.always }));
  return { all, shown: all.filter((c) => !c.off) };
}
function qaHeaders(first='Test') {
  return QA_COLUMNS.map(c=>{const title=c.key==='test'?first:c.title;
    return el('th',{scope:'col',title,'aria-label':title,'data-col':c.key,...qaHeadingDrag(c),
      oncontextmenu:(event)=>{event.preventDefault();openQaColumnChooser(event.currentTarget.closest('table')?.dataset.qaView||'perform',{x:event.clientX,y:event.clientY});}},c.key==='test'?first:c.label||c.title);});
}
// A column's heading can be dragged left or right onto another heading: its column moves there on every table of the
// page and stays there (the choice the Column Chooser keeps). # and Test stay first; dropped on Test, a column becomes
// the first after it. A name dragged from the Column Chooser lands the same way, and is shown. The Column Chooser moves
// a column with its ← and → for anyone who cannot drag; a right-click on a heading opens it there.
function qaHeadingDrag(c) {
  if (c.key === 'n') return {};
  const viewOf = (th) => th.closest('table')?.dataset.qaView || 'perform';
  const clear = () => document.querySelectorAll('.qa-col-dragging, .qa-drop-before, .qa-drop-after').forEach((x) => x.classList.remove('qa-col-dragging', 'qa-drop-before', 'qa-drop-after'));
  const target = {
    ondragover: (event) => {
      const key = qaHeadingDrag.key;
      if (!key || key === c.key) return;
      event.preventDefault();
      const th = event.currentTarget, box = th.getBoundingClientRect(), after = !!c.pinned || event.clientX > box.left + box.width / 2;
      th.classList.toggle('qa-drop-after', after);
      th.classList.toggle('qa-drop-before', !after);
    },
    ondragleave: (event) => event.currentTarget.classList.remove('qa-drop-before', 'qa-drop-after'),
    ondrop: (event) => {
      const key = qaHeadingDrag.key;
      if (!key || key === c.key) return;
      event.preventDefault();
      const th = event.currentTarget, view = viewOf(th), after = th.classList.contains('qa-drop-after');
      qaHeadingDrag.key = null;
      clear();
      const first = qaColumns(view).all.find((x) => !x.pinned && x.key !== key);
      if (!c.pinned) moveQaColumn(view, key, c.key, after, true); else if (first) moveQaColumn(view, key, first.key, false, true);
    },
  };
  return c.pinned ? target : { draggable: 'true', ...target,
    ondragstart: (event) => { qaHeadingDrag.key = c.key; qaHeadingDrag.from = 'heading'; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', c.label || c.title); event.currentTarget.classList.add('qa-col-dragging'); },   // (Firefox starts a drag only with data set)
    ondragend: () => { qaHeadingDrag.key = null; qaHeadingDrag.from = null; clear(); } };
}
// History's dates, in a row of their own under the column names.
function qaDatesRow(slots) {
  return el('tr',{class:'hist-dates'},QA_COLUMNS.map(c=>el('th',{'data-col':c.key,class:c.key==='history'?'history-cell':null},c.key==='history'?el('span',{class:'hist-row'},slots):null)));
}
// A test's ⓘ window: its number and name as the heading (Brook, 2026-11-30: "this should say the test number"), then
// its directions as plain lines, the calculation or the reference.
function testDetailsButton(item,items,numbers) {
  const calculation=derivedExplanation(item,items,numbers);
  const directions=calculation?null:helpText(item.description,{plain:true});
  // A step whose name is its instruction shows a short label (qaDisplayName); the instruction is here, in full.
  const step=!calculation&&!!qaStepLabel(item);
  // The directions above it in the list (Setup QA: "Direction: test below") and what the test itself says are one list.
  const steps=directionsList(item.steps,calculation?[]:[step?item.name:null,directionsText(item)]);
  const reference=referenceLine([item.description]);   // the report the check comes from, last
  const body=calculation?[steps,calculation]:steps?[steps]:[step?el('p',{class:'qa-step-text'},item.name):null,directions];
  const heading=[numbers?.get?.(item.test_id),qaDisplayName(item)].filter(Boolean).join(' ');
  return calculation||directions||step||steps||reference?infoPopup(el('div',{},body,reference),calculation?'Calculation details':'Test details',null,heading):null;
}
function qaColgroup(table,shown,count=0) {
  let cols=[...table.children].find(x=>x.tagName==='COLGROUP');
  if(!cols){cols=el('colgroup');table.prepend(cols);}
  const key=shown.map(c=>c.key).join(' ')+'|'+count;
  if(cols.dataset.cols===key)return;
  cols.dataset.cols=key;
  cols.replaceChildren(...shown.map(c=>{const col=el('col',{'data-col':c.key});col.style.width=c.key==='test'?'auto':c.key==='history'?`${count?count*136+(count-1)*8+16:c.width}px`:`${c.width}px`;return col;}));
}
function fitQaTable(table) {
  requestAnimationFrame(()=>{
    if(!table?.isConnected)return;
    const wrap=table.parentElement;
    const adapt=()=>{
      const shown=qaColumns(table.dataset.qaView||'perform',!!table.querySelector('td.qa-shared-cell')).shown.filter(c=>!(fitQaTable.tight&&QA_LIMIT_COLUMNS.includes(c.key)));
      const compact=matchMedia('(max-width: 1200px)').matches;
      const maxHistory=Math.max(0,...[...table.querySelectorAll('.hist-row')].map(row=>row.children.length));
      // The test name keeps 320 px or more beside the columns shown; History then shows as many dates (up to 3) as fit.
      const fixed=shown.reduce((sum,c)=>sum+(c.key==='history'?0:c.width),0);
      const count=compact?maxHistory:Math.min(maxHistory,Math.max(1,Math.min(3,Math.floor((wrap.clientWidth-fixed-320)/144))));
      table.querySelectorAll('.hist-row').forEach(row=>[...row.children].forEach((cell,i)=>cell.hidden=i>=count));
      qaColgroup(table,shown,count);
      qaLineColumns(table,shown);
      if(!compact)qaLimitRoom();
      qaFitTestColumns();
    };
    table.qaFit=adapt;
    const observer=new ResizeObserver(adapt);qaTableObservers.add(observer);observer.observe(wrap);adapt();
  });
}
// A row of several tests lays its tests out on the table's own columns (lineGrid): the widths of the columns its one
// cell covers after Test, read from the table's headings (they differ with the window and the site), the columns it
// covers that are not shown, and a cell's own padding. Its Test part takes what is left, which is the Test column.
function qaLineColumns(table, shown) {
  if (!table.querySelector('.qa-line-grid')) return;
  const heads = table.querySelector(':scope > thead > tr.qa-col-names') || table.querySelector(':scope > thead > tr');
  const covered = shown.filter((c) => c.key !== 'test' && QA_SHARED_COLUMNS.includes(c.key));
  table.dataset.lineOff = QA_SHARED_COLUMNS.filter((k) => k !== 'test' && !covered.some((c) => c.key === k)).join(' ');
  const widths = covered.map((c) => heads?.querySelector(`:scope > th[data-col="${c.key}"]`)?.getBoundingClientRect().width || 0);
  if (!covered.length || widths.some((w) => !w)) return;   // not laid out yet (a closed section): its next fit does it
  table.style.setProperty('--qa-line-cols', `${covered.map((c, i) => `[${i ? '' : 'values '}${c.key}] ${widths[i].toFixed(2)}px`).join(' ')} [end]`);
  // (A name starts where the names of rows of their own start, and a line is as tall as such a row.)
  // (A table that holds only a row of several tests, such as an X / Y / Z group, takes a name's cell from its section.)
  // (A section of such rows alone, as Equipment: a test's cell in another section of the page, so its names start where
  // theirs do.)
  const td = table.querySelector(':scope > tbody > tr > td.qa-label') || table.closest('.card.section, .review-section')?.querySelector('.measure-table > tbody > tr > td.qa-label')
    || table.closest('#app')?.querySelector('.measure-table > tbody > tr > td.qa-label') || heads.querySelector(':scope > th[data-col="test"]');
  if (td) { const style = getComputedStyle(td); table.style.setProperty('--qa-cell-px', style.paddingLeft); table.style.setProperty('--qa-cell-py', style.paddingTop); }
}
// The Warning ± and Action ± columns give way when they would leave a test's name too little room (a narrow window,
// large type): the limits then show on the line under the name, as when the columns are hidden. Decided once for the
// page, from the real column widths of every QA table shown, so the tables stay lined up: the columns go when any
// table lacks the room and come back when every table has it. (While the tables are laid out again nothing is decided,
// so a table cannot answer back.)
function qaLimitRoom() {
  if (qaLimitRoom.busy) return;
  const width = (col) => parseFloat(getComputedStyle(col).width) || 0;
  let tight = false, seen = false;
  for (const table of document.querySelectorAll('.measure-table:not(.qa-columns-table)')) {
    const wrap = table.parentElement;
    if (!wrap || !wrap.clientWidth) continue;   // a closed table has no width to judge by
    if (!qaColumns(table.dataset.qaView || 'perform').shown.some((c) => QA_LIMIT_COLUMNS.includes(c.key))) continue;   // the person hid them
    const cols = [...table.querySelectorAll(':scope > colgroup > col')];
    const limits = cols.filter((col) => QA_LIMIT_COLUMNS.includes(col.dataset.col));
    if (limits.length) fitQaTable.limitWidth = limits.reduce((sum, col) => sum + width(col), 0);
    const others = cols.filter((col) => col.dataset.col !== 'test' && !QA_LIMIT_COLUMNS.includes(col.dataset.col)).reduce((sum, col) => sum + width(col), 0);
    seen = true;
    if (wrap.clientWidth - others - (fitQaTable.limitWidth || 232) < 16 * (parseFloat(getComputedStyle(table).fontSize) || 16)) tight = true;
  }
  if (!seen || tight === !!fitQaTable.tight) return;
  fitQaTable.tight = tight;
  qaLimitRoom.busy = true;
  try { document.querySelectorAll('.measure-table:not(.qa-columns-table)').forEach((table) => layoutQaTable(table)); } finally { qaLimitRoom.busy = false; }
}
// The Test column is as wide as its longest name, section by section (Brook, 2026-11-27: "Theres way too much white
// space after the test name label"; "more cell like"): the cells that follow sit beside the names, and the table is only
// as wide as its columns, at the left of its card. A row of several tests asks for the width that keeps it on one line.
// Never wider than the room there is; a phone's cards are not touched. Measured with the names unwrapped (app.css,
// .qa-measuring), once per frame however many tables ask.
function qaFitTestColumns() {
  if (qaFitTestColumns.pending) return;
  qaFitTestColumns.pending = true;
  requestAnimationFrame(() => {
    qaFitTestColumns.pending = false;
    if (matchMedia('(max-width: 1200px)').matches) {   // a phone's cards: nothing is left of a width fitted on a wider window
      for (const table of document.querySelectorAll('#app .measure-table')) { table.style.width = ''; table.style.minWidth = ''; const col = table.querySelector(':scope > colgroup > col[data-col="test"]'); if (col) col.style.width = 'auto'; }
      return;
    }
    const width = (col) => parseFloat(getComputedStyle(col).width) || 0;
    for (const box of document.querySelectorAll('#app .card.section')) {
      const tables = [...box.querySelectorAll('.measure-table')].filter((table) => table.parentElement && table.parentElement.clientWidth);
      if (!tables.length) continue;
      box.classList.add('qa-measuring');
      const em = parseFloat(getComputedStyle(tables[0]).fontSize) || 16;
      let need = 0, room = Infinity;
      const titled = [];   // rows of several tests under a title, with the widths of their names and their title
      const sums = new Map();
      for (const table of tables) {
        const cols = [...table.querySelectorAll(':scope > colgroup > col')], others = cols.filter((col) => col.dataset.col !== 'test');
        const all = others.reduce((sum, col) => sum + width(col), 0), shared = others.filter((col) => QA_SHARED_COLUMNS.includes(col.dataset.col)).reduce((sum, col) => sum + width(col), 0);
        sums.set(table, all);
        room = Math.min(room, table.parentElement.clientWidth - all);
        // (What a cell holds, at its natural width, plus the cell's own padding and borders.)
        const natural = (cell, inner) => { const box = cell.querySelector(inner), style = getComputedStyle(cell);
          return box ? box.getBoundingClientRect().width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2 : 0; };
        // (A test's name, or the name of a row of several values. What those values share is said under the name and
        // may take two lines there: a long line of baselines and limits does not push the value columns away.)
        for (const cell of table.querySelectorAll(':scope > tbody > tr:not([hidden]) > td.qa-label')) need = Math.max(need, natural(cell, '.qa-test-title'), natural(cell, '.qa-line-name-row'), natural(cell, '.qa-line-head > .qa-limits') * 0.55);
        // (A values cell is beside a Test cell of its own: widening Test would not give it room, so it asks for none.)
        for (const cell of table.querySelectorAll(':scope > tbody > tr:not([hidden]) > td.qa-shared-cell:not(.qa-values-cell):not(.qa-line-cell)')) need = Math.max(need, natural(cell, '.qa-shared') - shared);
        // (A row of several tests asks for its longest name, with a device's chooser beside it; under a title, for its
        // longest name and the title beside them, which may take two lines there.)
        const wide = (node) => (node ? node.getBoundingClientRect().width : 0);
        for (const grid of table.querySelectorAll(':scope > tbody > tr:not([hidden]) > td.qa-line-cell > .qa-line-grid')) {
          if (grid.classList.contains('qa-line-titled')) {
            const sizes = { grid, table, names: Math.max(0, ...[...grid.querySelectorAll('.qa-line-c-name')].map(wide)), head: wide(grid.querySelector(':scope > .qa-line-head')) };
            titled.push(sizes);
            need = Math.max(need, sizes.names + sizes.head * 0.6 + 2);
          } else for (const sub of grid.querySelectorAll(':scope > .qa-line-sub')) need = Math.max(need, wide(sub.querySelector('.qa-line-c-name')) + Math.min(wide(sub.querySelector('.qa-line-c-ctl')), 13 * em) + 2);
        }
      }
      box.classList.remove('qa-measuring');
      const fit = Math.ceil(Math.max(12 * em, need + 2));
      for (const table of tables) {
        const col = table.querySelector(':scope > colgroup > col[data-col="test"]');
        if (!col) continue;
        // No room to spare: the table fills its card, as before, and is never narrower than its other columns and a
        // 12em name (a page zoomed far in), so the Test column cannot be squeezed to nothing.
        if (fit >= room - 1) { col.style.width = 'auto'; table.style.width = ''; table.style.minWidth = `${Math.round(sums.get(table) + 12 * em)}px`; }
        else { col.style.width = `${fit}px`; table.style.width = `${Math.round(sums.get(table) + fit)}px`; table.style.minWidth = '0'; }
      }
      // (A row of several tests knows the Test column's width: a device's chooser keeps room for a device's name.)
      for (const table of tables) { const th = table.querySelector(':scope > thead > tr > th[data-col="test"]'); if (th && table.querySelector('.qa-line-grid')) table.style.setProperty('--qa-line-test', `${th.getBoundingClientRect().width.toFixed(1)}px`); }
      // A title whose names leave it too little room beside them (a narrow window) goes on a line of its own, over its
      // names, which then have the whole Test column: one line each, not three.
      for (const { grid, table, names, head } of titled) {
        const th = table.querySelector(':scope > thead > tr > th[data-col="test"]');
        grid.classList.toggle('qa-line-stacked', !!th && names + head * 0.5 > th.getBoundingClientRect().width);
      }
    }
  });
}
function orderMeasurementRow(row) {
  for(const c of QA_COLUMNS) {
    const cell=[...row.children].find(x=>x.classList.contains(c.cls));if(cell)row.append(cell);
  }
}
// Puts a QA table's cells in the person's column order and turns off the columns they hid. A hidden column's cells stay
// in their rows (a hidden Note still holds its note) and app.css leaves them out on a computer; on a phone each row is a
// card, laid out as before. Called when a table is built and, for every table on the page, when the Columns box
// changes: nothing is drawn again, so what has been typed stays.
function layoutQaTable(table, view = table.dataset.qaView || 'perform') {
  table.dataset.qaView = view;
  const columns = qaColumns(view, !!table.querySelector('td.qa-shared-cell'));
  // (No room for the limit columns: fitQaTable. They are left out like columns the person hid.)
  const all = columns.all.map((c) => (fitQaTable.tight && QA_LIMIT_COLUMNS.includes(c.key) ? { ...c, off: true } : c)), shown = all.filter((c) => !c.off);
  const rows = [...table.children].filter((part) => part.tagName === 'THEAD' || part.tagName === 'TBODY').flatMap((part) => [...part.children]);   // the table's own rows
  // A group's number cell spans its rows, quick trends included, so those take one column fewer (a column too many
  // would add an empty one to the table and squeeze the test's own).
  const numbered = table.querySelector('td.qa-n-span') ? 1 : 0;
  for (const row of rows) {
    if (row.classList.contains('quick-trend')) { row.children[0].colSpan = shown.length - numbered; continue; }
    const shared = [...row.children].find((x) => x.classList.contains('qa-shared-cell'));
    // A values cell (.qa-values-cell) belongs to a row with a Test cell of its own: it covers the other shared columns,
    // from the first one shown.
    const values = !!shared && shared.classList.contains('qa-values-cell');
    const covers = (c) => !!shared && QA_SHARED_COLUMNS.includes(c.key) && !(values && c.key === 'test');
    let placed = false;
    for (const c of all) {
      if (covers(c)) { if (!c.off && !placed) { row.append(shared); shared.classList.remove('qa-col-off'); placed = true; } continue; }
      const cell = [...row.children].find((x) => x !== shared && (x.tagName === 'TH' ? x.dataset.col === c.key : x.classList.contains(c.cls)));
      if (!cell) continue;
      row.append(cell);
      cell.classList.toggle('qa-col-off', c.off);
    }
    if (shared) shared.colSpan = shown.filter(covers).length;
    const extras = [...row.children].find((x) => x.classList.contains('qa-phone-extras'));
    if (extras) row.append(extras);
  }
  const history = shown.some((c) => c.key === 'history'), dates = table.querySelectorAll('tr.hist-dates .hist-row > *').length;
  table.classList.toggle('qa-no-history', !history);
  // Tables with these in common line up under one another, so the second need not name its columns again (qaHeadings).
  const block = table.closest('.measure-block');
  const noLimitColumns = !shown.some((c) => QA_LIMIT_COLUMNS.includes(c.key));
  for (const node of [table, block]) if (node) node.classList.toggle('qa-no-limit-cols', noLimitColumns);
  if (block) block.dataset.cols = `${shown.map((c) => c.key).join(' ')}|${history ? dates : 0}|${table.querySelector('.seg.warn') ? 'wide' : ''}`;
  if (table.qaFit) table.qaFit(); else qaColgroup(table, shown);
}
// In a section, a table under one with the same columns does not name them again: its names row is collapsed with the
// class "repeat" (app.css), never removed, so screen readers still read each cell's column name from it. The first table
// shown always names its columns.
function qaHeadings(blocks) {
  let above = null;   // the columns of the table shown above
  for (const block of blocks) {
    const names = block.querySelector('tr.qa-col-names');
    if (!names || block.hidden) continue;
    if (block.classList?.contains('measure-closed')) { above = null; continue; }   // a closed table: the next open one names its columns
    names.classList.toggle('repeat', above === block.dataset.cols);
    above = block.dataset.cols;
  }
}
// The columns as a person arranges them. A change applies at once to every QA table on the page; nothing is drawn again,
// so what has been typed stays. `order` null: back to the page's own columns.
function applyQaColumns(view, order, hidden = []) {
  saveQaColumnChoice(view, order ? { order, hidden } : null);
  document.querySelectorAll('.measure-table:not(.qa-columns-table)').forEach((table) => layoutQaTable(table));
  document.querySelectorAll('.card.section').forEach((box) => qaHeadings(box.querySelectorAll('.measure-block')));
  if (applyQaColumns.redraw) applyQaColumns.redraw();   // the open Columns box shows the new order
}
// Moves a column to just before or after another in the person's order (hidden columns keep their places). `show`: the
// moved column is shown too (a name dropped on a heading).
function moveQaColumn(view, key, target, after, show = false) {
  const movable = qaColumns(view).all.filter((c) => !c.pinned), order = movable.map((c) => c.key).filter((k) => k !== key), at = order.indexOf(target);
  if (at < 0 || order.length === movable.length) return;
  order.splice(at + (after ? 1 : 0), 0, key);
  applyQaColumns(view, order, movable.filter((c) => c.off && !(show && c.key === key)).map((c) => c.key));
}
// The Column Chooser (Brook, 2026-11-20: "a column chooser like there is in Mosaiq and in Aria"): a small window over
// the page that stays open while the form is used. It opens from its button or from a right-click on a table's
// headings, and lists every column in the order shown, each with a tick (shown or not). Columns are dragged: a name
// up or down the list to move it, a name onto a heading to put it there (shown), a heading into the window to hide
// it. ← → move one for anyone who cannot drag. The window is moved by its title; ✕ or Escape closes it. It is part of
// the page, so it goes when the page is left.
const qaColumnChooser = { box: null, button: null, stop: null };
function closeQaColumnChooser(focus = false) {
  const { box, button, stop } = qaColumnChooser;
  if (stop) stop();
  if (box) box.remove();
  Object.assign(qaColumnChooser, { box: null, button: null, stop: null });
  applyQaColumns.redraw = null;
  document.querySelectorAll('.qa-columns-button[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (focus && button?.isConnected) button.focus();
}
// `at`: { x, y } of the pointer for a right-click; without it the window opens under `button`.
function openQaColumnChooser(view, at = null, button = null) {
  if (matchMedia('(max-width: 1200px)').matches) return;   // a phone's cards have no columns to choose
  closeQaColumnChooser();
  // It is the table's own headings (Brook, 2026-11-27: "Make this look just like the columns that we use, and ditch
  // the arrows"): a headings row drawn like any QA table's, in the order shown, with a tick under each column that can
  // be hidden. A heading is dragged left or right to move its column; for anyone who cannot drag, a focused heading
  // moves with the ← and → keys. # and Test stay first.
  const list = el('tr', { class: 'qa-columns-list qa-col-names' }), ticks = el('tr', { class: 'qa-columns-ticks' });
  const table = el('table', { class: 'measure-table qa-columns-table' }, el('thead', {}, list), el('tbody', {}, ticks));
  const clear = () => document.querySelectorAll('.qa-col-dragging, .qa-drop-before, .qa-drop-after, .qa-drop-hide').forEach((x) => x.classList.remove('qa-col-dragging', 'qa-drop-before', 'qa-drop-after', 'qa-drop-hide'));
  let focus = null;   // what was last used, found again after the headings are redrawn
  const draw = () => {
    const columns = qaColumns(view).all, movable = columns.filter((c) => !c.pinned), keys = movable.map((c) => c.key), hidden = movable.filter((c) => c.off).map((c) => c.key);
    const step = (key, by) => { const i = keys.indexOf(key); if (i + by < 0 || i + by >= keys.length) return; const next = keys.filter((k) => k !== key); next.splice(i + by, 0, key); focus = `th[data-col="${key}"]`; applyQaColumns(view, next, hidden); };
    list.replaceChildren(...columns.map((c) => (c.pinned ? el('th', { scope: 'col', 'data-col': c.key, class: 'qa-columns-fixed', title: 'Always first' }, c.label)
      : el('th', { scope: 'col', 'data-col': c.key, class: c.off ? 'qa-columns-hidden' : null, draggable: 'true', tabindex: '0', title: 'Drag left or right to move (or press ← →)',
        ondragstart: (event) => { qaHeadingDrag.key = c.key; qaHeadingDrag.from = 'chooser'; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', c.label); event.currentTarget.classList.add('qa-col-dragging'); },
        ondragend: () => { qaHeadingDrag.key = null; qaHeadingDrag.from = null; clear(); },
        ondragover: (event) => {   // a heading over another: before or after it
          if (qaHeadingDrag.from !== 'chooser' || !qaHeadingDrag.key || qaHeadingDrag.key === c.key) return;
          event.preventDefault();
          const th = event.currentTarget, r = th.getBoundingClientRect(), after = event.clientX > r.left + r.width / 2;
          th.classList.toggle('qa-drop-after', after); th.classList.toggle('qa-drop-before', !after);
        },
        ondragleave: (event) => event.currentTarget.classList.remove('qa-drop-before', 'qa-drop-after'),
        ondrop: (event) => {
          const key = qaHeadingDrag.key;
          if (qaHeadingDrag.from !== 'chooser' || !key || key === c.key) return;
          event.preventDefault(); event.stopPropagation();
          const after = event.currentTarget.classList.contains('qa-drop-after');
          qaHeadingDrag.key = null; qaHeadingDrag.from = null; clear();
          focus = `th[data-col="${key}"]`;
          moveQaColumn(view, key, c.key, after);
        },
        onkeydown: (event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); step(c.key, event.key === 'ArrowLeft' ? -1 : 1); } } }, c.label))));
    ticks.replaceChildren(...columns.map((c) => {
      const show = c.pinned ? null : el('input', { type: 'checkbox', checked: !c.off, disabled: c.always || null, 'aria-label': `Show ${c.label}`, title: c.always ? 'Always shown' : `Show ${c.label}`,
        onchange: () => { focus = `td[data-col="${c.key}"] input`; applyQaColumns(view, keys, show.checked ? hidden.filter((k) => k !== c.key) : [...hidden, c.key]); } });
      return el('td', { 'data-col': c.key }, show);
    }));
    if (focus) table.querySelector(focus)?.focus();
    focus = null;
  };
  const title = el('div', { class: 'qa-columns-title' }, el('strong', {}, 'Column Chooser'), el('span', { class: 'spacer' }),
    el('button', { type: 'button', class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: () => closeQaColumnChooser(true) }, '✕'));
  const box = el('div', { class: 'qa-columns-pop', role: 'dialog', 'aria-label': 'Column Chooser',
    // A heading dragged into the window: its column is hidden (Measured and Result always show).
    ondragover: (event) => { if (qaHeadingDrag.from !== 'heading' || !qaHeadingDrag.key) return; event.preventDefault(); box.classList.add('qa-drop-hide'); },
    ondragleave: (event) => { if (!box.contains(event.relatedTarget)) box.classList.remove('qa-drop-hide'); },
    ondrop: (event) => {
      const key = qaHeadingDrag.key;
      if (qaHeadingDrag.from !== 'heading' || !key) return;
      event.preventDefault();
      qaHeadingDrag.key = null; qaHeadingDrag.from = null; clear();
      const movable = qaColumns(view).all.filter((c) => !c.pinned), column = movable.find((c) => c.key === key);
      if (!column || column.always) return toast(column ? `${column.label} is always shown.` : 'That column stays where it is.', true);
      applyQaColumns(view, movable.map((c) => c.key), [...new Set([...movable.filter((c) => c.off).map((c) => c.key), key])]);
    } },
    title, el('div', { class: 'qa-columns-wrap-table' }, table),
    el('p', { class: 'muted small' }, 'Drag a heading to move it, or onto a heading of the table. Drag a heading of the table here to hide it.'),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'small', onclick: () => applyQaColumns(view, null) }, 'Reset')));
  (document.getElementById('app') || document.body).append(box);
  // Where it opens: at the pointer, or under its button; always whole inside the window.
  const place = (x, y) => { const w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`; box.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`; };
  draw();
  const anchor = button?.getBoundingClientRect();
  if (at) place(at.x, at.y); else if (anchor) place(anchor.right - box.offsetWidth, anchor.bottom + 6); else place(innerWidth - box.offsetWidth - 24, 96);
  // Moved by its title.
  title.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    const r = box.getBoundingClientRect(), dx = event.clientX - r.left, dy = event.clientY - r.top;
    const move = (e) => place(e.clientX - dx, e.clientY - dy);
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
    event.preventDefault();
  });
  const escape = (event) => {
    if (!box.isConnected) return closeQaColumnChooser();   // the page was left
    if (event.key === 'Escape') { event.stopPropagation(); closeQaColumnChooser(true); }
  };
  document.addEventListener('keydown', escape, true);
  Object.assign(qaColumnChooser, { box, button, stop: () => document.removeEventListener('keydown', escape, true) });
  applyQaColumns.redraw = () => { if (box.isConnected) draw(); };
  if (button) button.setAttribute('aria-expanded', 'true');
  ticks.querySelector('input:not(:disabled)')?.focus();
}
// A page's less used actions in a menu that says each one in words (Brook, 2026-11-30: "I don't know what these buttons
// do"). `items`: [label, (event, button) => …, title?]; a null item is left out.
function actionMenu(label, items) {
  const summary = el("summary", { class: "button", "aria-haspopup": "menu" }, label);
  const menu = el("details", { class: "action-menu" }, summary,
    el("div", { class: "action-menu-items", role: "menu" }, items.filter(Boolean).map(([text, fn, title]) =>
      el("button", { type: "button", role: "menuitem", title: title || null, onclick: (event) => { menu.open = false; fn(event, summary); } }, text))));
  const close = (event) => { if (!menu.contains(event.target)) menu.open = false; };
  menu.addEventListener("toggle", () => { if (menu.open) document.addEventListener("click", close); else document.removeEventListener("click", close); });
  menu.addEventListener("keydown", (event) => { if (event.key === "Escape" && menu.open) { menu.open = false; summary.focus(); } });
  return menu;
}
function qaColumnsButton(view) {
  const button = el('button', { type: 'button', class: 'qa-columns-button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Show, hide and move columns (or right-click a heading)',
    onclick: () => (qaColumnChooser.box?.isConnected && qaColumnChooser.button === button ? closeQaColumnChooser(false) : openQaColumnChooser(view, null, button)) }, 'Column Chooser');
  return el('span', { class: 'qa-columns-wrap' }, button);
}
// A group's directions (an X / Y / Z or per-energy table): behind the ⓘ beside its title. `name`: the title.
function performDirections(item,name,members=[item],number=''){
  const text=QADerived.read(item.description)||/\[calc:/.test(item.description||'')?null:helpText(item.description,{plain:true});
  const steps=directionsList(item.steps,text?[directionsText(item)]:[]);   // the directions above the group in the list, then its own: one list
  const reference=referenceLine(members.map(m=>m.description));   // the report its tests come from
  return text||steps||reference?infoPopup(el('div',{},steps||text,reference),'Test details',null,[number,name].filter(Boolean).join(' ')):null;
}
// Directions as plain words (no template number or markers), to tell whether two tests carry the same ones.
const directionsText=(item)=>helpText(item.description)?.lastChild?.textContent||'';
// The Directions column's cell: the steps above the test, then its own directions, as one quiet text (the whole of it on
// hover); nothing when it has none.
function directionsCell(item) {
  const text = [...(item.steps || []).map((s) => s.name), directionsText(item)].filter(Boolean).join(" · ");
  return text ? el("span", { class: "qa-directions-text", title: text }, text) : null;
}
// Whether a row of a table says something the table's own ⓘ (its first row's directions) does not: only then has it an ⓘ
// of its own. A row whose every line is among the first row's (the monthly list's rows after the first) has none.
const directionLines=(item)=>String(item.description||'').replace(/(?:^|\n)\s*(?:Source|Reference):[^\n]*/g,'').replace(TEMPLATE_NUMBER,'').replace(SECTION_NAME,'').replace(MARKER,'').replace(DEFAULT_MARK,'')
  .replace(/\[(?:choices|excel|rule|derived|device|row|direction): [^\]]+\]\s*/g,'').split('\n').map((line)=>line.trim()).filter(Boolean);
const addsDirections=(item,first)=>{const said=new Set(directionLines(first));return directionLines(item).some((line)=>!said.has(line));};

function helpText(description, { inline = false, plain = false } = {}) {
  description=(description||'').replace(/(?:^|\n)\s*(?:Source|Reference):[^\n]*/g,'');
  if (!description || description.startsWith("Measured by Sphinx")) return null;
  const text = description.replace(TEMPLATE_NUMBER, "").replace(SECTION_NAME, "").replace(MARKER, "").replace(DEFAULT_MARK, "").replace(/\[(?:choices|excel|rule|derived|device|row|direction): [^\]]+\]\s*/g, "").trim();
  if (!text) return null;
  if (inline) {                                        // a quiet one-liner under the test name; the whole text on hover
    const one = text.replace(/\s+/g, " ");
    return el("span", { class: "qa-sub", title: text }, one.length > 150 ? `${one.slice(0, 148)}…` : one);
  }
  if (plain) return el("p", { class: "pre qa-info-text" }, text);
  return el("div", { class: "directions pre" }, el("div", { class: "directions-label" }, "Directions"), text);
}

// Directions as people read and edit them, apart from the markers GatorQA keeps in the same field: the template
// number ("Template 1.04."), [Section: …], [auto|calc|default|choices|excel|rule|derived|device|row|direction: …], and Source
// and Reference lines.
// Editing the text in the list editor keeps every marker exactly as it was.
function directionsParts(description) {
  let d = description || "";
  const num = TEMPLATE_NUMBER.exec(d);
  const prefix = num ? num[0].trim() : "";
  if (num) d = d.slice(num[0].length);
  const tags = [], sources = [];
  for (const re of [new RegExp(SECTION_NAME.source, "g"), new RegExp(MARKER.source, "g"), new RegExp(DEFAULT_MARK.source, "g"), /\[(?:choices|excel|rule|derived|device|row|direction): [^\]]+\]/g])
    d = d.replace(re, (m) => { tags.push(m.trim()); return " "; });
  d = d.replace(/(?:^|\n)\s*(?:Source|Reference):[^\n]*/g, (m) => { sources.push(m.trim()); return ""; });
  return { prefix, tags, sources, text: d.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim() };
}
function joinDirections(parts, text) {
  const section = parts.tags.filter((t) => t.startsWith("[Section:")), other = parts.tags.filter((t) => !t.startsWith("[Section:"));
  return [parts.prefix, ...section, (text || "").trim(), ...other].filter(Boolean).join(" ") + (parts.sources.length ? "\n" + parts.sources.join("\n") : "");
}
// The list editor's "Same row as the test above" box adds or removes the tag; the rest of the field stays as it was.
function withRowMark(description, on) {
  const d = (description || "").replace(/ ?\[row: with above\]/g, ""), at = d.search(/\n\s*(?:Source|Reference):/);
  return !on ? d : !d ? "[row: with above]" : at < 0 ? `${d} [row: with above]` : `${d.slice(0, at)} [row: with above]${d.slice(at)}`;
}
// Setup QA's Result Type "Direction: …" sets the tag ("section" or "next") or, with nothing, removes it; the rest of
// the field stays as it was.
function withDirectionMark(description, kind) {
  const d = (description || "").replace(/ ?\[direction: (?:section|next)\]/g, ""), at = d.search(/\n\s*(?:Source|Reference):/);
  const tag = kind ? `[direction: ${kind === "next" ? "next" : "section"}]` : "";
  return !tag ? d : !d ? tag : at < 0 ? `${d} ${tag}` : `${d.slice(0, at)} ${tag}${d.slice(at)}`;
}
// The report a check comes from ("Reference: TG-224, Dosimetry: output < 3 %"): a line of the test's directions field,
// kept last like a Source line. The QA form shows it behind the test's ⓘ; Setup QA edits it in the test's Reference box.
// (A marker written after it, such as a calculation's, is not part of its words.)
const FIELD_MARKERS = /\s*\[(?:Section|auto|calc|default|choices|excel|rule|derived|device|row|direction): [^\]]*\]/g;
function referenceOf(description) {
  const line = /(?:^|\n)[ \t]*Reference:([^\n]*)/.exec(description || "");
  return line ? line[1].replace(FIELD_MARKERS, "").trim() : "";
}
function withReference(description, reference) {
  const kept = [];   // markers that were written on the old Reference line stay in the field
  const d = (description || "").replace(/(?:^|\n)[ \t]*Reference:([^\n]*)/g, (line, rest) => { kept.push(...(rest.match(FIELD_MARKERS) || []).map((m) => m.trim())); return ""; });
  const body = [d, ...kept].filter(Boolean).join(" "), text = String(reference || "").replace(/\s+/g, " ").trim();
  return text ? `${body}${body ? "\n" : ""}Reference: ${text}` : body;
}
// The line behind an ⓘ: the references of the tests it stands for, each said once.
function referenceLine(descriptions) {
  const all = [...new Set(descriptions.map(referenceOf).filter(Boolean))];
  return all.length ? el("p", { class: "qa-reference" }, el("span", { class: "directions-label" }, "Reference"), all.join("; ")) : null;
}
// The test form's Type "Direction: …" is saved as a Text item carrying the tag; any other type drops the tag. Its
// Reference box is saved as the field's Reference line (a line typed into Instructions stays when the box is empty).
function testFormData(data) {
  const kind = { direction: "section", direction_next: "next" }[data.type] || null;
  const { reference, ...rest } = data;
  const rule = ONE_SIDED[data.tol_mode] ? data.tol_mode : null;   // "At least / At most the Action value": a rule of the test
  const description = withLimitRule(withDirectionMark(data.description, kind), rule);
  return { ...rest, ...(data.tol_mode !== undefined ? { tol_mode: rule ? "absolute" : data.tol_mode } : {}), type: kind ? "text" : data.type,
    description: reference === undefined ? description : withReference(description, reference || referenceOf(description)) };
}
// A description with its one-sided limit rule ("[rule: at-least]" / "[rule: at-most]") set to `rule`, or taken out.
function withLimitRule(description, rule) {
  const plain = String(description || "").replace(/\s*\[rule: at-(?:least|most)\]/g, "");
  return rule ? `${plain}${plain ? " " : ""}[rule: ${rule}]` : plain;
}
// Directions as a numbered list, word for word, in the list's order. A direction's own Directions text, when it has
// any, follows it in smaller print. `own`: what the test itself says (its instruction, its Directions text), as the
// last steps of the same list, so a test's ⓘ is one list and not steps beside a separate Directions box (Brook,
// 2026-11-20).
function directionsList(steps, own = []) {
  const last = own.filter(Boolean);
  return steps && steps.length ? el("ol", { class: "qa-steps" }, steps.map((s) => el("li", {}, s.name, directionsText(s) ? el("div", { class: "qa-step-more" }, directionsText(s)) : null)),
    last.map((text) => el("li", { class: "qa-step-own" }, text))) : null;
}
// A section's directions, behind the ⓘ beside the section's title on the QA form.
function sectionDirections(steps, title) {
  if (!steps.length) return null;
  // In a section's title a click also folds the section: this button only opens its box.
  return el("span", { class: "qa-section-info", onclick: (event) => event.preventDefault() }, infoPopup(directionsList(steps), `Directions: ${title}`));
}
// A calculation (QADerived) names its inputs by name and category, so a test renamed or moved to another category in
// Setup QA would leave the calculation without its input (and a run could not be saved). The rules that used such a test
// are re-pointed in the same save: [[test, rule], …] for each test of `list` whose rule changed. `before`: test id ->
// { name, category } as they were when the editor opened.
function derivedAfterRenames(list, before) {
  const was = (t) => before.get(t.id);
  const moved = list.filter((t) => was(t) && (was(t).name !== t.name || was(t).category !== (t.category || "")));
  const out = [];
  if (moved.length) for (const test of list) {
    let rule = null;
    try { rule = QADerived.read(test.description); } catch { /* an unreadable rule is left as it is */ }
    if (!rule || !Array.isArray(rule.inputs)) continue;
    let changed = false;
    for (const input of rule.inputs) {
      const hit = moved.find((t) => was(t).name === input.name && was(t).category === (input.category || ""));
      if (hit) { input.name = hit.name; input.category = hit.category || ""; changed = true; }
    }
    if (changed) out.push([test, rule]);
  }
  return out;
}
function fitTextarea(box) { box.style.height = "auto"; box.style.height = `${box.scrollHeight}px`; }

// Which numbered section a test belongs to: the template number in its directions ("Template 2.03.") when
// it has one, otherwise by category. Sphinx measurements have no number and all belong to the dosimetry section.
function sectionNumber(item) {
  const m = TEMPLATE_NUMBER.exec(item.description || "");
  if (m) return Number(m[1]);
  const c = (item.category || "").toLowerCase();
  if (c.startsWith("safety")) return 1;
  if (c.startsWith("mechanical") || c.includes("cbct") || c.includes("imaging")) return 2;
  if (["energy", "spot", "coincidence", "homogeneity", "output", "couch translation", "dosimetry"].includes(c) || c.includes("sphinx")) return 3;
  return 4;
}

// Heading for a section: its number plus the categories in it (or a generic name when there are many).
function sectionTitle(number, categories, named) {
  if (named) return `${number}.0 ${named}`;
  const names = [...new Set(categories.map((c) => c || "General"))];
  const generic = { 0: "Setup", 1: "Safety", 2: "Mechanical and imaging", 3: "Sphinx Measurements", 4: "Other" };
  const label = number === 0 ? generic[0] : names.length <= 2 ? names.join(" and ") : (generic[number] || "Other");
  return `${number}.0 ${label}`;
}

// How a category reads on screen; the data keeps the Sphinx sheet names ("Spot").
const CATEGORY_LABEL = { Spot: "Spot Characteristics" };
const categoryLabel = (c) => CATEGORY_LABEL[c] || (c ? String(c).replace(/_/g, " ") : c);   // display only: "AI_PBS_Daily_Imaging" reads "AI PBS Daily Imaging"

// Section label for a test on its own (Trends), e.g. "3.0 Sphinx Measurements".
function sectionOf(item) {
  const n = sectionNumber(item);
  if (sectionNameOf(item)) return sectionTitle(n, [], sectionNameOf(item));   // a list's own section name ("3.0 Isocentricity / XRV")
  return sectionTitle(n, n === 3 || n === 4 ? [] : [item.category]).replace(/^(\d)\.0 $/, (_, d) => `${d}.0 ${{ 3: "Sphinx Measurements", 4: "Other" }[d]}`);
}

// What a Sphinx-style test measures, independent of wording (mirrors sphinx.canonical_key / local-backend canonicalKey).
const MEASURE_RULES = [[/distal fall ?off|\bdfo\b/, "dfo"], [/distal depth/, "distal"], [/proximal depth/, "proximal"],
  [/\bpos(ition)? x\b/, "pos_x"], [/\bpos(ition)? y\b/, "pos_y"], [/sigma x/, "sigma_x"], [/sigma y/, "sigma_y"],
  [/skewness x/, "skew_x"], [/skewness y/, "skew_y"], [/intensity/, "intensity"], [/homogeneity|flatness/, "flatness"],
  [/absolute dose/, "output"], [/coincidence.*(x offset|distance x)/, "coin_x"], [/coincidence.*(y offset|distance y)/, "coin_y"], [/\bwidth\b/, "width"]];
function measureParts(name) {
  const n = String(name || "").toLowerCase().replace(/\s+/g, " ");
  const hit = MEASURE_RULES.find(([re]) => re.test(n));
  if (!hit) return null;
  const energy = /(\d+(?:\.\d+)?)\s*MeV/i.exec(name);
  const spot = /spot ?(\d+)/i.exec(name);
  if (!energy && !spot) return null;                       // one-off values (flatness, output) stay as single rows
  // "GTR5_Energy [100.00 MeV]: Distal Depth [mm]" -> "Distal Depth [mm]"; "Energy [100 MeV] – Distal Depth" -> "Distal Depth".
  const tail = name.includes(": ") ? name.slice(name.lastIndexOf(": ") + 2) : name.includes(" – ") ? name.slice(name.lastIndexOf(" – ") + 3) : name;
  const metricLabel = tail.replace(/^spot\s*\d+\s*/i, "").trim();
  const rowLabel = energy ? `${Number(energy[1])} MeV` : spot ? `Spot ${spot[1]}` : "";
  return { metric: hit[1], metricLabel, rowLabel, sortKey: (spot ? Number(spot[1]) : 0) * 10000 + (energy ? Number(energy[1]) : 0) };
}

// A list's own repeated measurement, named "<what> – <energy> MeV[ – <which>] [unit]" or "<what> — G<angle> [unit]" (the
// proton monthly list: "Range R90 (Zebra) – 70 MeV [mm]", "Output G0 – 70 MeV – charge [nC]", "XRV ISO difference —
// G000 [mm]"). A gantry angle after the name ("Output G0") belongs to the row, so both angles share one table: rows
// "G0 · 70 MeV", a column per <which>. Not measureParts: that one also says what a Sphinx export fills.
const LIST_ENERGY = /^(.+?) [–—-] (\d+(?:\.\d+)?) MeV(?: [–—-] (.+?))?(\s*\[[^\]]+\])?$/;
const LIST_GANTRY = /^(.+?) [–—-] (G\d{1,3})(\s*\[[^\]]+\])?$/;
// "<table> · <row>[ · <column>] [unit]": any rows (the monthly imaging sheet's: "Low contrast · OB1 · Visible disks",
// "CBCT · Water (12 o'clock) [HU] · Head ND"; Brook, 2026-11-30: "Rebuild imaging like it"), in the list's order.
const LIST_ROWS = /^(.+?) · (.+?)(?: · (.+?))?(\s*\[[^\]]+\])?$/;
function listMeasureParts(name) {
  const text = String(name || "").trim();
  const d = LIST_ROWS.exec(text);
  if (d) return { block: d[1], column: d[3] || "", unitTag: (d[4] || "").trim(), rowLabel: d[2], sortKey: 0,
    rowHeader: /^(?:OB\s?\d+|Nozzle)$/i.test(d[2]) ? "Flat panel" : "" };   // (the sheet's own heading over OB1, OB2, Nozzle)
  const e = LIST_ENERGY.exec(text), g = e ? null : LIST_GANTRY.exec(text);
  if (g) return { block: g[1], column: "", unitTag: (g[3] || "").trim(), rowLabel: g[2], rowHeader: "Gantry", sortKey: Number(g[2].slice(1)) };
  if (!e) return null;
  const angle = /^(.*\S) (G\d{1,3})$/.exec(e[1]);
  return { block: angle ? angle[1] : e[1], column: e[3] || "", unitTag: (e[4] || "").trim(), rowHeader: "Energy",
    rowLabel: `${angle ? `${angle[2]} · ` : ""}${Number(e[2])} MeV`, sortKey: (angle ? Number(angle[2].slice(1)) * 10000 : 0) + Number(e[2]) };
}
// What the QA form and its numbering draw as one table: a Sphinx-style measurement, or a list's own.
function tableParts(name) {
  const mp = measureParts(name);
  if (mp) return mp;
  const lp = listMeasureParts(name);
  return lp ? { ...lp, metric: `list:${lp.block}|${lp.column}`.toLowerCase(), metricLabel: [lp.column ? `${lp.block} – ${lp.column}` : lp.block, lp.unitTag].filter(Boolean).join(" ") } : null;
}
// A list's own table takes every value of its rows, whatever their units; a Sphinx one is per measurement and unit.
const tableKey = (item, mp) => (mp.block !== undefined ? `block:${mp.block}` : `${mp.metric}|${item.unit || ""}`);

// A value the Sphinx export reports once, not per energy or spot (field homogeneity, an isocenter coincidence offset):
// the import fills it by the same rules (canonicalKey in the backends), so it is never a calculation of the form's own.
function sphinxResult(item) {
  const n = String(item.name || "").toLowerCase().replace(/\s+/g, " ");
  return item.type === "numeric" && !/\[(?:calc|derived): /.test(item.description || "") && MEASURE_RULES.some(([re]) => re.test(n));
}
function blockNumbers(items) {
  const out = new Map();
  out.joined = new Set();                                                 // tests on the row of the test above (sharedRows)
  out.joinable = new Set();                                               // tests the tag would join (Setup QA's box)
  const counter = {};
  const next = (item) => { const n = sectionNumber(item); counter[n] = (counter[n] || 0) + 1; return `${n}.${String(counter[n]).padStart(2, "0")}`; };
  const box = (item) => sectionNameOf(item) || item.category || "";      // the section card a test is drawn in
  const bySection = new Map();
  for (const it of items) { if (isDirection(it)) continue; const n = sectionNumber(it); if (!bySection.has(n)) bySection.set(n, []); bySection.get(n).push(it); }
  for (const list of bySection.values()) {
    const families = new Map();
    for (const it of list) {
      const mp = it.type === "numeric" ? tableParts(it.name) : null;
      if (!mp) continue;
      const key = `${tableKey(it, mp)}|${it.category || ""}`;
      if (!families.has(key)) families.set(key, []);
      families.get(key).push(it);
    }
    const familyOf = new Map();
    for (const f of families.values()) if (f.length > 1) for (const it of f) familyOf.set(it.test_id, f);
    for (let i = 0, above = null; i < list.length; i++) {
      const it = list[i], prev = above;
      above = null;
      if (out.has(it.test_id)) continue;
      const fam = familyOf.get(it.test_id);
      if (fam) { const n = next(it); for (const m of fam) out.set(m.test_id, n); continue; }
      const a = axisParts(it.name), b = axisParts((list[i + 1] || {}).name), c = axisParts((list[i + 2] || {}).name);
      if (a && b && c && a.axis === "X" && b.axis === "Y" && c.axis === "Z" && a.base === b.base && b.base === c.base) {
        const n = next(it);
        const group = [list[i], list[i + 1], list[i + 2]];
        const calc = list[i + 3];
        if (calc && /\[calc: 3d-offset\]/.test(calc.description || "")) group.push(calc);
        for (const m of group) out.set(m.test_id, n);
        i += group.length - 1;
        continue;
      }
      // [row: with above]: the number of the single test just above it, when that one is in the same section.
      if (prev && box(prev) === box(it)) out.joinable.add(it.test_id);
      if (out.joinable.has(it.test_id) && ROW_MARK.test(it.description || "")) { out.set(it.test_id, out.get(prev.test_id)); out.joined.add(it.test_id); }
      else out.set(it.test_id, next(it));
      above = it;
    }
  }
  return out;
}

// Tests that share a row: [[test, …], …] in list order. A test joins the row of the test before it in `list` when
// blockNumbers (`numbers`) joined it to that test, so the QA form, a saved run, the PDF and Setup QA always agree.
function sharedRows(list, numbers) {
  const rows = [];
  list.forEach((it, i) => (i && numbers.joined?.has(it.test_id) && numbers.get(it.test_id) === numbers.get(list[i - 1].test_id) ? rows.at(-1).push(it) : rows.push([it])));
  return rows;
}
// What tests on one row are called together: { title, labels, axes }. `title` is the words their names start with
// ("Daily output: Charge [nC]" and "Daily output: Dose [cGy]" are "Daily output"; "Chamber" and "Chamber Cal. Factor"
// are "Chamber"), `labels` what is left of each name ("Charge [nC]", "Dose [cGy]"; "" and "Cal. Factor"). When the
// names differ only by an axis letter ("…: X offset [mm]", "…: Y offset [mm]"), `axes` is those letters: such tests
// are drawn as an X / Y block under the title. null when the names share no first word.
function joinedNames(names) {
  const words = names.map((n) => String(n || "").trim().split(/\s+/).filter(Boolean));
  if (words.length < 2 || words.some((w) => !w.length)) return null;
  let head = 0;
  while (words.every((w) => head < w.length && w[head] === words[0][head])) head++;
  const trim = (s) => s.replace(/^[\s:–—-]+|[\s:,–—-]+$/g, "");
  const title = trim(words[0].slice(0, head).join(" "));
  if (!title) return null;
  const rest = words.map((w) => w.slice(head));
  const room = Math.min(...rest.map((w) => w.length)) - 1;   // every test keeps a word of its own
  let tail = 0;
  while (tail < room && rest.every((w) => w[w.length - 1 - tail] === rest[0][rest[0].length - 1 - tail])) tail++;
  const letters = rest.map((w) => trim(w.slice(0, w.length - tail).join(" ")));
  // `middle`: each name without the words they all start and end with; `tail`: the words they all end with ("[mm]").
  return { title, labels: rest.map((w) => trim(w.join(" "))), axes: letters.every((l) => /^[XYZ]$/.test(l)) ? letters : null,
    middle: letters, tail: tail ? rest[0].slice(rest[0].length - tail).join(" ") : "" };
}
// A field's unit follows its name unless the name already says it ("Charge [nC]", "Cal. Factor(Proton), Gy/C").
function unitNamed(name, unit) {
  if (!unit) return false;
  const u = String(unit).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?:\\[|\\(|,\\s*)" + u + "\\s*(?:\\]|\\)|$)").test(name || "");
}
// Tests on one row of the table ("Same row as the test above"): what the row says once, for the QA form and a saved
// run. `parts`: [{ test, unit, limits }] in the row's order.
//   title   the words the names start with, then the words they all end with ("Daily output"; "Couch translational
//           accuracy [mm]"; "Couch accuracy [deg]" for couch pitch, roll and yaw accuracy), null when they share none;
//   labels  what is left of each name ("Charge [nC]"; "X (lateral)"; "Pitch"). The one value a device on the row
//           fills (a chamber's calibration factor after the chamber) has no label of its own: it is on its device's
//           line (lineGrid), and its box still carries its full name;
//   limits  the limits every judged test has, said once under the title while the Warning ± and Action ± columns are
//           hidden; null when they differ or there is no title to say them under;
//   ownLimits(p)  a test's own limits, when `limits` does not say them;
//   fromDevice(i)  whether test i is a value of a device chosen on the row (it needs no explanation of its own).
function lineLayout(parts, nameOf) {
  const names = parts.map((p) => nameOf(p.test)), named = joinedNames(names);
  const capital = (text) => text.replace(/^[a-z]/, (c) => c.toUpperCase());   // (ASCII only: "σx" stays as it is)
  const labels = named ? named.middle.map(capital) : names.slice();
  const device = parts.map((p) => {   // the name of the device on the row whose value this test is
    let rule = null;
    try { rule = QADerived.read(p.test.description); } catch { rule = null; }
    const from = rule && rule.kind === "lookup" && rule.inputs && rule.inputs[0] ? rule.inputs[0].name : null;
    return from && parts.some((x) => x.test.name === from) ? from : null;
  });
  parts.forEach((p, i) => { if (i && device[i] === parts[i - 1].test.name && device.filter((d) => d === device[i]).length === 1) labels[i] = ""; });
  const judged = parts.filter((p) => p.test.type === "numeric" && ["expected", "warn", "fail"].some((k) => (p.limits || {})[k] != null));
  const limitsOf = (p) => qaLimitsLine(p.limits, p.unit)?.textContent || null;
  // (Limits every judged test that has them shares; a test with a baseline and no limits of its own does not count.)
  const texts = [...new Set(judged.map(limitsOf).filter(Boolean))], limits = !!named && texts.length === 1 ? texts[0] : null;
  return { title: named ? [named.title, named.tail].filter(Boolean).join(" ") : null, labels, judged, limits, fromDevice: (i) => !!device[i],
    ownLimits: (p) => (judged.includes(p) && limitsOf(p) !== limits ? limitsOf(p) : null) };
}
// A row of several tests on the table's own columns (Brook, 2026-11-29: "Do a much better job on aligning these
// things", of rows whose boxes sat wherever their names ended in a narrow window). Each test is a line of its own in
// the row's one cell, laid out on the columns that cell covers (qaLineColumns): its name under Test, its baseline under
// Baseline, its box under Measured, its unit under Unit, its limits under Warning ± and Action ±, its verdict under
// Result, a hairline between lines and between columns as between the table's own cells. So every box stands under
// the boxes of the rows above and below it, at any width, in any column order. The row keeps one number, one note
// button, one History and one Trend. Words the names share are said once, at the left of their names (a title). A
// device's chooser is beside its name; the one value it fills is on the same line, under Measured.
// `cellsOf(x, i)`: test i's pieces, { name, info, under, note, chooser, answer, baseline, unit, warn, action, result,
// comment, title }; `head`: what follows the title (its ⓘ). Returns the grid and each test's own element (its field).
const QA_LINE_VALUES = ["baseline", "measured", "unit", "warn", "action", "result"];   // a line's cells after its name
function lineGrid(rows, line, cellsOf, head = null) {
  // (Under a title, the title and the names share the Test column: a chooser is then a box under Measured.)
  const titled = !!line.title, joins = rows.map((x, i) => !titled && i > 0 && !line.labels[i] && line.fromDevice(i));   // on its device's line
  const subs = [], fields = [];
  // (A line's unit and baseline cells also carry the column's own class, so a site styles them as it styles that column.)
  const cell = (key, ...content) => el("div", { class: `qa-line-c qa-line-c-${key}${key === "unit" || key === "baseline" ? ` qa-${key}` : ""}` }, ...content);
  rows.forEach((x, i) => {
    const c = cellsOf(x, i), paired = !!joins[i + 1], chooser = paired || (!titled && !!c.chooser);
    // (A device whose value is on its line leaves the line's columns to that value.)
    const values = paired ? [] : QA_LINE_VALUES.map((key) => cell(key, key === "measured" ? (chooser ? null : c.answer) : c[key]));
    if (joins[i] && c.title) values[1].title = c.title;   // (a box with no label of its own says whose it is)
    const field = el("div", { class: "qa-line-field", "data-test-id": x.test.test_id },
      joins[i] ? null : cell(chooser ? "name" : "name qa-line-c-wide", c.name, c.info, c.under, c.note),
      chooser ? cell("ctl", c.answer) : null, values,
      cell("note", joins[i] ? c.note : null, joins[i] ? c.under : null, c.comment));
    fields.push(field);
    if (joins[i] && subs.length) subs[subs.length - 1].append(field); else subs.push(el("div", { class: "qa-line-sub" }, field));
  });
  const title = line.title ? el("div", { class: "qa-line-head", style: `--qa-line-n: ${subs.length}` },   // (beside all its names: app.css)
    el("div", { class: "qa-line-name-row" }, el("strong", { class: "qa-line-title" }, line.title), head),
    line.limits ? el("span", { class: "qa-limits qa-limits-under" }, line.limits) : null) : null;
  const beside = title ? el("div", { class: "qa-line-head-cells" }, QA_LINE_VALUES.map((key) => cell(key))) : null;   // (the title's line, when it has one of its own)
  return { grid: el("div", { class: `qa-line-grid${line.title ? " qa-line-titled" : ""}` }, title, beside, subs), fields };
}
// What a test's Warning ± or Action ± cell says ("±0.5"; "≥ 1 mm" for the Winston-Lutz rule).
function qaLimitCell(it, key) {
  return limitCellText(it.type, it.limits, key);
}
// A shared row is one cell over the Test, Measured, Unit, Result and Baseline columns, its tests side by side as in a
// row of their own: each one's name and unit ("TCS Sk (mGy·m²·h⁻¹)") with its details button (named for it), its input
// or value, its result, baseline and limits, and its notes. `fields` are [test, name, unit, details, answer, result, limits, ...notes].
function sharedCell(fields) {
  return el("td", { class: "qa-measured qa-shared-cell", colspan: QA_SHARED_COLUMNS.length }, el("div", { class: "qa-shared" },
    fields.map(([test, name, unit, details, answer, result, limits, ...notes]) => {
      if (details) for (const key of ["title", "aria-label"]) details.setAttribute(key, `${details.getAttribute(key)}: ${name || test.name}`);
      return el("div", { class: details ? "qa-shared-field qa-has-info" : "qa-shared-field", "data-test-id": test.test_id },   // (a field its block's title names has no name of its own)
        el("div", { class: "qa-shared-name" }, name || unit ? el("span", {}, name, unit ? [" ", el("span", { class: "qa-shared-unit" }, `(${unit})`)] : null) : null, details), answer,
        el("div", { class: "qa-shared-more" }, result, limits ? el("div", { class: "qa-shared-info" }, limits) : null, notes));
    })));
}

function checkNumber(description) {
  const m = /^Template (\d+\.\d+[a-z]?)\./.exec(description || "");
  return m ? m[1] : "";
}

// Fields marked [auto: …] or [calc: …] in their directions are filled here instead of typed:
// the signed-in user, a 3D offset from the X, Y, Z fields above it, kTP, a product, or the daily output dose.
function derivedExplanation(item,items,numbers) {
  const rule=QADerived.read(item.description);
  if(rule){
    const refs=rule.inputs.map((source,i)=>{const input=items.find(t=>t.name===source.name&&(t.category||'')===source.category);const n=input&&(numbers.get(input.test_id)||checkNumber(input.description));return {letter:String.fromCharCode(65+i),number:n||'?',name:source.name,joined:!!input&&!!numbers.joined?.has(input.test_id)};});
    if(rule.kind==='lookup')return el('div',{class:'derived-explanation'},el('strong',{},'Device calibration lookup'),el('p',{},`Uses the selected device from Test ${refs[0].number} · ${refs[0].name}. Unconfigured factors stay blank.`));
    // Inputs on one row ("Same row as the test above") share its number; "[1.08]-[1.08]" would not say which is which, so the letters stay.
    const equation=refs.some(r=>r.joined)&&new Set(refs.map(r=>r.number)).size<refs.length?rule.formula:rule.formula.replace(/\b[A-Z]\b/g,letter=>`[${refs.find(r=>r.letter===letter)?.number||'?'}]`);
    return el('div',{class:'derived-explanation'},el('div',{},el('strong',{},'Calculated: '),equation),el('div',{class:'derived-input-reference'},refs.map(r=>`${r.letter} = Test ${r.number} · ${r.name}`).join('; ')));
  }
  if(/\[calc: workbook\]/.test(item.description||'')&&window.QAExcel){
    const key=QAExcel.keyOf(item),split=key?.lastIndexOf('!');if(!key||split<0)return null;
    const sheet=key.slice(0,split),cell=key.slice(split+1),formula=QAExcel.data().model[sheet]?.[cell]?.f;
    if(!formula)return null;
    const refs=items.filter(t=>{const k=QAExcel.keyOf(t);return k&&k.startsWith(sheet+'!')&&new RegExp('\\b'+k.slice(sheet.length+1)+'\\b').test(formula);});
    return el('div',{class:'derived-explanation'},el('div',{},el('strong',{},'Excel equation: '),formula),el('div',{class:'derived-input-reference'},refs.map(t=>`Test ${numbers.get(t.test_id)||checkNumber(t.description)||'?'} · ${t.name}`).join('; ')));
  }
  return null;
}

function wireCalculations(entries) {
  const byName = (re) => entries.find((e) => re.test(e.item.name));
  const num = (e) => (e && e.input.value.trim() !== "" ? Number(QADerived.value(e.input)) : NaN);
  const lock = (e, title) => { e.input.readOnly = true; e.input.classList.add("from-file"); e.input.placeholder = "calculated"; e.input.title = title; };
  const set = (e, v, decimals) => { QADerived.setInput(e.input,Number.isFinite(v)?v:null); e.input.dispatchEvent(new Event("input")); };
  entries.forEach((e, i) => {
    if (e.item.type === "text" && !e.input.value && !/\[auto: performer\]/.test(e.item.description || "")) {
      const d = DEFAULT_MARK.exec(e.item.description || "");
      const start = e.item.last_text || (d && d[1].trim());
      if (start) { e.input.value = start; e.input.title = e.item.last_text ? "As recorded last time; change it if different" : "Usual value; change it if different"; }
    }
    const derivedRule=QADerived.read(e.item.description);
    if(derivedRule){
      let sources;
      try{sources=QADerived.resolve(derivedRule,entries.slice(0,i).map(x=>x.item)).map(item=>entries.find(x=>x.item===item));}
      catch(err){lock(e,err.message);e.input.value='';e.input.setCustomValidity(err.message);return;}
      lock(e,derivedRule.kind==='lookup'?'From selected device':derivedRule.inputs.map((x,n)=>`${String.fromCharCode(65+n)} = ${x.name}`).join('; ')+'; '+derivedRule.formula);
      if(derivedRule.kind==='lookup'){e.input.dataset.derivedExact='1';e.input.placeholder='from device';}   // a device's value reads as typed under Equipment (setDerived); it is not calculated
      const update=()=>{try{const value=QADerived.calculate(derivedRule,entries.slice(0,i).map(x=>x.item),item=>QADerived.value(entries.find(x=>x.item===item).input));setDerived(e.input,value);e.input.setCustomValidity('');e.input.dispatchEvent(new Event('input'));}catch(err){setDerived(e.input,null);e.input.setCustomValidity(err.message);}};
      sources.forEach(src=>src.input.addEventListener('input',update));update();return;
    }
    const hdrKinds = {
      'Dwell time — difference':'hdr-dwell-difference',
      'Source air kerma strength — difference':'hdr-strength-difference',
      'Position verification — console minus ruler':'hdr-position-difference'
    };
    const hdrKind = e.item.category === 'HDR treatment-day QA' ? hdrKinds[e.item.name] : null;
    const m = MARKER.exec(e.item.description || "") || (hdrKind ? [null,'calc',hdrKind] : null);
    if (!m) return;
    const kind = m[2].trim();
    if (m[1] === "auto" && kind === "sphinx-finished") {
      e.input.readOnly = true;
      e.input.placeholder = "from file";
      e.input.classList.add("from-file");
      e.input.title = "Acquisition date and time from the Sphinx export";
      return;
    }
    if (m[1] === "auto" && kind === "performer") {
      if (!e.input.value) e.input.value = state.user.full_name || state.user.username;   // the signed-in user, unless someone else did the QA
      e.input.title = "Starts as the signed-in user; change it if someone else performed the QA";
      return;
    }
    if (m[1] === "auto" && kind === "user") {
      e.input.value = state.user.full_name || state.user.username;
      e.input.readOnly = true;
      e.input.title = "Filled in with the signed-in user";
      return;
    }
    let sources = [], compute = null, decimals = 2;
    if (kind.startsWith('hdr-')) {
      const names=kind==='hdr-dwell-difference'?['Dwell time — set time','Dwell time — measured time']:kind==='hdr-strength-difference'?['Source air kerma strength — TCS Sk','Source air kerma strength — decay table Sk']:kind==='hdr-position-difference'?['Position verification — console distance','Position verification — ruler reading']:[];
      sources=names.map(name=>entries.find(x=>x.item.name===name&&x.item.category===e.item.category));
      if(sources.length!==2||sources.some(x=>!x))return;
      compute=([a,b])=>kind==='hdr-position-difference'?a-b:kind==='hdr-dwell-difference'?(a===0?NaN:100*(a-b)/a):(b===0?NaN:100*(a-b)/b);
      e.input.title=kind==='hdr-position-difference'?'Console distance − ruler reading (mm)':kind==='hdr-dwell-difference'?'100 × (set time − measured time) / set time':'100 × (TCS Sk − decay table Sk) / decay table Sk';
    } else if (kind.startsWith("sum")) {                              // "[calc: sum:3]": the sum of the N numeric fields above
      const count = Number(kind.split(":")[1]) || 2;
      sources = entries.slice(0, i).filter((x) => x.item.type === "numeric").slice(-count);
      compute = (v) => v.reduce((a, b) => a + b, 0);
    } else if (kind === "3d-offset") {
      sources = entries.slice(Math.max(0, i - 3), i).filter((x) => x.item.type === "numeric");
      compute = (v) => Math.sqrt(v.reduce((a, b) => a + b * b, 0));
    } else if (kind === "ktp") {
      sources = [byName(/chamber temperature|air temperature|temperature \[/i), byName(/air pressure|pressure \[/i)].filter(Boolean);
      const hPa = sources[1] && /hpa/i.test(sources[1].item.unit || "");
      compute = ([t, pr]) => ((273.15 + t) / (273.15 + 22)) * ((hPa ? 1013.25 : 101.325) / pr);   // TG-51 reference conditions
      decimals = 4;
    } else if (kind === "dose-ndw") {
      // Monthly output: dose [cGy] = M [nC] × kTP × N_Dw [cGy/nC] × k_Q × k_s × k_pol, with M the charge entered just above.
      const charge = entries.slice(0, i).filter((x) => x.item.type === "numeric").slice(-1);
      sources = [...charge, byName(/temp\.? & press\.? correction|k_?tp/i), byName(/n_?dw/i), byName(/\bk_?q\b/i), byName(/\bk_?s\b/i), byName(/\bk_?pol\b/i)].filter(Boolean);
      compute = (v) => v.reduce((a, b) => a * b, 1);
    } else if (/^(max|range):/.test(kind)) {
      // "[calc: max:<text>:N]" / "[calc: range:<text>:N]": over the last N fields above whose name contains <text>.
      const [, op, text, count] = /^(max|range):(.*):(\d+)$/.exec(kind) || [];
      sources = entries.slice(0, i).filter((x) => x.item.type === "numeric" && x.item.name.includes(text)).slice(-Number(count || 0));
      compute = (v) => (op === "max" ? Math.max(...v.map(Math.abs)) : Math.max(...v) - Math.min(...v));
    } else if (kind === "product") {
      sources = [byName(/chamber cal\.? factor/i), byName(/electrometer calibration factor/i)].filter(Boolean);
      compute = ([a, b]) => a * b;
      decimals = 4;
    } else if (kind === "dose") {
      sources = [byName(/charge \[nC\]/i), byName(/overall calibration factor/i), byName(/temp\.? & press\.? correction/i)].filter(Boolean);
      compute = ([q, f, k]) => q * 1e-9 * f * k * 100;
    }
    if (!compute || !sources.length) return;
    lock(e, e.input.title || "Calculated from the fields it depends on");
    const update = () => { const v = sources.map(num); set(e, v.some((x) => !Number.isFinite(x)) ? NaN : compute(v), decimals); };
    sources.forEach((src) => src.input.addEventListener("input", update));
    if(kind.startsWith('hdr-')) update();
  });
}

// XRV-124 and Zebra files, read on the proton monthly form (Brook, 2026-11-30: "we need to be able to load in the XRV excel
// files and Zebra csvs to import in"; "just tell us pass fail and then allow expansion, just like the daily"). Pure: the
// form fills its tests from what these return. Draft for physicist review.
const QABeamFiles = (() => {
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  const norm = (a) => ((a % 360) + 360) % 360;
  const gap = (a, b) => { const d = norm(a - b); return Math.min(d, 360 - d); };
  // A BeamWorks "Isocenter Macro" workbook (its Excel Analysis, .xlsm): a row per captured beam on All Beams ("XRV Beam
  // Data:", …, "XYZTP", x, y, z, θ, φ, …, "GantryAngle", angle) and the target isocenter on Summary, under "Target Isocenter
  // Location". A beam's value is BeamWorks' Target Distance: the 3D distance from its isofocus point to the target. An
  // angle's value is the largest of its beams' (the worksheet: "Max |ISO difference| over the full energy sweep at this
  // gantry angle"; Brook, 2026-11-30: "Yes, 3D max per angle"). Beams within 3° of each other are one angle. Several
  // workbooks (one per energy, as on GTR5) are read together, each against its own target.
  function xrv(workbooks) {
    const beams = [];
    for (const wb of [].concat(workbooks)) {
      const sheet = (...names) => { for (const name of names) { const n = wb.SheetNames.find((x) => x.trim().toLowerCase() === name); if (n) return wb.Sheets[n]; } return null; };
      const rows = (ws) => (ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) : []);
      const summary = rows(sheet("summary"));
      let target = null;
      summary.forEach((row, r) => row.forEach((v, c) => {
        if (target || !/target isocenter location/i.test(String(v))) return;
        const values = (summary[r + 2] || []).slice(c, c + 3);
        if (values.length === 3 && values.every(finite)) target = values;
      }));
      if (!target) throw Error("This is not an XRV Isocenter Macro workbook: its Summary sheet has no Target Isocenter Location.");
      for (const row of rows(sheet("all beams", "source"))) {
        const cell = (label) => row.findIndex((v) => String(v).trim() === label);
        const p = cell("XYZTP"), g = cell("GantryAngle");
        if (p < 0 || g < 0) continue;
        const [x, y, z] = row.slice(p + 1, p + 4), gantry = row[g + 1];
        if ([x, y, z, gantry].every(finite)) beams.push({ gantry, distance: Math.hypot(x - target[0], y - target[1], z - target[2]) });
      }
    }
    if (!beams.length) throw Error("No beams were found in the workbook's All Beams sheet.");
    const groups = [];
    for (const b of [...beams].sort((a, b2) => norm(a.gantry) - norm(b2.gantry))) {
      const last = groups.at(-1);
      if (last && gap(last.at(-1).gantry, b.gantry) <= 3) last.push(b); else groups.push([b]);
    }
    if (groups.length > 1 && gap(groups[0][0].gantry, groups.at(-1).at(-1).gantry) <= 3) groups[0].unshift(...groups.pop());
    const angles = groups.map((list) => {
      const [sin, cos] = list.reduce(([s, c], b) => [s + Math.sin(b.gantry * Math.PI / 180), c + Math.cos(b.gantry * Math.PI / 180)], [0, 0]);
      const mean = norm(Math.atan2(sin, cos) * 180 / Math.PI);
      return { angle: Math.round(mean) % 360, mean, beams: list.length, max: Math.max(...list.map((b) => b.distance)) };
    }).sort((a, b) => a.angle - b.angle);
    return { beams: beams.length, angles, max: Math.max(...beams.map((b) => b.distance)) };
  }
  // A Zebra (IBA multi-layer ionisation chamber) CSV export: a header ("Measurement: #3", "Date: 2026-11-12T19:15:33…"), then
  // "Curve depth: [mm]" and "Curve gains: [counts]", each followed by a line of values separated by ";" (the curve after
  // the background and uniformity corrections its header lists). R90: the depth beyond the peak where the curve falls to
  // 90 % of the peak height (a parabola through the highest channel and its two neighbours), linear between channels. This
  // is GatorQA's own reading of the curve, not the Zebra software's: compare the two before relying on it.
  function zebra(text, name = "") {
    const lines = String(text).replace(/^﻿/, "").split(/\r?\n/);
    const head = {};
    for (const line of lines.slice(0, 40)) { const m = /^([^:;]+):\s*(.*)$/.exec(line); if (m && !(m[1].trim() in head)) head[m[1].trim()] = m[2].trim(); }
    const after = (label) => { const i = lines.findIndex((l) => l.trim().toLowerCase().startsWith(label)); return i < 0 || i + 1 >= lines.length ? [] : lines[i + 1].split(";").filter((v) => v.trim() !== "").map(Number); };
    const depth = after("curve depth"), curve = after("curve gains");
    if (depth.length < 10 || depth.length !== curve.length || ![...depth, ...curve].every(Number.isFinite))
      throw Error(`${name || "This file"} is not a Zebra CSV export: it needs its Curve depth and Curve gains lines.`);
    let k = 0;
    curve.forEach((v, i) => { if (v > curve[k]) k = i; });
    let peak = curve[k];
    if (k > 0 && k < curve.length - 1) { const [a, b, c] = [curve[k - 1], curve[k], curve[k + 1]], d = a - 2 * b + c; if (d < 0) peak = b - (a - c) ** 2 / (8 * d); }
    const level = 0.9 * peak;
    let r90 = null;
    for (let i = k; i < curve.length - 1 && r90 === null; i++)
      if (curve[i] >= level && curve[i + 1] < level) r90 = depth[i] + (level - curve[i]) / (curve[i + 1] - curve[i]) * (depth[i + 1] - depth[i]);
    if (r90 === null) throw Error(`${name || "This file"}: its curve does not fall to 90 % beyond the peak.`);
    return { name, measurement: head.Measurement || "", date: /^(\d{4}-\d{2}-\d{2})/.exec(head.Date || "")?.[1] || null, r90 };
  }
  // Which of the list's energies each curve is, as a guess the person checks before anything is filled (Brook, 2026-11-30:
  // "Make assumptions and then let me verify on import"): the deepest curve the highest energy, in order, each energy once,
  // each as near as can be to the energy's expected R90: its baseline, else its last recorded R90, else a rough proton range
  // in water from the energy (Bragg–Kleeman, R ≈ 0.0022 · E^1.77 cm; Bortfeld 1997, from memory: only ever a guess).
  // curves: [{ r90 }]; energies: [{ energy, expected, last }]. Returns, per curve, { energy, from } or null.
  function zebraEnergies(curves, energies) {
    const ref = (e) => (finite(e.expected) ? [e.expected, "baseline"] : finite(e.last) ? [e.last, "last"] : [10 * 0.0022 * e.energy ** 1.77, "estimate"]);
    const E = [...energies].sort((a, b) => b.energy - a.energy).map((e) => ({ ...e, ref: ref(e) }));
    const C = curves.map((c, i) => ({ r90: c.r90, i })).sort((a, b) => b.r90 - a.r90);
    const out = curves.map(() => null);
    if (!C.length || C.length > E.length) return out;
    const cost = (ci, ej) => Math.abs(C[ci].r90 - E[ej].ref[0]);
    const best = C.map(() => E.map(() => Infinity)), from = C.map(() => E.map(() => -1));
    E.forEach((_, j) => { best[0][j] = cost(0, j); });
    for (let i = 1; i < C.length; i++) {
      let low = Infinity, at = -1;
      for (let j = 0; j < E.length; j++) {
        if (j > 0 && best[i - 1][j - 1] < low) { low = best[i - 1][j - 1]; at = j - 1; }
        if (at >= 0) { best[i][j] = low + cost(i, j); from[i][j] = at; }
      }
    }
    let j = best[C.length - 1].indexOf(Math.min(...best[C.length - 1]));
    for (let i = C.length - 1; i >= 0; i--) { out[C[i].i] = { energy: E[j].energy, from: E[j].ref[1] }; j = from[i][j]; }
    return out;
  }
  return { xrv, zebra, zebraEnergies, gap };
})();
// end of QABeamFiles
// A test an XRV workbook or Zebra files fill: an XRV angle ("XRV ISO difference — G120 [mm]"), the XRV largest over all
// angles (when it is not calculated from the rows above, as it was before 2026-11-30), a Zebra R90 per energy.
function beamFileRole(item) {
  if (!item || item.type !== "numeric") return null;
  const name = String(item.name || "").trim(), lp = listMeasureParts(name);
  if (lp && /\bXRV\b/i.test(lp.block) && lp.rowHeader === "Gantry") return { kind: "xrv", angle: Number(lp.rowLabel.slice(1)) };
  if (/\bXRV\b/i.test(name) && /\bmax\b/i.test(name)) return /\[(?:calc|derived): /.test(item.description || "") ? null : { kind: "xrv", max: true };
  const e = LIST_ENERGY.exec(name);
  if (e && /\bzebra\b/i.test(e[1]) && /\bR90\b/i.test(e[1]) && !e[3]) return { kind: "zebra", energy: Number(e[2]) };
  return null;
}
// The import of an XRV or Zebra section: its files fill the section's tests (`filled`, form entries). Zebra files say no
// energy, so each curve's energy is guessed (QABeamFiles.zebraEnergies) and checked by the person before anything is filled.
function beamFileCard(kind, filled, history) {
  const xrv = kind === "xrv", status = el("div", { class: "small", role: "status", "aria-live": "polite" });
  const put = (entry, value, title) => {
    entry.input.value = String(Math.round(value * 100) / 100); entry.input.title = title;
    entry.input.dispatchEvent(new Event("input"));
  };
  const summary = (head, files, ...lines) => status.replaceChildren(el("div", { class: "import-summary" }, el("strong", {}, head),
    el("div", {}, files.map((f) => f.name).join(", ")), ...lines.filter(Boolean).map((line) => el("div", {}, line))));
  const readXrv = async (files) => {
    const books = await Promise.all(files.map(async (f) => XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array" })));
    const r = QABeamFiles.xrv(books), used = new Set();
    let n = 0;
    for (const e of filled) {
      const role = beamFileRole(e.item);
      if (role.max) { put(e, r.max, `The largest of all ${r.beams} beams, at every angle in the file`); n++; continue; }
      const a = r.angles.find((x) => QABeamFiles.gap(x.mean, role.angle) <= 3);
      const g = a && `G${String(a.angle).padStart(3, "0")}`;
      if (a) { put(e, a.max, a.beams === 1 ? `One beam at ${g}` : `The largest of ${a.beams} beams at ${g}`); used.add(a); n++; }
    }
    const extra = r.angles.filter((a) => !used.has(a)).map((a) => `G${String(a.angle).padStart(3, "0")}`);
    summary("XRV imported", files, `${r.beams} beams · ${r.angles.length} angles · ${n} values filled`, extra.length ? `Not on this list: ${extra.join(", ")}` : null);
  };
  const readZebra = async (files) => {
    const curves = (await Promise.all(files.map(async (f) => QABeamFiles.zebra(await f.text(), f.name))))
      .sort((a, b) => (Number(a.measurement.replace(/\D/g, "")) || 0) - (Number(b.measurement.replace(/\D/g, "")) || 0) || a.name.localeCompare(b.name));
    const last = (e) => { const h = (history[e.item.test_id] || []).filter((p) => Number.isFinite(Number(p.value))); return h.length ? Number(h.at(-1).value) : null; };
    const energies = filled.map((e) => ({ entry: e, energy: beamFileRole(e.item).energy, expected: e.item.limits?.expected ?? null, last: last(e) }));
    const guess = QABeamFiles.zebraEnergies(curves, energies);
    const from = new Set(guess.filter(Boolean).map((g) => g.from));
    const basis = from.size !== 1 ? "each curve's R90" : from.has("baseline") ? "the baselines" : from.has("last") ? "the last results" : "each curve's R90 (a rough estimate)";
    const options = [["", "—"], ...energies.map((x) => [String(x.energy), `${x.energy} MeV`])];
    const rows = curves.map((c, i) => el("tr", {}, el("td", {}, c.measurement), el("td", {}, c.name), el("td", { class: "num" }, `${c.r90.toFixed(2)} mm`),
      el("td", {}, select(`energy-${i}`, options, guess[i]?.energy ?? "", { "aria-label": `${c.name}: energy` }))));
    modal("Check the Zebra Energies", el("div", {}, el("p", { class: "muted" }, `Energies guessed from ${basis}. Check each one.`), table(["#", "File", "R90", "Energy"], rows)), async (data) => {
      const chosen = curves.map((_, i) => data[`energy-${i}`]), seen = new Set();
      for (const v of chosen.filter(Boolean)) { if (seen.has(v)) throw Error(`Two files are set to ${v} MeV.`); seen.add(v); }
      chosen.forEach((v, i) => { const x = v && energies.find((y) => String(y.energy) === v); if (x) put(x.entry, curves[i].r90, `R90 from ${curves[i].name}${curves[i].measurement ? ` (${curves[i].measurement})` : ""}`); });
      summary("Zebra imported", files, `${curves.length} curves · ${seen.size} energies filled`);
    }, "Fill");
    status.textContent = "";
  };
  const file = el("input", { type: "file", multiple: true, accept: xrv ? ".xlsm,.xlsx" : ".csv", "aria-label": xrv ? "XRV workbook" : "Zebra CSV files" });
  file.addEventListener("change", async () => {
    const files = [...file.files];
    file.value = "";
    if (!files.length) return;
    status.textContent = `Reading ${files.length === 1 ? files[0].name : `${files.length} files`}…`;
    try { await (xrv ? readXrv : readZebra)(files); } catch (err) { status.replaceChildren(el("span", { class: "error" }, err.message)); }
  });
  const help = infoPopup(el("div", {}, xrv
    ? [el("p", {}, "Choose the XRV Isocenter Macro workbook (.xlsm) BeamWorks made, or one per energy."),
      el("p", {}, "Each gantry angle's value is the largest Target Distance of its beams: the 3D distance from a beam's isofocus point to the target isocenter. The last value is the largest of all the beams.")]
    : [el("p", {}, "Choose the Zebra CSV files, one per energy."),
      el("p", {}, "R90 is read from each curve: the depth beyond the peak where it falls to 90 % of the peak. The files do not say their energy: check each one before the values are filled."),
      el("p", {}, "GatorQA's own reading of the curve, not the Zebra software's: compare the two before relying on it.")]),
    xrv ? "How XRV imports work" : "How Zebra imports work");
  return el("div", { class: "card step qa-import" }, el("div", { class: "row" }, el("strong", {}, xrv ? "Import XRV Workbook" : "Import Zebra Files"), help, file), status);
}

async function renderPerform(assignmentId) {
  // "Add them" asks its own list's redraw to apply the file again (by list, so another list's form never does); taken
  // now, so a redraw the person leaves cannot pass it on.
  const applySphinxOnLoad = state.applySphinxOnLoad === assignmentId;
  state.applySphinxOnLoad = false;
  const t = await api("GET", `/api/assignments/${assignmentId}/template`);
  for (const item of t.items) withCriterion(item);   // a one-sided limit is judged here even where the server is older
  if (t.queue.active === 0) {
    page(t.queue.name, "This template is archived.", [el("a", { class: "button", href: "#/setup" }, "Back to Setup QA")]);
    return;
  }
  // The form shows at most the newest 60 points of each of its own tests (History: newest 3 dates; quick trend: 60).
  const history = t.items.some((i) => i.type === "numeric") ? await api("GET", `/api/machines/${t.machine.id}/trends?tests=${t.items.filter((i) => !isDirection(i)).map((i) => i.test_id).join(",")}&last=60`).catch(() => ({})) : {};
  page(`${t.machine.name} · ${t.queue.name}`, t.assignment.schedule);
  app.querySelector(".page-head").classList.add("sticky-head");        // the machine and list stay in view while scrolling
  // No Protocol button (Brook, 2026-11-30: "Get rid of this protocol button"): a test's directions are behind its own ⓘ.
  const inputs = [];
  const sections = [];
  const progress = el("span");
  const overallChip = el("span");
  const importRemaining=el('div',{class:'import-remaining'});
  const unfinishedCount=el('span',{class:'muted small',role:'status'});
  const finishedMessage=el('div',{class:'card qa-finished-message',hidden:true},'All required tests are answered. Turn off “Show unfinished only” to review everything.');
  let unfinishedOnly=false,nextIndex=-1;
  const nextUnanswered=el('button',{type:'button',class:'primary',onclick:()=>{
    const remaining=inputs.filter(e=>e.required&&!e.status());
    const entry=remaining.find(e=>inputs.indexOf(e)>nextIndex)||remaining[0];
    if(!entry){toast('All required tests are answered.');return;}
    nextIndex=inputs.indexOf(entry);
    for(let parent=entry.row.parentElement;parent;parent=parent.parentElement){if(parent.tagName==='DETAILS')parent.open=true;if(parent.qaOpen)parent.qaOpen(true);}
    app.querySelectorAll('.qa-next-unanswered').forEach(row=>row.classList.remove('qa-next-unanswered'));
    entry.row.classList.add('qa-next-unanswered');entry.row.scrollIntoView({block:'center',behavior:'smooth'});
    const within='.qa-measured ';
    const focus=(entry.field||entry.row).querySelector(`${within}button:not(:disabled):not(.qa-calculation-info), ${within}select:not(:disabled), ${within}input:not([readonly]):not([type=hidden]):not(.note-input)`);   // a shared row's field also holds its details and note
    if(focus)focus.focus({preventScroll:true});else{entry.row.tabIndex=-1;entry.row.focus({preventScroll:true});}
  }},'Next unanswered');
  const unfinishedToggle=el('input',{type:'checkbox','aria-label':'Show unfinished only',onchange:event=>{unfinishedOnly=event.target.checked;refresh();if(unfinishedOnly)for(const section of sections)if(!section.box.hidden)section.box.open=true;}});
  app.append(el('div',{class:'card qa-completion-tools'},nextUnanswered,el('label',{class:'check'},unfinishedToggle,'Show unfinished only'),unfinishedCount,el('span',{class:'spacer'}),qaColumnsButton('perform')));
  const refresh = () => {
    const statuses = inputs.map((i) => i.status());
    const worst = statuses.filter(Boolean).reduce((w, s) => (STATUS_RANK[s] > STATUS_RANK[w] ? s : w), "pass");
    const required = inputs.filter((i) => i.required);
    const done = required.filter((i) => i.status()).length;
    progress.textContent = `${done} of ${required.length} done`;
    overallChip.replaceChildren(done && done === required.length ? chip(worst) : statuses.some((s) => s === "fail" || s === "warn") ? chip(worst, `${STATUS_LABEL[worst] || capitalize(worst)} so far`) : "");
    const left=required.length-done;
    unfinishedCount.textContent=left?`${left} unanswered`:'All required tests answered';
    importRemaining.textContent=left?`${left} tests still need an answer.`:'All required tests are answered.';
    nextUnanswered.disabled=left===0;
    finishedMessage.hidden=!unfinishedOnly||left!==0;
    for(const entry of inputs){if(!entry.row)continue;entry.row.hidden=unfinishedOnly&&(entry.rowEntries||[entry]).every(e=>!e.required||!!e.status());if(entry.row.hidden)entry.chart.hidden=true;}
    for (const s of sections){
      s.refresh();const hide=unfinishedOnly&&!s.entries.some(e=>e.required&&!e.status());s.box.hidden=hide;if(s.heading)s.heading.hidden=hide;
      const blocks=s.box.querySelectorAll('.measure-block');
      for(const block of blocks){
        const rows=[...block.querySelectorAll('tr[data-qa-entry]')],visible=rows.filter(row=>!row.hidden);
        block.hidden=unfinishedOnly&&!visible.length;
        if(block.qaSummary)block.qaSummary();
        const number=block.querySelector('.qa-n-span');
        if(number&&visible.length){visible[0].prepend(number);number.rowSpan=visible.length*2;}
      }
      // Under a table with the same columns, a table does not name them again (History's dates still show).
      qaHeadings(blocks);
    }
  };
  const named = t.items.some((i) => sectionNameOf(i));
  const sphinxList = t.items.some((i) => i.type === "numeric" && measureParts(i.name));   // its measurements come from a Sphinx export
  const numbers = blockNumbers(t.items);
  const byCategory = new Map(), directionsOf = new Map(), waiting = new Map();   // a section's tests, its directions (sectionDirections), and those waiting for the test below them
  for (const item of t.items) {
    const key = named ? `${sectionNumber(item)}|${sectionNameOf(item) || ""}` : `${sectionNumber(item)}|${item.category || "General"}`;
    if (!byCategory.has(key)) byCategory.set(key, []);
    const kind = directionKind(item);
    if (kind === "next") { if (!waiting.has(key)) waiting.set(key, []); waiting.get(key).push(item); }
    else if (kind) { if (!directionsOf.has(key)) directionsOf.set(key, []); directionsOf.get(key).push(item); }
    else { item.steps = waiting.get(key)?.length ? waiting.get(key) : null; waiting.delete(key); byCategory.get(key).push(item); }   // its ⓘ lists them (testDetailsButton, performDirections)
  }
  for (const [key, left] of waiting) directionsOf.set(key, [...(directionsOf.get(key) || []), ...left]);   // no test below them: the section's
  const sectionCategories = new Map();
  for (const key of byCategory.keys()) {
    const [n, category] = key.split("|");
    if (!sectionCategories.has(n)) sectionCategories.set(n, []);
    sectionCategories.get(n).push(category);
  }
  let lastSection = null;
  for (const [key, items] of [...byCategory].sort(([a], [b]) => Number(a.split("|")[0]) - Number(b.split("|")[0]))) {
    const [n, category] = key.split("|");
    const section = sectionTitle(Number(n), sectionCategories.get(n), named ? category : null);
    const heading = section !== lastSection ? el("h2", { class: "section-head" }, section) : null;
    lastSection = section;
    const rows = [];
    const entries = [];
    const buildEntry = (item) => {
      let input, control;
      if (item.type === "boolean" || item.type === "status") ({ value: input, control } = passFailInput(item.name, item.type === "status", item.unit === "Yes/No"));
      else if (item.type === "numeric") {
        // Sphinx measurements are read from the export file, never typed in.
        // A list filled from a Sphinx export takes its one-off Sphinx results from the file too (field homogeneity, the
        // isocenter coincidence offsets): the import already reads them, so they are not typed (Brook, 2026-11-20).
        // So are the XRV and Zebra values of the proton monthly list, from their own files (beamFileRole; Brook, 2026-11-30).
        const beam = beamFileRole(item);
        const fromFile = !!beam || !!measureParts(item.name) || (sphinxList && sphinxResult(item)) || /^Measured by Sphinx/.test(item.description || "");
        control = input = el("input", { type: "number", step: "any", class: `result-input${fromFile ? " from-file" : ""}`, "aria-label": item.name,
          readonly: fromFile ? "" : null, placeholder: fromFile ? "from file" : null,
          title: !fromFile ? null : !beam ? "Filled from the Sphinx export file" : beam.kind === "xrv" ? "Filled from the XRV workbook" : "Filled from the Zebra files" });
      }
      else if (item.type==='choice') control=input=select('', [['',choiceOptions(item.description).length?'Choose…':'Configure devices in Setup QA'],...choiceOptions(item.description).map(c=>[c,c])], '', {'aria-label':item.name,class:'result-input'});
      // The Sphinx export's acquisition date and time ("2025-07-28 10:31:05") is longer than a narrow Measured column:
      // its box takes a second line there instead of cutting it short (app.css, .qa-long-text).
      else if (/\[auto: sphinx-finished\]/.test(item.description || "")) control = input = el("textarea", { class: "text-input qa-long-text", rows: "1", "aria-label": item.name });
      else control = input = el("input", { type: "text", class: "text-input", "aria-label": item.name });
      const comment = el("input", { type: "text", placeholder: "Note", class: "note-input", hidden: true, "aria-label": `${item.name} note` });
      const noteToggle = el("button", { type: "button", class: "link small", onclick: () => { comment.hidden = false; noteToggle.hidden = true; comment.focus(); } }, "+ note");
      const note = el("div", { class: "muted small" });
      const statusCell = el("div", { class: "status-cell" });
      const entry = {
        item, input, comment, note, required: item.type !== "text",
        status() {
          const raw = QADerived.value(input).trim();
          if (!raw) return null;
          if (item.type === "numeric") return Number.isFinite(Number(raw)) ? evaluate("numeric", Number(raw), item.limits) : null;
          return evaluate(item.type, raw, item.limits);
        },
      };
      // Pass / Fail buttons already show the answer in its colour; a chip under them would repeat it.
      const answeredByButton = item.type === "boolean" || item.type === "status";
      const unit = item.unit && item.unit !== "unitless" ? item.unit : "";
      // The chip and "(Δ +0.30 mm)" after it follow the value as it is typed.
      const update = () => {
        if(input.readOnly&&input.dataset.derivedValue!==undefined) setDerived(input,input.dataset.derivedValue===''?null:Number(input.dataset.derivedValue));
        const s = entry.status();
        const deviation = s && item.type === "numeric" ? deviationText(Number(QADerived.value(input)), item.limits, unit) : null;
        const verdict = s && !answeredByButton ? chip(s) : null;
        if (verdict && deviation) verdict.title = deviation.textContent;   // where a line of tests shows PASS alone, its Δ is on the chip
        statusCell.replaceChildren(...present([verdict, deviation]));
        refresh();
      };
      input.addEventListener("input", update);
      input.addEventListener("change", update);
      inputs.push(entry);
      entries.push(entry);
      return { entry, control, comment, noteToggle, note, statusCell };
    };
    // Measurements repeated per energy or spot (distal depth, sigma X, ...) are shown together as one table.
    const families = new Map();
    for (const item of items) {
      const mp = item.type === "numeric" ? tableParts(item.name) : null;
      if (!mp) continue;
      const key = tableKey(item, mp);
      if (!families.has(key)) families.set(key, []);
      families.get(key).push({ item, mp });
    }
    const grouped = new Set([...families.values()].filter((f) => f.length > 1).flatMap((f) => f.map((x) => x.item.test_id)));
    const drawn = new Set();
    const limitText = (v, limits, unit) => (v === null || v === undefined ? el("span", { class: "muted" }, "—") : `±${fmt(v)} ${limits.tol_mode === "percent" ? "%" : unit || ""}`.trim());
    const dateLabel = (d) => new Date(d + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const dateSlot = (d) => { const dt = new Date(d + "T00:00"); return el("span", { class: "hist date", title: dateLabel(d) },
      el("div", {}, dt.toLocaleDateString(undefined, { day: "numeric", month: "short" })), el("div", { class: "yr" }, String(dt.getFullYear()))); };
    // Every measured (numeric) test is a row in a table: Measurement, Reference, Tolerance, Action, Status, Comment,
    // History (under its QA dates) and Trends. Repeated measurements (per energy or spot) share a titled table.
    const measureTable = (members, { firstHeader, title, directions, firstCell, label, groupDirections = null, groupName = "", joined = false, matrix = null }) => {
      // An X / Y / Z group (and its 3D) is one row: the axes side by side in one cell, like tests marked "Same row as
      // the test above". Its title carries the name, the directions and what the axes share (baseline, limits).
      const axisRow = firstHeader === "Axis";
      // `joined`: tests on one row under the name they share (joinedNames), drawn the same way; each keeps its own
      // history and trend, and the title says a baseline or limits only when every judged field has the same.
      // `matrix`: a table of several values per row (output charge and dose per energy, spot QA): rows drawn like an
      // X / Y / Z row, one under another, each column named once in a head row with what its tests share.
      const axisTrend = (axisRow && !joined) || !!matrix;
      const tests = members.flatMap((m) => (m.axes ? [...m.axes, ...(m.calc ? [m.calc] : [])] : [m]));
      const dates = [...new Set(tests.flatMap((it) => (history[it.test_id] || []).map((h) => h.qa_date)))].sort().slice(-3).reverse();
      const dp = decimalsOf(tests.flatMap((it) => [...(history[it.test_id] || []).slice(-5).map((h) => h.value), (it.limits || {}).expected]));
      // A Pass / Fail or Yes / No test shows its answer (Pass, No, ...), never the stored 1 or 0 with its unit.
      const histChips = (it, unit) => {
        const byDate = new Map((history[it.test_id] || []).map((h) => [h.qa_date, h]));
        const answered = it.type === "boolean" || it.type === "status";
        return el("span", { class: "hist-row" }, dates.map((d) => byDate.get(d) || null).map((h) => !h ? el("span", { class: "hist empty" }, "—")
          : answered ? el("span", { class: `hist ${h.status}`, title: `${dateLabel(h.qa_date)}: ${answerWord(it.type, it.unit, h.value, h.status)}` }, answerWord(it.type, it.unit, h.value, h.status))
          : el("span", { class: `hist ${h.status}`, title: `${dateLabel(h.qa_date)}: ${fmt(h.value, dp)} ${unit}${h.expected !== null && h.expected !== undefined ? ` (Δ ${signed(h.value - h.expected)} ${unit})` : ""}`.trim() }, fmt(h.value, dp))));   // (the unit: in its column, and on hover)
      };
      const refCell = (it, unit) => (it.limits.expected !== null && it.limits.expected !== undefined ? `${fmt(it.limits.expected, dp)} ${unit}`.trim() : el("span", { class: "muted" }, "—"));
      const limitsLine = (it, unit) => (it.type === "numeric" ? qaLimitsLine(it.limits, unit) : null);
      // A titled block (X / Y / Z, per energy) is one numbered test: its number is beside its name in the title band
      // (Brook, 2026-11-20), and the rows under the band leave the # column empty.
      const axisOwnRow = axisRow && !matrix && !!title;   // an X / Y / Z group is one row of the table: number, name, the axes at the right
      const numberCell = (it) => (axisOwnRow ? el("td", { class: "qa-n" }, numbers.get(members[0].test_id) || "") : firstHeader !== "Test"
        ? (it === members[0] ? el("td", { class: "qa-n qa-n-span", rowspan: (matrix ? matrix.rows.length : axisRow ? 1 : members.length) * 2 }) : null)
        : el("td", { class: "qa-n" }, numbers.get(it.test_id) || ""));
      // Tests marked "Same row as the test above" share one row (sharedCell), each laid out as in a row of its own: its
      // result and deviation (when it has a baseline or limits), baseline and limits under its input, then its comment
      // (the + opens every one); History and Trend follow the first judged one, named (each keeps its own on Machine Trends).
      // What an X / Y / Z group's title says for all its axes: the baseline they share, or each axis's own when they
      // differ ("Baseline X = −5.0 cm, Y = −1.0 cm, Z = +4.5 cm"), and the limits of the first judged one.
      const judged = members.filter((it) => it.type === "numeric");
      const unitOf = (it) => (it.unit && it.unit !== "unitless" ? it.unit : "");
      const sameBaseline = axisRow && judged.length > 0 && judged.every((it) => (it.limits || {}).expected != null && it.limits.expected === judged[0].limits.expected);
      const axes = axisRow && !sameBaseline ? judged.filter((it) => /^[XYZ]$/.test(it.axisLabel)) : [];
      const eachBaseline = axes.length > 1 && axes.every((it) => (it.limits || {}).expected != null);
      const baselineInTitle = (it) => sameBaseline || (eachBaseline && axes.some((a) => a.test_id === it.test_id));
      const signedBaseline = (it) => `${it.limits.expected > 0 ? "+" : it.limits.expected < 0 ? "−" : ""}${fmt(Math.abs(it.limits.expected), dp)}${unitOf(it) ? ` ${unitOf(it)}` : ""}`;
      const titleBaseline = sameBaseline ? `Baseline ${refCell(judged[0], unitOf(judged[0]))}` : eachBaseline ? `Baseline ${axes.map((it) => `${it.axisLabel} = ${signedBaseline(it)}`).join(", ")}` : null;
      const limitsOf = (it) => limitsLine(it, unitOf(it))?.textContent || null;
      // A table with a row per energy, spot or angle says each row's limits in the Warning ± and Action ± columns; its
      // title says them only while those columns are hidden, and only when every row has the same.
      const limitCells = !axisRow && !matrix;
      const blockEntries = [];   // the table's fields, for the line a closed table shows
      // What a matrix column's heading says for its tests: the limits, and the baseline, they all share.
      if (matrix) for (const col of matrix.columns) {
        const numeric = col.tests.filter((it) => it.type === "numeric"), texts = numeric.map(limitsOf), bases = numeric.map((it) => (it.limits || {}).expected);
        col.limits = texts.length && texts.every((x) => x && x === texts[0]) ? texts[0] : null;
        col.baseline = bases.length && bases.every((b) => b != null && b === bases[0]) ? `Baseline ${refCell(numeric[0], unitOf(numeric[0]))}` : null;
      }
      const titleMember = firstHeader !== "Test" && !matrix && (!(joined || limitCells) || judged.every((it) => limitsOf(it) === limitsOf(judged[0])))
        ? members.find((it) => it.type === "numeric" && it.limits && (it.limits.warn !== null || it.limits.fail !== null)) : null;
      const titleLimits = titleMember ? limitsLine(titleMember, titleMember.unit && titleMember.unit !== "unitless" ? titleMember.unit : "")?.textContent || null : null;
      const sharedCells = (parts, matrixRow = null) => {
        const has = (p, ...keys) => p.it.type === "numeric" && keys.some((k) => (p.it.limits || {})[k] != null);
        const main = parts.find((p) => has(p, "warn", "fail")) || parts.find((p) => p.it.type === "numeric") || parts[0];
        const limits = (p) => {
          const line = limitsLine(p.it, p.unit);
          if (matrix) {   // only what its column's heading does not already say
            const col = matrix.columns.find((c) => c.tests.some((x) => x.test_id === p.it.test_id));
            // A cell's own baseline is greyed in its empty box ("Baseline" on hover): the CBCT table has a baseline per
            // protocol and row, and five columns stay one line each.
            const base = has(p, "expected") && !col.baseline ? refCell(p.it, "") : null;
            const own = [line && line.textContent !== col.limits ? line.textContent : null].filter(Boolean);
            const box = p.entry?.input;
            if (base && !own.length && box && !box.readOnly) {   // (as written, "−100", "49.9": a narrow box has no room for "−100.0")
              const hint = fmt(p.it.limits.expected).replace(/^-/, "−");
              box.placeholder = hint; box.title = `Baseline ${hint}`; return null;
            }
            return base || own.length ? el("span", { class: "qa-limits" }, [base ? `Baseline ${base}` : null, ...own].filter(Boolean).join(" · ")) : null;
          }
          if (axisRow) {   // only what the title does not already say
            const own = [has(p, "expected") && !baselineInTitle(p.it) ? `Baseline ${refCell(p.it, "")}` : null, line && line.textContent !== titleLimits ? line.textContent : null].filter(Boolean);
            return own.length ? el("span", { class: "qa-limits" }, own.join(" · ")) : null;
          }
          return has(p, "expected") ? el("span", { class: "qa-limits" }, [`Baseline ${refCell(p.it, "")}`, line?.textContent].filter(Boolean).join(" · ")) : line;   // the unit is in the name
        };
        // On an X / Y / Z row a field is named for its axis; its ⓘ shows only a calculation or directions of its own.
        const details = (p) => (matrix ? null   // (a matrix column's ⓘ is in its heading)
          : !axisRow || derivedExplanation(p.it, t.items, numbers) || addsDirections(p.it, members[0]) ? testDetailsButton(axisRow ? { ...p.it, steps: null } : p.it, t.items, numbers) : null);
        parts[0].noteToggle.addEventListener("click", () => parts.forEach((p) => { p.comment.hidden = false; }));
        // (An axis field reads "X: [ ]"; its unit is in the block's name when the tests' names carry it, "… [cm]".)
        // (An X / Y pair's unit is on its title's line when that says a baseline or limits.)
        const unitInName = axisRow && (joined ? !!(titleBaseline || titleLimits) : /\[[^\]]+\]\s*$/.test(groupName));
        const fieldName = (p) => (axisRow || matrix ? p.it.axisLabel : shortName(p.it));
        const cell = sharedCell(parts.map((p) => [p.it, fieldName(p), p.it.type === "numeric" && !unitInName && !unitNamed(fieldName(p) || p.it.name, p.unit) ? p.unit : "", details(p), p.control,
          has(p, "expected", "warn", "fail") ? p.statusCell : null, limits(p), p.note, p.comment]));
        parts.forEach((p, i) => { p.entry.field = cell.firstChild.children[i]; });
        if (matrix) {   // the row's label, then a place for every column (an empty one where the row has no such test)
          const grid = cell.firstChild, fields = new Map(parts.map((p, i) => [p.it.test_id, grid.children[i]]));
          grid.replaceChildren(el("div", { class: "qa-matrix-rowlabel" }, el("strong", {}, matrixRow.label)),
            ...matrixRow.cells.map((it) => (it ? fields.get(it.test_id) : el("div", { class: "qa-shared-field qa-matrix-empty" }))));
          grid.style.setProperty("--qa-fields", matrix.columns.length);
        } else if (axisRow) cell.firstChild.style.setProperty("--qa-fields", parts.length);   // every axis on the one line (app.css)
        const label = null;   // (an X / Y / Z group with a name is drawn by axisLines)
        return { main, cell, label, history: parts.filter((p) => p.it.type === "numeric").length > 1 ? el("div", { class: "qa-shared-name" }, shortName(main.it)) : null };
      };
      // Tests on one row of the table ("Same row as the test above") are one row of it, each test a line of its own on
      // the table's columns (lineGrid; Brook, 2026-11-29: "Do a much better job on aligning these things"): its name
      // under Test, its box under Measured, its unit, limits and verdict in their columns. Names that start alike say
      // those words once, in bold, at the left of their names; a device's chooser is beside its name.
      const lineRow = (parts) => {
        const rows = parts.map((p) => ({ test: p.it, unit: p.unit, limits: p.it.limits, p }));
        const line = lineLayout(rows, shortName);
        const named_ = (button, name) => { if (button) for (const key of ["title", "aria-label"]) button.setAttribute(key, `${button.getAttribute(key)}: ${name}`); return button; };
        // Under a title the first test's ⓘ is the row's, beside the title; a later test shows one only for what it adds
        // (a calculation, directions of its own).
        const detailsOf = (p, i, label) => (line.fromDevice(i) ? null : !i || !line.title || derivedExplanation(p.it, t.items, numbers) || addsDirections(p.it, parts[0].it)
          ? named_(testDetailsButton(i && line.title ? { ...p.it, steps: null } : p.it, t.items, numbers), label || p.it.name) : null);
        const { grid, fields } = lineGrid(rows, line, (x, i) => {
          const p = x.p, it = p.it, label = line.labels[i], own = line.ownLimits(x);
          return { name: label ? el("span", { class: "qa-line-name" }, label) : null, info: i || !line.title ? detailsOf(p, i, label) : null,
            under: own ? el("span", { class: "qa-limits qa-limits-under" }, own) : null, note: p.note,
            chooser: it.type === "choice" && !!deviceKindOf(it), answer: p.control,
            // (as in a row of its own: a baseline is a number alone, the unit is in its column)
            baseline: it.type === "numeric" ? refCell(it, "") : it.type === "boolean" || it.type === "status" ? null : el("span", { class: "muted" }, "—"),
            unit: it.type === "numeric" ? p.unit || null : null, warn: qaLimitCell(it, "warn"), action: qaLimitCell(it, "fail"),
            result: p.statusCell, comment: p.comment, title: it.name };
        }, line.title ? named_(testDetailsButton(parts[0].it, t.items, numbers), line.title) : null);
        parts.forEach((p, i) => { p.entry.field = fields[i]; });
        parts[0].noteToggle.addEventListener("click", () => parts.forEach((p) => { p.comment.hidden = false; }));   // the + opens every note
        const cell = el("td", { class: "qa-measured qa-shared-cell qa-line-cell", colspan: QA_SHARED_COLUMNS.length }, grid);
        // (Its history and trend follow the first test with limits, then the first with a baseline, then the first number.)
        const main = (line.judged.find((x) => x.limits.warn != null || x.limits.fail != null) || line.judged[0] || rows.find((x) => x.test.type === "numeric") || rows[0]).p;
        return { main, cell, label: null, history: parts.filter((p) => p.it.type === "numeric").length > 1 ? el("div", { class: "qa-shared-name" }, shortName(main.it)) : null };
      };
      // An X / Y / Z group (with its 3D), or an X / Y pair, is one row of the table laid out like tests on one row, each
      // axis a line of its own on the table's columns (Brook, 2026-11-29: "X Y and Z should still look tabular"): the
      // group's name, with its ⓘ, at the left; then X, Y, Z and 3D, each with its baseline, its box under Measured, its
      // unit, its limits and its verdict in their columns. The 3D's ⓘ says how it is worked out.
      const axisLines = (parts) => {
        const rows = parts.map((p) => ({ test: p.it, unit: p.unit, limits: p.it.limits, p }));
        const judgedRows = rows.filter((x) => x.test.type === "numeric" && ["expected", "warn", "fail"].some((k) => (x.limits || {})[k] != null));
        const limitsText = (x) => qaLimitsLine(x.limits, x.unit)?.textContent || null;
        // (Limits every axis that has them shares are said once, under the name; a 3D with none of its own does not count.)
        const texts = [...new Set(judgedRows.map(limitsText).filter(Boolean))], shared = texts.length === 1 ? texts[0] : null;
        const line = { title: groupName, labels: parts.map((p) => p.it.axisLabel), limits: shared, fromDevice: () => false };
        const named = (button, name) => { if (button) for (const key of ["title", "aria-label"]) button.setAttribute(key, `${button.getAttribute(key)}: ${name}`); return button; };
        const { grid, fields } = lineGrid(rows, line, (x) => {
          const p = x.p, it = p.it, own = judgedRows.includes(x) && limitsText(x) !== shared ? limitsText(x) : null;
          return { name: el("span", { class: "qa-line-name" }, it.axisLabel),
            info: derivedExplanation(it, t.items, numbers) || addsDirections(it, members[0]) ? named(testDetailsButton({ ...it, steps: null }, t.items, numbers), it.axisLabel) : null,
            under: own ? el("span", { class: "qa-limits qa-limits-under" }, own) : null, note: p.note, chooser: false, answer: p.control,
            baseline: it.type === "numeric" ? refCell(it, "") : null, unit: it.type === "numeric" ? p.unit || null : null,
            warn: qaLimitCell(it, "warn"), action: qaLimitCell(it, "fail"), result: p.statusCell, comment: p.comment, title: it.name };
        }, [...title.childNodes].filter((n) => !(n.nodeType === 1 && n.tagName === "STRONG")));   // (the group's ⓘ, beside its name)
        parts.forEach((p, i) => { p.entry.field = fields[i]; });
        parts[0].noteToggle.addEventListener("click", () => parts.forEach((p) => { p.comment.hidden = false; }));   // the + opens every note
        const main = parts.find((p) => p.it.type === "numeric" && ["warn", "fail"].some((k) => (p.it.limits || {})[k] != null)) || parts.find((p) => p.it.type === "numeric") || parts[0];
        return { main, cell: el("td", { class: "qa-measured qa-shared-cell qa-line-cell", colspan: QA_SHARED_COLUMNS.length }, grid), label: null, history: null };
      };
      const groups = matrix ? matrix.rows.map((r) => Object.assign(r.cells.filter(Boolean), { matrixRow: r }))
        : firstHeader === "Test" ? sharedRows(members, numbers) : axisRow ? [members] : members.map((it) => [it]);
      const trRows = groups.map((group) => {
        const parts = group.map((it) => { drawn.add(it.test_id); return { it, unit: it.unit && it.unit !== "unitless" ? it.unit : "", ...buildEntry(it) }; });
        const line = firstHeader === "Test" && parts.length > 1 ? lineRow(parts) : axisOwnRow ? axisLines(parts) : null;
        const { it, unit, control, comment, noteToggle, note, statusCell } = parts[0];   // what the row's own cells show
        const shared = line || (parts.length > 1 || matrix ? sharedCells(parts, group.matrixRow) : null), main = shared ? shared.main : parts[0];
        noteToggle.textContent = "+"; noteToggle.title = "Add comment"; noteToggle.setAttribute("aria-label", `Add comment for ${shared ? parts.map((p) => p.it.name).join(", ") : it.name}`); noteToggle.className = "icon-btn note-btn";   // the note box appears on demand
        const chart = el("tr", { class: "quick-trend", hidden: true }, el("td", { colspan: QA_COLUMNS.length }));
        // In a group the directions are beside its title; a row repeats them only when its own differ. A calculation keeps its ⓘ.
        const details = shared ? null : firstHeader === "Test" || derivedExplanation(it, t.items, numbers) || addsDirections(it, members[0]) ? testDetailsButton(firstHeader === "Test" ? it : { ...it, steps: null }, t.items, numbers) : null;
        // A test is one line: its limits are in the Warning ± and Action ± columns. The line under its name says them
        // only while both columns are hidden (app.css, .qa-no-limit-cols).
        blockEntries.push(...parts.map((p) => p.entry));
        const under = shared || (firstHeader !== "Test" && titleLimits) ? null : limitsLine(it, unit);
        if (under) under.classList.add("qa-limits-under");
        const limitCell = (key) => qaLimitCell(it, key);
        // The quick trend: this test's; on an X / Y / Z row, every axis (and the 3D), one under another.
        const trended = axisTrend ? parts.filter((p) => p.it.type === "numeric") : [main];
        const trend = el("button", { type: "button", class: "icon-btn", title: "Show the trend here", onclick: () => {
          const series = trended.map((p) => ({ label: axisTrend ? p.it.axisLabel : p.it.name, points: (history[p.it.test_id] || []).slice(-60).map((pt) => (p.it.limits?.criterion ? { ...pt, criterion: p.it.limits.criterion } : pt)) })).filter((x) => x.points.length);
          if (!series.length) return toast("No results yet for this test.", true);
          if (chart.hidden) chart.firstChild.replaceChildren(
            el("div", { class: "row" }, el("strong", {}, matrix ? `${groupName} · ${group.matrixRow.label}` : axisTrend ? groupName : label(main.it)), el("span", { class: "spacer" }),
              el("a", { class: "small", href: `#/trends?machine_id=${t.machine.id}&list=${t.assignment.id}&test_id=${main.it.test_id}&range=365` }, "Full trend")),
            seriesChart(series, main.unit, { small: true, yLabel: yAxisLabel(trended.map((p) => p.it.name)) }));
          chart.hidden = !chart.hidden;
        } }, trendIcon(16));
        const row = el("tr", {'data-qa-entry':parts[0].it.test_id, class: matrix ? "qa-axis-row qa-matrix-row" : axisOwnRow ? "qa-line-row qa-axis-lines" : axisRow ? "qa-axis-row" : line ? "qa-line-row" : null},
          numberCell(it),
          shared && shared.label ? shared.label : null,
          shared ? shared.cell : el("td", { class: "qa-label" }, el("div",{class:"qa-test-title"},el("div",{class:"qa-test-name"},firstCell(it, details)),details), under, note),
          // A Pass / Fail test needs no unit or baseline: its buttons say both.
          // null, not "": an empty cell must stay :empty so the card layout drops its label too.
          shared ? null : el("td", { class: "qa-unit", "data-label":"Unit" }, it.type === "numeric" ? unit || null : null),
          // (The Unit column says the unit: the baseline and the limits are numbers alone, as on a worksheet.)
          shared ? null : el("td", { class: "num qa-baseline", "data-label":"Baseline" }, it.type === "numeric" ? refCell(it, "") : it.type === "boolean" || it.type === "status" ? null : el("span", { class: "muted" }, "—")),
          shared ? null : el("td", { class: "qa-measured" }, control),
          shared ? null : el("td", { class: "num qa-warn", "data-label":"Warning ±" }, limitCell("warn")),
          shared ? null : el("td", { class: "num qa-action", "data-label":"Action ±" }, limitCell("fail")),
          shared ? null : el("td", {class:"qa-result", "data-label":"Result"}, statusCell),
          el("td", { class: "qa-directions", "data-label": "Directions" }, directionsCell(it)),
          el("td", { class: "qa-comment" }, noteToggle, shared ? null : comment),
          el("td", { class: "history-cell" }, !dates.length ? el("span", { class: "muted small" }, "—")
            : axisTrend ? trended.map((p) => el("div", { class: "qa-axis-history" }, el("div", { class: "qa-shared-name" }, p.it.axisLabel), histChips(p.it, p.unit)))   // each axis its own
            : [shared?.history, histChips(main.it, main.unit)]),
          el("td", {class:"qa-trends"}, main.it.type === "numeric" ? trend : null));   // a trend only for a measured value
        for (const p of parts) { p.entry.row = row; p.entry.chart = chart; if (shared) p.entry.rowEntries = parts.map((x) => x.entry); }
        const extras = el('td', {class:'qa-phone-extras', colspan:QA_COLUMNS.length});
        orderMeasurementRow(row);
        row.append(extras);
        const secondary = ['qa-comment','history-cell','qa-trends'].map(name=>[...row.children].find(c=>c.classList.contains(name)));
        secondary.forEach((cell,index) => {
          cell.classList.add('qa-secondary');
          if (!cell.firstChild) return;   // nothing to show (no trend for a Pass / Fail test): no empty field on phones
          const field = el('div', {class:'qa-phone-field'}, el('strong', {class:'small muted'}, ['Comment','History','Trends'][index]));
          const content = el('div', {class:'qa-phone-field-content'});
          while (cell.firstChild) content.append(cell.firstChild);
          field.append(content);
          cell.append(field);
        });
        phoneDrawer(extras, secondary.filter(cell=>cell.firstChild).map(cell=>cell.firstChild), 'Comment, history & trends');
        return [row, chart];
      });
      // A matrix's head row: what its rows are (Energy, Gantry), then each column's name, its ⓘ where its tests have a
      // calculation or directions of their own, and the baseline and limits they share. (The block's number cell is
      // with its first row shown, as in every block: the form moves it when rows are hidden.)
      const matrixHeadCell = matrix ? sharedCell([]) : null;   // the same cell a row of fields has (its span is said once, there)
      if (matrix) {
        matrixHeadCell.firstChild.style.setProperty("--qa-fields", matrix.columns.length);
        matrixHeadCell.firstChild.append(el("div", { class: "qa-matrix-rowlabel" }, el("span", { class: "qa-matrix-rowhead" }, matrix.rowHeader)),
          ...matrix.columns.map((col) => {
            const info = derivedExplanation(col.first, t.items, numbers) || addsDirections(col.first, members[0]) ? testDetailsButton({ ...col.first, steps: null }, t.items, numbers) : null;
            if (info) for (const key of ["title", "aria-label"]) info.setAttribute(key, `${info.getAttribute(key)}: ${col.label}`);
            const shared = [col.baseline, col.limits].filter(Boolean).join(" · ");
            return el("div", { class: "qa-shared-field" }, el("div", { class: "qa-shared-name" }, el("span", {}, col.label), info), el("div"),
              el("div", { class: "qa-shared-more" }, shared ? el("div", { class: "qa-shared-info" }, el("span", { class: "qa-limits" }, shared)) : null));
          }));
      }
      const matrixHead = !matrix ? null : el("tr", { class: "qa-axis-row qa-matrix-row qa-matrix-head" },
        el("td", { class: "qa-n" }), matrixHeadCell, el("td", { class: "qa-directions" }), el("td", { class: "qa-comment" }), el("td", { class: "history-cell" }), el("td", { class: "qa-trends" }));
      const tableEl = el("table", { class: `measure-table${category==='HDR treatment-day QA'?' hdr-qa-table':''}${firstHeader === "Axis" || matrix ? " axis-table" : ""}${matrix ? " matrix-table" : ""}${firstHeader !== "Test" ? " energy-table" : ""}` },
          el("thead", {}, el("tr", { class: "qa-col-names" }, qaHeaders(axisRow || matrix ? "Test" : firstHeader)),   // collapsed under a table with the same columns (qaHeadings)
            dates.length ? qaDatesRow(dates.map(dateSlot)) : null),
          el("tbody", {}, matrixHead, trRows.flat()));
      // A matrix's row names take the room their longest needs, the same in every row ("Polystyrene (1 o'clock) [HU]"),
      // up to a limit past which they wrap; 8.5em at least, as before.
      if (matrix) tableEl.style.setProperty("--qa-rowlabel", `${Math.min(16, Math.max(8.5, 0.62 * Math.max(...matrix.rows.map((r) => r.label.length))))}em`);
      // Axis and energy tables carry the shared limits in their title rather than on every row; an X / Y / Z row's
      // title also carries the baseline its axes share.
      if (title && firstHeader !== "Test" && !axisOwnRow) {
        title.prepend(el("span", { class: "measure-n" }, numbers.get(members[0].test_id) || ""));
        const shared = [titleBaseline, titleLimits].filter(Boolean);
        if (shared.length) title.append(el("span", { class: `qa-limits${limitCells ? " qa-limits-under" : ""}` }, shared.join(" · ")));
      }
      const block = el("div", { class: "measure-block" }, axisOwnRow ? null : title, directions, el("div", { class: "table-wrap measure-wrap" }, tableEl));
      // A table of several energies or spots that a file fills starts closed (Brook, 2026-11-26: "don't automatically
      // show it … I'm trying to reduce the amount of scrolling"): one line, its name and its verdict, the worst row
      // named when one is not PASS. A click on the line opens the rows; nothing opens by itself.
      if (title && limitCells && firstHeader !== "Test" && blockEntries.length > 1 && blockEntries.every((e) => e.input.readOnly && e.input.placeholder === "from file")) {
        const summary = el("span", { class: "measure-summary", role: "status" });
        // (Brook, 2026-11-29: "Instead of show, just use a plus sign": + opens the rows, − closes them; the button is still
        // named for what it does, for a screen reader and on hover.)
        const toggle = el("button", { type: "button", class: "measure-toggle", "aria-expanded": "false", title: "Show the results", "aria-label": "Show the results" }, "+");
        const setOpen = (open) => {
          block.classList.toggle("measure-closed", !open);
          toggle.setAttribute("aria-expanded", String(open)); toggle.textContent = open ? "−" : "+";
          for (const key of ["title", "aria-label"]) toggle.setAttribute(key, open ? "Hide the results" : "Show the results");
          if (block.parentElement) qaHeadings(block.parentElement.querySelectorAll(".measure-block"));
        };
        title.addEventListener("click", (event) => { if (event.target === toggle || !event.target.closest("button, a, input, select")) setOpen(block.classList.contains("measure-closed")); });
        (title.querySelector(".qa-limits") || { before: (...nodes) => title.append(...nodes) }).before(summary, toggle);
        block.classList.add("measure-closable", "measure-closed");
        block.qaOpen = setOpen;
        // The table's result on its closed line (Brook, 2026-11-30: "pass if everything passes or fail if anything
        // fails … there without expanding"): its worst verdict alone; which row, and by how much, is on hover and in
        // the rows. A table not yet complete says how many of its rows are in.
        block.qaSummary = () => {
          const rows = blockEntries.map((e) => ({ e, s: e.status() })), answered = rows.filter((x) => x.s);
          if (!answered.length) { summary.replaceChildren(el("span", { class: "muted small" }, "from file")); return; }
          const out = answered.filter((x) => x.s === "warn" || x.s === "fail").sort((a, b) => STATUS_RANK[b.s] - STATUS_RANK[a.s]);
          const worst = out.length ? out[0].s : answered.some((x) => x.s === "pass") ? "pass" : "recorded";
          summary.title = out.map((x) => `${tableParts(x.e.item.name).rowLabel}: ${STATUS_LABEL[x.s]} ${deviationText(Number(QADerived.value(x.e.input)), x.e.item.limits, unitOf(x.e.item))?.textContent || ""}`.trim()).join("\n");
          summary.replaceChildren(...present([chip(worst),
            answered.length < rows.length ? el("span", { class: "muted small" }, `${answered.length} of ${rows.length}`) : null]));
        };
        block.qaSummary();
      }
      layoutQaTable(tableEl, "perform");   // the person's columns; names the block's columns (data-cols) for qaHeadings
      fitQaTable(tableEl);
      return block;
    };
    const shortName = (it) => it.name.startsWith(category + " – ") ? it.name.slice(category.length + 3) : qaDisplayName(it);
    // Single measurements that follow one another share one table; the row carries the number, name and directions.
    let pending = [];
    const foldAxes = (list) => {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const a = axisParts(list[i].name), b = axisParts((list[i + 1] || {}).name), c = axisParts((list[i + 2] || {}).name);
        if (a && b && c && a.axis === "X" && b.axis === "Y" && c.axis === "Z" && a.base === b.base && b.base === c.base) {
          const next = list[i + 3];
          const calc = next && /\[calc: 3d-offset\]/.test(next.description || "") ? next : null;
          out.push({ axes: [list[i], list[i + 1], list[i + 2]].map((it, k) => ({ ...it, axis: "XYZ"[k] })), calc, base: a.base, unitTag: a.unitTag });
          i += calc ? 3 : 2;
        } else out.push(list[i]);
      }
      return out;
    };
    // Tests on one row ("Same row as the test above") named for the axes of one thing ("…: X offset [mm]", "…: Y offset
    // [mm]") are a titled block like an X / Y / Z group (Brook, 2026-11-20: the name, then "X: [ ] Y: [ ]" on the row
    // below). Any other tests on one row are one line of the table around them (lineRow).
    const foldJoined = (list) => {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const group = [list[i]], same = (it) => it && !it.axes && numbers.joined?.has(it.test_id) && numbers.get(it.test_id) === numbers.get(list[i].test_id);
        if (!list[i].axes) while (same(list[i + group.length])) group.push(list[i + group.length]);
        const named = group.length > 1 ? joinedNames(group.map(shortName)) : null;
        if (named && named.axes) { out.push({ joined: group, title: named.title, labels: named.axes }); i += group.length - 1; } else out.push(list[i]);
      }
      return out;
    };
    const flush = () => {
      if (!pending.length) return;
      let plain = [];
      const emitPlain = () => {
        if (plain.length) rows.push(measureTable(plain, { firstHeader: "Test", title: null, directions: null, label: shortName,
          firstCell: (it, details) => qaTestName(it, shortName(it), details) }));
        plain = [];
      };
      for (const m of foldJoined(foldAxes(pending))) {
        if (m.joined) {
          emitPlain();
          rows.push(measureTable(m.joined.map((it, k) => ({ ...it, axisLabel: m.labels[k] })), {
            firstHeader: "Axis", joined: true,
            title: el("div", { class: "measure-title" }, el("strong", {}, m.title), performDirections(m.joined[0], m.title, m.joined, numbers.get(m.joined[0].test_id))),
            directions: null, groupDirections: directionsText(m.joined[0]), groupName: m.title,
            label: (it) => it.name, firstCell: (it) => el("strong", {}, it.axisLabel),
          }));
          continue;
        }
        if (!m.axes) { plain.push(m); continue; }
        emitPlain();
        // An X / Y / Z offset (and its 3D magnitude) as a titled table with one row per axis, like the Sphinx tables.
        const members = [...m.axes.map((it, k) => ({ ...it, axisLabel: "XYZ"[k] })), ...(m.calc ? [{ ...m.calc, axisLabel: "3D" }] : [])];
        rows.push(measureTable(members, {
          firstHeader: "Axis",
          title: el("div", { class: "measure-title" }, el("strong", {}, m.base, m.unitTag ? ` ${m.unitTag}` : ""),
            performDirections(m.axes[0], `${m.base}${m.unitTag ? ` ${m.unitTag}` : ""}`, m.calc ? [...m.axes, m.calc] : m.axes, numbers.get(m.axes[0].test_id))),
          directions: null, groupDirections: directionsText(m.axes[0]), groupName: `${m.base}${m.unitTag ? ` ${m.unitTag}` : ""}`,
          label: (it) => `${m.base} ${it.axisLabel}`,
          firstCell: (it) => el("strong", {}, it.axisLabel),
        }));
      }
      emitPlain();
      pending = [];
    };
    for (const item of items) {
      if (drawn.has(item.test_id)) continue;
      if (!grouped.has(item.test_id)) { pending.push(item); continue; }
      flush();
      const mp0 = tableParts(item.name);
      const family = families.get(tableKey(item, mp0)).slice().sort((a, b) => a.mp.sortKey - b.mp.sortKey);
      const columns = mp0.block !== undefined ? [...new Set(family.map((f) => f.mp.column))] : [];
      if (columns.length > 1) {
        // Several values per row (charge and dose; position, σx, σy, skewness): a column each, named in a head row.
        const columnLabel = (f) => [f.mp.column.replace(/^[a-z]/, (c) => c.toUpperCase()), f.mp.unitTag].filter(Boolean).join(" ");   // "Charge [nC]"; "σx [%]" as it is
        const cellOf = new Map(family.map((f) => [f, { ...f.item, axisLabel: columnLabel(f) }]));
        const byRow = new Map();
        for (const f of family) { if (!byRow.has(f.mp.rowLabel)) byRow.set(f.mp.rowLabel, new Map()); byRow.get(f.mp.rowLabel).set(f.mp.column, cellOf.get(f)); }
        const matrix = { rowHeader: mp0.rowHeader,
          columns: columns.map((c) => { const of = family.filter((f) => f.mp.column === c); return { label: columnLabel(of[0]), first: of[0].item, tests: of.map((f) => f.item) }; }),
          rows: [...byRow].map(([rowLabel, cells]) => ({ label: rowLabel, cells: columns.map((c) => cells.get(c) || null) })) };
        const ordered = matrix.rows.flatMap((r) => r.cells.filter(Boolean));
        rows.push(measureTable(ordered, {
          firstHeader: mp0.rowHeader, matrix,
          title: el("div", { class: "measure-title" }, el("strong", {}, mp0.block), performDirections(item, mp0.block, ordered, numbers.get(ordered[0]?.test_id))),
          directions: null, groupDirections: directionsText(item), groupName: mp0.block,
          firstCell: (it) => el("strong", {}, tableParts(it.name).rowLabel),
          label: (it) => `${mp0.block} · ${tableParts(it.name).rowLabel} · ${it.axisLabel}`,
        }));
        continue;
      }
      rows.push(measureTable(family.map((f) => f.item), {
        firstHeader: mp0.rowHeader ?? "Energy",
        title: el("div", { class: "measure-title" }, el("strong", {}, mp0.metricLabel), performDirections(item, mp0.metricLabel, family.map((f) => f.item), numbers.get(family[0].item.test_id))),
        directions: null, groupDirections: directionsText(item),
        firstCell: (it) => el("strong", {}, tableParts(it.name).rowLabel),
        label: (it) => { const mp = tableParts(it.name); return `${mp.rowLabel} · ${mp.metricLabel}`; },
      }));
    }
    flush();
    const summary = el("span", { class: "section-summary" });
    const box = el("details", { class: "card section", open: true }, el("summary", {}, el("strong", {}, categoryLabel(category)), sectionDirections(directionsOf.get(key) || [], categoryLabel(category)), summary), rows);
    sections.push({
      box, heading, entries, section,
      refresh() {
        const s = entries.map((e) => e.status());
        const req = entries.filter((e) => e.required);
        const left = req.filter((e) => !e.status()).length;
        const bad = s.filter((x) => x === "fail").length;
        const warn = s.filter((x) => x === "warn").length;
        summary.replaceChildren(...present([left ? `${left} to do` : entries.length ? "All done" : null,
          bad ? [" · ", chip("fail", `${bad} action`)] : null, warn ? [" · ", chip("warn", `${warn} warning`)] : null]));
      },
      settled() {
        return entries.every((e) => !e.required || e.status() === "pass" || e.status() === "recorded");
      },
    });
  }

  wireCalculations(inputs);
  window.QAExcel?.wire(inputs);
  const qaDate = el("input", { type: "date", value: today(), max: today(), "aria-label": "QA date" });
  const runComment = el("textarea", { placeholder: "Anything the reviewer should know" });
  let sourceRef = null;
  const sphinxInfo = el("div", { class: "small", role:"status", "aria-live":"polite" });
  const applySphinx = async (preview = null, automatic = false) => {
    const p = preview || await api("POST", `/api/assignments/${assignmentId}/sphinx/preview`, { file: state.sphinxFile });
    if (automatic && p.matched.some(m=>inputs.find(e=>e.item.test_id===m.test_id)?.input.value.trim())) {
      sphinxInfo.replaceChildren(el('div',{class:'import-summary'},el('strong',{},'Report ready'),el('div',{},p.filename),el('div',{},`Report date: ${p.qa_date} · ${p.matched.length} matching values`),el('p',{},'Your existing measurements have been kept.'),el('button',{type:'button',onclick:()=>applySphinx(p,false)},'Use measurements')));
      return false;
    }
    sourceRef = p.source_ref;
    if (!automatic) qaDate.value = p.qa_date;
    // Fields marked [auto: sphinx-finished] take the export's acquisition date and time.
    for (const e of inputs) {
      const mk = MARKER.exec(e.item.description || "");
      if (mk && mk[1] === "auto" && mk[2].trim() === "sphinx-finished") { e.input.value = String(p.finished || p.qa_date).replace("T", " "); e.input.dispatchEvent(new Event("input")); }
    }
    const byTest = Object.fromEntries(inputs.map((i) => [i.item.test_id, i]));
    for (const m of p.matched) {
      const entry = byTest[m.test_id];
      entry.input.value = m.value;
      entry.input.dispatchEvent(new Event("input"));
      entry.note.replaceChildren(m.limits_differ ? `File limits: ${limitsText(m.file_limits, entry.item.unit)}` : "");
    }
    // Fold away sections where everything passed so only what needs attention stays open.
    for (const s of sections) s.box.open = !s.settled();
    // A list with a Sphinx section keeps the measurements it names and leaves the rest of the file, as the daily does (the
    // server already leaves them out for it); another list may add what the file has and it lacks.
    const missing = sections.some((s) => /\bsphinx\b/i.test(s.section)) ? [] : p.unmatched;
    sphinxInfo.replaceChildren(el("div", {},
      el('div',{class:'import-summary'},el('strong',{},'Measurements imported'),el('div',{},p.filename),el('div',{},`Report date: ${p.qa_date} · ${p.matched.length} values filled`),importRemaining),
      p.duplicate_run ? el("div", { class: "error" }, "This file is already recorded as ", el("a", { href: `#/runs/${p.duplicate_run}` }, `run #${p.duplicate_run}`), ".") : null,
      missing.length ? el("div", { class: "row" }, `${missing.length} values in the file are not in this list.`,
        can("configure") ? el("button", { onclick: async () => {
          try {
            const r = await api("POST", `/api/assignments/${assignmentId}/sphinx/tests`, { file: state.sphinxFile });
            toast(`Added ${r.added.length} tests to the list`);
            state.applySphinxOnLoad = assignmentId;
            route();
          } catch (err) {
            toast(err.message, true);
          }
        } }, "Add them") : "Ask a physicist to add them.") : null));
    return true;
  };
  const sphinxFile = el("input", { type: "file", accept: ".xls,.csv,.pdf", "aria-label": "Measurement file" });
  sphinxFile.addEventListener("change", async () => {
    if (!sphinxFile.files[0]) return;
    await useUpload(await readFileBase64(sphinxFile.files[0]));
  });
  const hdrPreview=async upload=>{
    if(!/\.pdf$/i.test(upload.name))throw Error('Choose an HDR Daily QA PDF.');
    const bytes=Uint8Array.from(atob(upload.data),c=>c.charCodeAt(0));
    const parsed=await QAHdrDaily.parse(bytes,upload.name,message=>sphinxInfo.textContent=message);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    const ref='hdrpdf:'+digest;
    const matched=t.items.filter(i=>Object.hasOwn(parsed.values,i.name)&&!QADerived.read(i.description)).map(i=>({test_id:i.test_id,name:i.name,type:i.type,value:parsed.values[i.name],unit:i.unit}));
    if(!matched.length)throw Error('No readable measurements match this HDR list.');
    const runs=await api('GET','/api/runs?limit=400');
    return {...parsed,hdr:true,matched,source_ref:ref,duplicate_run:runs.find(r=>r.source_ref===ref)?.id||null};
  };
  const reviewHdr=async(upload,preview,automatic)=>{
    const p=preview?.hdr?preview:await hdrPreview(upload);
    if(p.duplicate_run)throw Error('This HDR PDF was already submitted.');
    const date=el('input',{type:'date',value:p.qa_date,max:today(),'aria-label':'HDR report QA date',required:true});
    const warnings=p.unread_checkboxes?el('p',{class:'muted'},`${p.unread_checkboxes} checkbox(es) could not be identified clearly and will stay unanswered.`):null;
    const show=()=>modal('Review HDR Daily QA PDF',el('div',{},el('p',{},'Review these recognized values before filling the form.'),field('QA date',date),warnings,table(['Test','Recognized value'],p.matched.map(m=>el('tr',{},el('td',{},m.name),el('td',{},m.type==='boolean'?(m.value?'Pass':'Fail'):`${m.value} ${m.unit||''}`))))),async()=>{
      if(!date.value||date.value>today())throw Error('Choose a valid QA date.');
      for(const m of p.matched){const e=inputs.find(x=>x.item.test_id===m.test_id);if(automatic&&e.input.value.trim())continue;e.input.value=m.type==='boolean'?(m.value?'pass':'fail'):String(m.value);e.input.dispatchEvent(new Event('input'));}
      qaDate.value=date.value;qaDate.dispatchEvent(new Event('change'));sourceRef=p.source_ref;
      sphinxInfo.replaceChildren(el('div',{class:'import-summary'},el('strong',{},'Measurements imported'),el('div',{},upload.name),el('div',{},`Report date: ${date.value} · ${p.matched.length} values filled`),importRemaining));
      toast('HDR Daily QA values filled');
    },'Fill recognized values');
    if(automatic){sphinxInfo.replaceChildren(el('span',{},`HDR report ready: ${upload.name}. `),el('button',{type:'button',onclick:show},'Review PDF values'));return false;}
    sphinxInfo.replaceChildren(el('span',{},`Report ready: ${upload.name} · ${p.qa_date}. `),el('button',{type:'button',onclick:show},'Review PDF values'));
    show();return true;
  };
  const useUpload = async (upload, preview = null, automatic = false) => {
    try {
      sphinxInfo.textContent=`Reading ${upload.name}…`;
      if(QAHdrDaily.supported(t))return await reviewHdr(upload,preview,automatic);
      if(/\.pdf$/i.test(upload.name)&&!t.items.some(i=>(i.description||'').includes('[rule: wl-max-delta]')))throw Error('This QA list does not use a Winston–Lutz PDF. Choose a file supported by this list.');
      state.sphinxFile = upload;
      return await applySphinx(preview, automatic);
    } catch (err) {
      sphinxInfo.replaceChildren(el("span", { class: "error" }, err.message));
    }
  };
  const autoLine = t.assignment.import_folder && browserFolders() ? el("div") : null;
  if (window.QAExcel?.supported(t)) app.append(monthlyWorkbookTools(t, inputs, qaDate));
  // The section a Sphinx file fills: the daily's Sphinx Measurements, the monthly's Spot Characteristics / Sphinx (Brook,
  // 2026-11-30: "For the sphinx, just assume its the same as the daily").
  const sphinxSection=sections.find(section=>/\bsphinx\b/i.test(section.section))||null;
  // One row: what the import does, and how a Sphinx report is read, open from its ⓘ.
  const importHelp=infoPopup(el('div',{},
    el('p',{},QAHdrDaily.supported(t)?'Import the HDR Daily QA PDF and review its values.':'Choose a report to fill matching measurements. Any remaining tests can be completed below.'),
    sphinxSection?[
    el('p',{},'Use a Sphinx report export (.xls or Sphinx-format .csv). This reader expects the report’s Setup headings and measurement rows; it does not accept arbitrary CSV column layouts.'),
    el('p',{},'For each row, it identifies the measurement name, energy/spot, warning/action limits, reference, and measured Result. Only the Result fills the answer. Matching uses the measurement and nominal energy, so small energy-label differences and uniquely matched spot renumbering do not create new tests.'),
    el('p',{},'The selected machine’s saved baseline and limits determine pass/fail. Imported reference values and the file’s own verdict do not replace them. Only matching template tests are filled; the remaining answers stay for you to complete.')]:null),sphinxSection?'How Sphinx imports work':'About importing');
  const fileCard = el("div", { class: "card step qa-import" }, el('div',{class:'row'},el("strong", {}, sphinxSection ? "Import Sphinx Measurements" : "Import measurements"),importHelp,sphinxFile),
    autoLine, sphinxInfo);
  if (!t.items.length) {
    app.append(el("div", { class: "card empty" }, "This QA list contains 0 tests. You can submit it for review.",
      can("configure") ? el("a", { href: `#/queues/${t.queue.id}` }, " Add tests") : null));
  }
  // Sphinx reports belong in the measurement section they fill.
  const customBlocks=(t.queue.import_blocks||[]).filter(b=>!(b.reader==='sphinx'&&sphinxSection)&&!(b.reader==='hdr'&&QAHdrDaily.supported(t)));
  if(!sphinxSection&&(!customBlocks.length||QAHdrDaily.supported(t)||t.items.some(i=>(i.description||'').includes('[rule: wl-max-delta]'))))app.append(fileCard);
  app.append(...customBlocks.map(block=>mappedImportCard(block,t,inputs,qaDate,refresh)));
  app.append(finishedMessage);
  app.append(...sections.flatMap((x) => [x.heading,x.box]).filter(Boolean));   // a null would append as the text "null"
  // The Sphinx import is part of the Sphinx Measurements section: under its title (and its directions), above its
  // tables (Brook, 2026-11-20: the section first, then "Import Sphinx Measurements").
  if (sphinxSection) { const title = sphinxSection.box.firstElementChild; if (title && title.after) title.after(fileCard); else sphinxSection.box.append(fileCard); }
  // The XRV and Zebra imports, each under the title of the section whose tests it fills, as the Sphinx one is.
  for (const kind of ["xrv", "zebra"]) {
    const filled = inputs.filter((e) => beamFileRole(e.item)?.kind === kind && e.input.readOnly);
    if (!filled.length) continue;
    const card = beamFileCard(kind, filled, history), section = sections.find((s) => s.entries.includes(filled[0]));
    const title = section?.box.firstElementChild;
    if (title?.after) title.after(card); else (section?.box || app).append(card);
  }
  const error = el("p", { class: "error" });
  const submit = el("button", { class: "primary", onclick: async () => {
    error.textContent = "";
    submit.disabled = true;
    try {
      const results = inputs.map((i) => ({ test_id: i.item.test_id, value: QADerived.value(i.input).trim(), comment: i.comment.value }));
      autosaveStopped = true;
      clearTimeout(autosaveTimer);
      await draftWrites;
      // The submit clears this form's draft in the same save (clear_draft); a server that does not say it did
      // (draft_cleared) is asked separately, as before.
      const result = await api("POST", `/api/assignments/${assignmentId}/runs`, { qa_date: qaDate.value, comment: runComment.value, results, source_ref: sourceRef, clear_draft: true });
      if (result.draft_cleared !== true) await api("POST", `/api/assignments/${assignmentId}/draft/clear`, {}).catch(() => {});
      toast(`Submitted. Overall: ${capitalize(result.overall)}`);
      location.hash = `#/runs/${result.id}?from=perform`;   // the way back is Perform QA
    } catch (err) {
      autosaveStopped = false;
      error.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  } }, "Submit for review");
  app.append(el("details", { class: "card" }, el("summary", {}, "Notes for the reviewer"), runComment), error);
  // Mark in Progress saves what has been entered so far (per user and list) without submitting; it is restored when the page is opened again.
  const draftNote = el("span", { class: "muted small" });
  let autosaveTimer, autosaveStopped = false;
  let draftWrites = Promise.resolve();
  const persistDraft = () => {
    if (autosaveStopped) return draftWrites;
    const data = { qa_date: qaDate.value, comment: runComment.value,
      results: inputs.map((i) => ({ test_id: i.item.test_id, value: QADerived.value(i.input), comment: i.comment.value })) };
    draftNote.textContent = "Saving…";
    draftWrites = draftWrites.catch(() => {}).then(async () => {
      const saved = await api("PUT", `/api/assignments/${assignmentId}/draft`, data);
      draftNote.textContent = `Saved ${saved.saved_at.slice(11, 19)}`;
    }).catch((err) => { draftNote.textContent = "Not saved - use Mark in Progress"; toast(err.message, true); });
    return draftWrites;
  };
  const queueAutosave = () => {
    if (autosaveStopped) return;
    clearTimeout(autosaveTimer);
    draftNote.textContent = "Unsaved changes";
    autosaveTimer = setTimeout(persistDraft, 600);
  };
  const saveDraft = el("button", { type: "button", class: "save-draft", onclick: async () => {
    clearTimeout(autosaveTimer);
    saveDraft.disabled = true;
    const gen = routeGen;
    await persistDraft();
    saveDraft.disabled = false;
    // Saved: back to Perform QA, where the list is opened again to finish it (not if another page was opened meanwhile).
    // Not saved: stay; the note and toast say so.
    if (/^Saved/.test(draftNote.textContent)) { toast("Saved for later"); if (gen === routeGen) location.hash = "#/perform-qa"; }
  } }, "Mark in Progress");
  const footer = el("div", { class: "submit-bar" }, el("label", { class: "inline" }, "QA date ", qaDate), progress, overallChip,
    el("div", { class: "spacer" }), draftNote, el("a", { class: "button", href: "#/perform-qa" }, "Cancel"), saveDraft, submit);
  app.append(footer);
  // On a phone Mark in Progress stays beside Submit; the date, the draft note and Cancel go in the drawer.
  phoneDrawer(footer, [footer.children[0], draftNote, footer.children[5]], 'Date & draft options');
  refresh();
  try {
    const draft = await api("GET", `/api/assignments/${assignmentId}/draft`);
    if (draft) {
      const byTest = Object.fromEntries(inputs.map((i) => [i.item.test_id, i]));
      for (const r of draft.results || []) {
        const e = byTest[r.test_id];
        if (!e) continue;
        if (r.value !== undefined && r.value !== null && r.value !== "") { e.input.value = r.value; e.input.dispatchEvent(new Event("input")); }
        if (r.comment) e.comment.value = r.comment;
      }
      if (draft.qa_date) qaDate.value = draft.qa_date;
      if (draft.comment) runComment.value = draft.comment;
      draftNote.textContent = `Saved ${String(draft.saved_at).slice(0, 16).replace("T", " ")}`;
      refresh();
      toast("Restored what was saved earlier.");
    }
  } catch (err) {
    console.error(err);
  }
  for (const control of [...inputs.flatMap((i) => [i.input, i.comment]), qaDate, runComment]) {
    control.addEventListener("input", queueAutosave);
    control.addEventListener("change", queueAutosave);
  }
  if (autoLine) autoLine.append(autoReadLine(assignmentId,useUpload,qaDate,QAHdrDaily.supported(t)?hdrPreview:null));
  // Programmatic imports also persist their filled measurements.
  if (applySphinxOnLoad && state.sphinxFile) await applySphinx();
}

function importSphinxDialog(a) {
  const files = el("input", { type: "file", accept: ".xls,.csv", multiple: true });
  const progress = el("p", { class: "muted small" });
  modal(`Import Sphinx files: ${a.queue_name}`, el("div", {},
    el("p", { class: "muted" }, "Each file becomes a run with the values, limits and Sphinx verdicts recorded in that file. Files already imported are skipped, and tests not yet in the queue are added."),
    field("Sphinx .xls exports", files),
    el("br"),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "historical", checked: true }), "Historical records (no review needed)"),
    progress), async (data) => {
    const list = [...files.files];
    if (!list.length) throw new Error("Choose one or more files.");
    const summary = { imported: [], skipped: [] };
    for (let i = 0; i < list.length; i += 25) {
      progress.textContent = `Importing ${i + 1}–${Math.min(i + 25, list.length)} of ${list.length}…`;
      const batch = await Promise.all(list.slice(i, i + 25).map(readFileBase64));
      const r = await api("POST", `/api/assignments/${a.id}/sphinx/import`, { files: batch, historical: data.historical });
      summary.imported.push(...r.imported);
      summary.skipped.push(...r.skipped);
    }
    const failed = summary.imported.filter((r) => r.overall === "fail").length;
    modal("Import finished", el("div", {},
      el("p", {}, `${summary.imported.length} run(s) imported, ${failed} with a failing result. ${summary.skipped.length} file(s) skipped.`),
      summary.skipped.length ? el("ul", { class: "small" }, summary.skipped.map((s) => el("li", {}, `${s.file}: ${s.reason}`))) : null),
    async () => {}, "OK");
    route();
  }, "Import");
}

// ---------------------------------------------------------------------------
// Queues and test library
// ---------------------------------------------------------------------------

// Schedule one list on machines: every ticked machine runs this same list (no copies).
async function scheduleDialog(list, machines, schedules) {
  if (!schedules) { const all = await api("GET", "/api/assignments"); schedules = machines.flatMap((m) => machineSchedules(all, m.id)); }
  const existing = new Map(schedules.filter((a) => a.queue_id === list.id).map((a) => [a.machine_id, a]));
  const on = new Set([...existing.values()].filter((a) => a.active).map((a) => a.machine_id));
  const body = el("div", {},
    el("p", { class: "muted" }, `Tick machines to schedule "${list.name}". Untick a machine to pause its schedule; its results and settings are kept.`),
    el("div", { class: "form-grid" },
      field("Machines", el("div", { class: "machine-picks" }, machines.filter((m) => m.active).map((m) => el("label", { class: "check" },
        el("input", { type: "checkbox", name: "machines", value: String(m.id), checked: on.has(m.id), disabled: !!existing.get(m.id)?.archived }), m.name,
        existing.get(m.id)?.archived ? el("span", { class: "muted small" }, " (archived — restore in Setup QA)") : on.has(m.id) ? el("span", { class: "muted small" }, " (scheduled)") : null))), "wide")),
    el("div", { class: "schedule-part" }, scheduleForm(null)));
  modal(`Schedule ${list.name}`, body, async (data, form) => {
    const choices = [...body.querySelectorAll("[name=machines]")];
    const schedule = scheduleData(data, form);
    for (const control of choices) {
      if (control.disabled) continue;
      const machineId = Number(control.value), previous = existing.get(machineId);
      if (previous) {
        if (!!previous.active === control.checked) continue;
        await api("PUT", `/api/assignments/${previous.id}`, {
          frequency: previous.frequency, interval_days: previous.interval_days,
          weekdays: String(previous.weekdays).split(",").filter(Boolean).map(Number),
          start_date: previous.start_date, import_folder: previous.import_folder || "", active: control.checked,
        });
      } else if (control.checked) {
        await api("POST", "/api/assignments", { ...schedule, active: true, machine_id: machineId, queue_id: list.id });
      }
    }
    toast("Machine schedules saved");
    route();
  }, "Save");
}

// A separate list under a new name (its tests are copied, so it can then be changed on its own).
function copyDialog(source) {
  const body = el("div", {},
    el("p", { class: "muted" }, `Every test in "${source.name}" is copied into a new, separate list. "${source.name}" is not changed.`),
    el("div", { class: "form-grid" }, field("Name of the new list", el("input", { name: "name", required: true, value: `${source.name} (copy)` }), "wide")));
  modal(`Duplicate ${source.name}`, body, async (data) => {
    const r = await api("POST", `/api/queues/${source.id}/duplicate`, { name: data.name });
    toast("QA list created");
    location.hash = `#/queues/${r.id}`;
  }, "Duplicate");
}

// The page title (and, below it, a table's header row) stays pinned while scrolling.
function stickyHead() {
  const head = app.querySelector(".page-head");
  if (!head) return;
  head.classList.add("sticky-head");
  const set = () => document.documentElement.style.setProperty("--sticky-top", `${head.offsetHeight}px`);
  set();
  if (window.ResizeObserver) new ResizeObserver(set).observe(head);
}

const TEMPLATE_IMPORT_COLUMNS = {
  name: ['test', 'test name', 'qa test', 'qa check', 'check', 'parameter', 'name', 'metric'],
  category: ['category', 'section', 'group'], unit: ['unit', 'units'],
  expected: ['baseline', 'expected', 'expected/ref', 'reference', 'reference value', 'nominal'],
  warn: ['warning', 'warn', 'warning limit', 'default warning'],
  fail: ['action', 'fail', 'error', 'action limit', 'default action'],
  description: ['instructions', 'directions', 'description', 'procedure'],
  type: ['type', 'test type', 'result type'], tol_mode: ['mode', 'limit mode', 'limits are'],
};
function templateImportNumber(value) {
  if (value === '' || value == null) return null;
  const text = String(value).trim().replace(/^(?:±|\+\/-)\s*/, '').replace(/%$/, '').trim();
  return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
}
function templateImportMapping(rows) {
  let best = { row: 0, map: {}, score: -1 };
  rows.slice(0, 50).forEach((row, index) => {
    const map = {};
    row.forEach((cell, col) => {
      const text = String(cell || '').toLowerCase().replace(/\s+/g, ' ').trim();
      for (const [key, names] of Object.entries(TEMPLATE_IMPORT_COLUMNS)) if (names.includes(text) && map[key] === undefined) map[key] = col;
    });
    const score = (map.name !== undefined ? 10 : 0) + Object.keys(map).length;
    if (score > best.score) best = { row: index, map, score };
  });
  return best;
}
function templateTestsFromRows(rows, headerRow, map) {
  if (map.name === undefined || map.name === '') return [];
  const tests = [];
  for (const row of rows.slice(headerRow + 1)) {
    const get = (key) => map[key] === undefined || map[key] === '' ? '' : String(row[Number(map[key])] ?? '').trim();
    const name = get('name'); if (!name) continue;
    const limits = { expected: templateImportNumber(get('expected')), warn: templateImportNumber(get('warn')), fail: templateImportNumber(get('fail')) };
    const rawType = get('type').toLowerCase();
    const types = { numeric: 'numeric', number: 'numeric', boolean: 'boolean', 'pass/fail': 'boolean', 'yes/no': 'boolean', status: 'status', 'pass/warning/action': 'status', text: 'text' };
    const type = types[rawType] || (Object.values(limits).some((n) => n !== null) ? 'numeric' : 'text');
    let description = get('description');
    for (const key of ['expected','warn','fail']) if (get(key) && limits[key] === null) description += `\nSource ${key}: ${get(key)}`;
    const unit = get('unit'), mode = get('tol_mode').toLowerCase();
    const tol_mode = mode === 'percent' || mode === '%' || (!mode && unit !== '%' && /%/.test(get('warn') + get('fail'))) ? 'percent' : 'absolute';
    tests.push({ name, category: get('category'), type, unit, description: description.trim(), ...limits, tol_mode, included: true });
  }
  return tests;
}
function templateTestsFromNumberedRows(rows) {
  const out = []; let current = null, header = null;
  const finish = () => {
    if (!current || current.section === 0) return;
    if (!current.tests.length) out.push({ name: current.name, category: current.category, type: current.functional ? 'boolean' : 'text', description: current.notes.join('\n'), included: true });
    else out.push(...current.tests);
  };
  for (const row of rows) {
    const first = String(row[0] || '').trim(), title = /^(\d+)\.(\d{2})[:.]?\s+(.+)$/.exec(first);
    if (title) { finish(); current = { section: Number(title[1]), name: title[3], category: '', notes: [`Template ${title[1]}.${title[2]}.`], tests: [], functional: false }; header = null; continue; }
    if (!current || !first) continue;
    const found = templateImportMapping([row]);
    if (found.map.name !== undefined && (found.map.expected !== undefined || found.map.warn !== undefined || found.map.fail !== undefined)) { header = found.map; continue; }
    if (header) {
      const parsed = templateTestsFromRows([[], row], 0, header)[0];
      if (parsed) current.tests.push({ ...parsed, name: `${current.name} – ${parsed.name}`, category: current.category, description: current.notes.join('\n') });
    } else if (/^(functional|pass\s*\/\s*fail|yes\s*\/\s*no)$/i.test(first)) current.functional = true;
    else if (/acceptance criteria/i.test(first)) continue;
    else if (!current.category) current.category = first;
    else current.notes.push(first);
  }
  finish(); return out;
}
async function renderNewTemplate() {
  if (!can('configure')) throw new Error('Only a physicist or admin can create templates.');
  const starters = await api('GET', '/api/template-starters');
  page('New QA Template List', 'Start with a departmental template, import a checklist, or build your own.');
  let checks = [], workbook = null, fileName = '', mapping = {}, headerRow = 0, busy = false;
  const name = el('input', { name: 'template_name', required: true, placeholder: 'e.g. Monthly QA – Proton gantry', 'aria-label': 'Template name' });
  const error = el('p', { class: 'error', role: 'alert' });
  const preview = el('div'), importedControls = el('div'), sourceInfo = el('p', { class: 'muted small' });
  const createButton = el('button', { class: 'primary', type: 'button', disabled: true, onclick: async () => {
    if (busy) return;
    busy = true; createButton.disabled = true; error.textContent = '';
    try {
      if (!name.value.trim()) throw new Error('Give the template a name.');
      const selected = checks.filter((t) => t.included);
      if (source.value === 'import' && !selected.length) throw new Error('Choose a workbook and include at least one test.');
      const data = { name: name.value.trim(), source: fileName || 'blank', tests: selected.map(({ included, ...test }) => test) };
      if (source.value.startsWith('starter:')) data.starter = starters[Number(source.value.slice(8))].name;
      const result = await api('POST', '/api/templates', data);
      toast(`Template created with ${result.tests} tests`); location.hash = `#/queues/${result.id}`;
    } catch (err) { error.textContent = err.message; }
    finally { busy = false; createButton.disabled = !source.value; }
  } }, 'Create template');
  const drawPreview = () => {
    if (!checks.length) { preview.replaceChildren(el('p', { class: 'muted small' }, source.value === 'blank' ? 'Create the template, then add your tests.' : 'No tests detected. Choose another sheet or adjust the Test column.')); return; }
    const count = el('p', { class: 'muted small', role: 'status' }, `${checks.filter((t) => t.included).length} of ${checks.length} tests included. Review before creating; limits are never filled by guesswork.`);
    const rows = checks.map((t) => el('tr', {},
      el('td', {}, el('input', { type: 'checkbox', checked: t.included, disabled: source.value !== 'import', 'aria-label': `Include ${t.name}`, onchange: (e) => { t.included = e.target.checked; count.textContent = `${checks.filter((x) => x.included).length} of ${checks.length} tests included.`; } })),
      el('td', {}, t.name, t.category ? el('div', { class: 'muted small' }, t.category) : null),
      el('td', {}, source.value === 'import' ? select('', [['numeric','Numeric'],['boolean','Yes / No'],['status','Pass / Warning / Action'],['text','Text']], t.type, { 'aria-label': `Type for ${t.name}`, onchange: (e) => { t.type = e.target.value; } }) : QADerived.read(t.description)?'Derived':/\[calc: workbook\]/.test(t.description||'')?'Derived (Excel)':TYPE_LABELS[t.type]),
      el('td', {}, t.unit || '—'), el('td', {}, t.expected ?? '—'), el('td', {}, t.warn ?? '—'), el('td', {}, t.fail ?? '—')));
    preview.replaceChildren(count, table(['Include', 'Test', 'Type', 'Unit', 'Baseline', 'Default Warning', 'Default Action'], rows));
  };
  let sheetRows = [];
  const refreshImport = () => { checks = templateTestsFromRows(sheetRows, headerRow, mapping).slice(0, 500); drawPreview(); };
  const sheet = el('select', { 'aria-label': 'Worksheet', onchange: () => loadSheet() });
  const loadSheet = () => {
    sheetRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheet.value], { header: 1, raw: false, defval: '' });
    const detected = templateImportMapping(sheetRows);
    headerRow = detected.row; mapping = detected.map;
    const numbered = sheetRows.some((r) => /^\d+\.\d{2}[:.]?\s+/.test(String(r[0] || ''))) ? templateTestsFromNumberedRows(sheetRows) : [];
    const columns = Math.max(0, ...sheetRows.slice(0, 50).map((r) => r.length));
    const mapArea = el('details', {}, el('summary', {}, 'Adjust columns'));
    const updateMapping = () => {
      const labels = sheetRows[headerRow] || [];
      const fields = Object.keys(TEMPLATE_IMPORT_COLUMNS).map((key) => field(key === 'name' ? 'Test column' : key === 'fail' ? 'Action column' : key === 'warn' ? 'Warning column' : key,
        select('', [['','Not used'], ...Array.from({ length: columns }, (_, i) => [String(i), String(labels[i] || XLSX.utils.encode_col(i))])], mapping[key] === undefined ? '' : String(mapping[key]), { 'aria-label': `Import ${key} column`, onchange: (e) => { if (e.target.value === '') delete mapping[key]; else mapping[key] = Number(e.target.value); refreshImport(); } })));
      mapArea.replaceChildren(el('summary', {}, 'Adjust columns'), field('Header row', el('input', { type: 'number', min: 1, max: sheetRows.length, value: headerRow + 1, 'aria-label': 'Header row', onchange: (e) => { headerRow = Math.max(0, Number(e.target.value) - 1); mapping = templateImportMapping([sheetRows[headerRow] || []]).map; updateMapping(); refreshImport(); } })), el('div', { class: 'form-grid' }, fields));
    };
    updateMapping(); importedControls.replaceChildren(field('Worksheet', sheet), mapArea);
    checks = numbered.length ? numbered.slice(0, 500) : templateTestsFromRows(sheetRows, headerRow, mapping).slice(0, 500);
    sourceInfo.textContent = 'Review detected tests below. Text criteria are kept as instructions; a number is used as a limit only when its column explicitly identifies it.';
    drawPreview();
  };
  const file = el('input', { type: 'file', accept: '.xlsx,.xls,.csv', 'aria-label': 'Excel or MyQA checklist', onchange: async () => {
    if (!file.files.length) return;
    error.textContent = '';
    try {
      if (file.files[0].size > 15 * 1024 * 1024) throw new Error('Choose a workbook smaller than 15 MB.');
      if (!window.XLSX) throw new Error('Spreadsheet reader is unavailable. Reload the page.');
      fileName = file.files[0].name; workbook = XLSX.read(await file.files[0].arrayBuffer(), { type: 'array' });
      sheet.replaceChildren(...workbook.SheetNames.map((s) => el('option', { value: s }, s)));
      sheet.value = workbook.SheetNames.includes('WithFullDetails') ? 'WithFullDetails' : workbook.SheetNames[0];
      if (!name.value.trim()) name.value = fileName.replace(/\.[^.]+$/, '');
      loadSheet();
    } catch (err) { workbook = null; checks = []; preview.replaceChildren(); error.textContent = `Could not read this checklist: ${err.message}`; }
  } });
  const upload = el('div', { hidden: true }, field('Excel / MyQA checklist', file), el('p', { class: 'muted small' }, 'Supports .xlsx, .xls and .csv. For MyQA PLD templates, use an Excel checklist export.'), importedControls);
  const source = select('template_source', [['','Choose a starting point…'],['blank','Blank template'], ...starters.map((t,i) => [`starter:${i}`, /big.?bore|ct sim/i.test(t.name) ? `CT simulation / TG-66 — ${t.name}` : t.name]), ['import','Import Excel / MyQA checklist…']], '', { 'aria-label': 'Template starting point', onchange: () => {
    error.textContent = ''; checks = []; upload.hidden = source.value !== 'import'; createButton.disabled = !source.value;
    if (source.value.startsWith('starter:')) {
      const starter = starters[Number(source.value.slice(8))];
      checks = starter.checks.map((t) => ({ ...t, included: true }));
      if (!name.value.trim()) name.value = `${starter.name} (new)`;
      sourceInfo.textContent = 'Existing departmental starter: review its tests and limits for your procedure before use.';
    } else sourceInfo.textContent = source.value === 'blank' ? 'A blank shared template. Add tests after creating it.' : '';
    preview.replaceChildren(); if (source.value !== 'import') drawPreview(); else if (workbook) loadSheet();
  } });
  app.append(el('div', { class: 'card form-grid' }, field('Template name', name, 'wide'), field('Start from', source, 'wide')), upload, sourceInfo, preview, error,
    el('div', { class: 'row template-save-bar' }, el('a', { class: 'button', href: '#/setup' }, 'Cancel'), createButton));
}

function machineTestDifferences(test,item,override={},selection={},base=true) {
  const differences=[];
  if((selection.excluded||[]).includes(item.test_id))differences.push({label:'Test inclusion',default:'Included',machine:'Excluded'});
  if(!base||(selection.added||[]).includes(item.test_id))differences.push({label:'Test inclusion',default:'Not in template',machine:'Machine-only test'});
  const blank=v=>v===null||v===undefined||v==='';
  for(const [key,label] of [['expected','Baseline'],['warn','Warning'],['fail','Action'],['tol_mode','Tolerance mode']]){
    const own=override[key];if(blank(own))continue;
    const original=!blank(item[key])?item[key]:test[key]??(key==='tol_mode'?'absolute':null);
    if(key==='tol_mode'?own===(original||'absolute'):!blank(original)&&Number(own)===Number(original))continue;
    differences.push({label,default:blank(original)?'Not set':String(original),machine:String(own)});
  }
  return differences;
}

const IMPORT_READERS=[['excel','Excel cells'],['columns','CSV / delimited TXT columns'],['labels','TXT labeled values'],['pdf','PDF labels + OCR'],['proton-monthly','Proton Monthly QA workbook'],['sphinx','Sphinx report'],['hdr','HDR Daily QA PDF'],['dqa3','DQA3 TXT labels']];
function importBlockPreset(reader,items){
  const names=Object.fromEntries(IMPORT_READERS),block={id:crypto.randomUUID(),name:names[reader],reader,sheet:'',header_row:1,mappings:[]};
  const plain=items.filter(t=>!QADerived.read(t.description)&&!/\[calc: workbook/.test(t.description||''));
  if(reader==='proton-monthly'){
    block.sheet=QAMappedImports.protonDefaults.sheet;
    block.mappings=plain.filter(t=>QAMappedImports.protonDefaults.cells[t.name]).map(t=>({test:{name:t.name,category:t.category||''},source:QAMappedImports.protonDefaults.cells[t.name],row:1}));
  }else if(reader==='dqa3')block.mappings=plain.filter(t=>t.type==='numeric').map(t=>({test:{name:t.name,category:t.category||''},source:t.name,row:1}));
  return block;
}
async function previewImportBlock(file,block,items,assignmentId,progress=()=>{}){
  if(block.reader==='sphinx'){
    if(!assignmentId)throw Error('Schedule this template on a machine before previewing the Sphinx reader.');
    const preview=await api('POST',`/api/assignments/${assignmentId}/sphinx/preview`,{file:await readFileBase64(file)});
    return {qa_date:preview.qa_date,rows:preview.matched.map(m=>({item:items.find(t=>(t.test_id||t.id)===m.test_id),value:m.value,source:'Sphinx Result'})).filter(r=>r.item)};
  }
  if(block.reader==='hdr'){
    const parsed=await QAHdrDaily.parse(new Uint8Array(await file.arrayBuffer()),file.name,progress);
    return {qa_date:parsed.qa_date,rows:items.filter(t=>Object.hasOwn(parsed.values,t.name)&&!QADerived.read(t.description)).map(item=>({item,source:'HDR PDF',value:QAMappedImports.convert(parsed.values[item.name],item)}))};
  }
  return {rows:await QAMappedImports.read(file,block,items,progress)};
}
function importMappingEditor(existing,getItems,onSave,assignmentId,defaultReader='excel'){
  let block=JSON.parse(JSON.stringify(existing||importBlockPreset(defaultReader,getItems())));
  const name=el('input',{value:block.name,'aria-label':'Import block name',required:true});
  const reader=select('',IMPORT_READERS,block.reader,{'aria-label':'Import reader'});
  const settings=el('div'),mappingRows=el('div'),sample=el('input',{type:'file',accept:'.xlsx,.xls,.csv,.txt,.pdf','aria-label':'Sample import file'}),preview=el('div'),feedback=el('p',{class:'muted small',role:'status'});
  const sync=()=>{block.name=name.value.trim();block.reader=reader.value;return block;};
  const draw=()=>{
    const native=['sphinx','hdr'].includes(block.reader),excel=['excel','proton-monthly'].includes(block.reader),columns=block.reader==='columns';
    settings.replaceChildren();
    if(excel)settings.append(field('Worksheet (blank = first sheet)',el('input',{value:block.sheet||'','aria-label':'Import worksheet',oninput:e=>block.sheet=e.target.value})));
    if(columns)settings.append(field('Header row',el('input',{type:'number',min:1,value:block.header_row||1,'aria-label':'CSV header row',oninput:e=>block.header_row=Number(e.target.value)})));
    if(native)settings.append(el('p',{class:'muted'},block.reader==='sphinx'?'Uses the existing Sphinx report labels and Result values.':'Uses the existing HDR form reader, including OCR and checkbox review.'));
    if(block.reader==='proton-monthly')settings.append(el('p',{class:'muted small'},'Starts with verified cells from the supplied GTR5 workbook. Review and extend these mappings for your workbook; unlisted tests stay unanswered.'));
    if(block.reader==='dqa3')settings.append(el('p',{class:'muted small'},'Starts with the template’s test names as TXT labels. Load a sample and adjust labels to match the export. Device-specific DQA3 layout has not been verified.'));
    if(block.reader==='pdf')settings.append(el('p',{class:'muted small'},'Uses selectable PDF text, or local OCR for scanned pages. Set the exact label before each value and review the preview.'));
    const targets=getItems().filter(t=>!QADerived.read(t.description)&&!/\[calc: workbook/.test(t.description||''));
    mappingRows.replaceChildren(...(native?[]:block.mappings.map((m,index)=>el('div',{class:'import-mapping-row'},
      field('Test',select('',[['','Choose a test…'],...targets.map(t=>[QAMappedImports.key(t),`${checkNumber(t.description)||''} ${t.name}`.trim()])],m.test?.name?QAMappedImports.key(m.test):'',{'aria-label':`Mapped test ${index+1}`,onchange:e=>{const t=targets.find(t=>QAMappedImports.key(t)===e.target.value);m.test={name:t?.name||'',category:t?.category||''};}})),
      field(excel?'Excel cell':columns?'CSV / TXT column (header or letter)':'Report label',el('input',{value:m.source||'',placeholder:excel?'F17':columns?'Measured':'Dose','aria-label':`Import source ${index+1}`,oninput:e=>m.source=e.target.value})),
      excel?null:field(columns?'Data row':'Value number',el('input',{type:'number',min:1,value:m.row||1,'aria-label':`Import row ${index+1}`,oninput:e=>m.row=Number(e.target.value)})),
      el('button',{type:'button',class:'icon-btn danger','aria-label':`Remove import mapping ${index+1}`,onclick:()=>{block.mappings.splice(index,1);draw();}},'×')))));
    if(!native)mappingRows.append(el('button',{type:'button',onclick:()=>{block.mappings.push({test:{name:'',category:''},source:'',row:columns?(block.header_row||1)+1:1});draw();}},'Add mapping'));
  };
  reader.addEventListener('change',()=>{const id=block.id;block=importBlockPreset(reader.value,getItems());block.id=id;name.value=block.name;preview.replaceChildren();draw();});
  const button=el('button',{type:'button',onclick:async()=>{
    preview.replaceChildren();feedback.textContent='';button.disabled=true;
    try{if(!sample.files[0])throw Error('Choose a sample file first.');QAMappedImports.validate([sync()],getItems());const p=await previewImportBlock(sample.files[0],block,getItems(),assignmentId,m=>feedback.textContent=m);preview.append(importPreviewTable(p.rows));feedback.textContent=`${p.rows.filter(r=>r.value!==null&&r.value!==undefined&&!r.error).length} readable values · ${p.rows.filter(r=>r.error).length} errors`;}
    catch(err){feedback.textContent=err.message;}finally{button.disabled=false;}
  }},'Preview mapping');
  draw();
  const dialog=modal('Import block',el('div',{class:'import-block-editor'},field('Block name',name),field('Reader / preset',reader),settings,mappingRows,field('Preview with a sample file',sample),button,feedback,preview,el('p',{class:'muted small'},'Use mapping, then Save template to keep your changes. Original files are not modified.')),async()=>{QAMappedImports.validate([sync()],getItems());onSave(block);},'Use mapping');
  dialog.classList.add('import-editor-dialog');return dialog;
}
function importPreviewTable(rows){return table(['Test','Source','Recognized value'],rows.map(r=>el('tr',{},el('td',{},r.item?.name||'Unknown test'),el('td',{},r.source||''),el('td',{class:r.error?'error':''},r.error||r.message||(r.value===null||r.value===undefined?'Blank — stays unanswered':String(r.value))))),'No matching measurements.');}
function mappedImportCard(block,template,entries,dateInput,onApplied){
  const info=el('div',{class:'small',role:'status'}),picker=el('input',{type:'file',accept:block.reader==='pdf'||block.reader==='hdr'?'.pdf':block.reader==='sphinx'?'.xls,.csv':block.reader==='excel'||block.reader==='proton-monthly'?'.xls,.xlsx':'.csv,.txt,.pdf','aria-label':`Measurement file: ${block.name}`});
  picker.addEventListener('change',async()=>{
    const file=picker.files[0];if(!file)return;info.textContent=`Reading ${file.name}…`;
    try{
      const p=await previewImportBlock(file,block,template.items,template.assignment.id,text=>info.textContent=text);
      const date=el('input',{type:'date',value:p.qa_date||dateInput.value,max:today(),required:true,'aria-label':'Mapped import QA date'});
      const show=()=>modal('Review imported measurements',el('div',{},el('p',{},file.name),field(p.qa_date?'Report date':'QA date (selected for this import)',date),importPreviewTable(p.rows)),async()=>{
        if(p.rows.some(r=>r.error))throw Error('Correct the mapping errors before filling measurements.');
        const readable=p.rows.filter(r=>r.value!==null&&r.value!==undefined&&!r.error);if(!readable.length)throw Error('No readable values match this QA list.');
        if(!date.value||date.value>today())throw Error('Choose a valid QA date.');
        for(const row of readable){const entry=entries.find(e=>QAMappedImports.key(e.item)===QAMappedImports.key(row.item));if(entry){entry.input.value=String(row.value);entry.input.dispatchEvent(new Event('input'));}}
        dateInput.value=date.value;dateInput.dispatchEvent(new Event('change'));
        info.replaceChildren(el('strong',{},`${readable.length} values filled`),el('div',{},`${file.name} · QA date ${date.value}`));onApplied();
      },'Fill matching values');
      info.replaceChildren(el('span',{},`Report ready: ${file.name}. `),el('button',{type:'button',onclick:show},'Review values'));show();
    }catch(err){info.replaceChildren(el('span',{class:'error'},err.message));}
  });
  return el('div',{class:'card step mapped-import-card'},el('strong',{},block.name),el('p',{class:'muted small'},'Choose a file, review the recognized values, then fill the matching tests.'),picker,info);
}

async function renderQueueEditor(id) {
  const isNew = id === "new";
  if (isNew) return renderNewTemplate();
  const [tests, queue, machines] = await Promise.all([api("GET", "/api/tests"), isNew ? null : api("GET", `/api/queues/${id}`), api("GET", "/api/machines")]);
  const q = queue || { name: "", description: "", active: 1, is_template: 0, items: [] };
  const editable = can("configure");
  const where = (q.schedules || []).map((s) => `${s.machine}${s.active ? "" : " (inactive)"}`).join(", ");
  page(isNew ? "New QA Template List" : q.name, isNew ? "" : where ? `Scheduled on ${where}. An edit here applies to all of them.`
    : "Not scheduled on a machine yet.",
    !isNew && editable ? [el("button", { onclick: () => scheduleDialog(q, machines, null) }, "Schedule on machines"), el("button", { onclick: () => copyDialog(q) }, "Duplicate")] : []);
  stickyHead();
  const info = el("form", { class: "card" }, el("div", { class: "form-grid" },
    field("Name", el("input", { name: "name", value: q.name, required: true, disabled: !editable, placeholder: "e.g. Daily QA template", class: "list-name-input" }), "wide"),
    field("Setup instructions (shown when performing)", el("textarea", { name: "description", disabled: !editable }, q.description), "wide"),
    el("input", { type: "hidden", name: "active", value: q.active ? "1" : "0" })));
  app.append(info);

  const testUpdates = new Map();
  const addingDirections = new Set();     // tests given an empty directions box with "+ Directions"
  const byId = Object.fromEntries(tests.map((t) => [t.id, t]));
  const namedAtLoad = new Map(tests.map((t) => [t.id, { name: t.name, category: t.category || "" }]));   // for derivedAfterRenames
  let items = q.items.map((i) => ({ test_id: i.test_id, expected: i.expected, warn: i.warn, fail: i.fail, tol_mode: i.tol_mode }));
  // "Values for": the list's default baseline / Warning / Action (every machine), or one machine's own values,
  // which override the default on that machine only (blank = use the default, shown in grey).
  let valuesFor = (q.schedules||[]).some(a=>String(a.id)===queryParams().get('assignment'))?queryParams().get('assignment'):"";
  let dirty = false;
  const markDirty = () => { dirty = true; unsaved.hidden = false; };
  let searchTerm = "";
  const searchCount = el("span", { class: "muted small", role: "status" });
  let saveBtn = null;
  let saveTemplateChanges=null;
  const machineValues = {};
  const modifiedMachineValues=new Set();
  let defaultLimitsDirty=false;
  let importBlocks=JSON.parse(JSON.stringify(q.import_blocks||[])),importBlocksDirty=false;
  const importBlocksBox=el('section',{class:'card import-blocks-setup'});
  const importItems=()=>items.map(i=>byId[i.test_id]);
  const drawImportBlocks=()=>{
    const inferred=/PBS.*Sphinx/i.test(q.name)?'sphinx':/Monthly.*Proton|Proton.*Monthly/i.test(q.name)?'proton-monthly':/HDR|Flexitron/i.test(q.name)?'hdr':'excel';
    const edit=block=>importMappingEditor(block,importItems,value=>{const index=importBlocks.findIndex(b=>b.id===value.id);if(index<0)importBlocks.push(value);else importBlocks[index]=value;importBlocksDirty=true;markDirty();drawImportBlocks();},q.schedules?.[0]?.id,inferred);
    importBlocksBox.replaceChildren(...present([el('h2',{},'Import blocks'),el('p',{class:'muted small'},'Map workbook cells, CSV/TXT columns, or PDF/TXT labels to tests. Values are reviewed before filling answers; machine limits remain unchanged.'),...importBlocks.map(block=>el('div',{class:'row import-block-summary'},el('strong',{},block.name),el('span',{class:'muted small'},IMPORT_READERS.find(r=>r[0]===block.reader)?.[1]),editable?el('button',{type:'button',onclick:()=>edit(block)},'Edit mapping'):null,editable?el('button',{type:'button',onclick:()=>{importBlocks=importBlocks.filter(b=>b.id!==block.id);importBlocksDirty=true;markDirty();drawImportBlocks();}},'Remove'):null)),editable?el('button',{type:'button',onclick:()=>edit(null)},'Add import block'):null]));   // present(): a read-only view never shows "null"
  };
  if(editable){drawImportBlocks();app.append(importBlocksBox);}   // read-only (a therapist or MPA by link): nothing to map, no card
  const machineSelections = {};
  await Promise.all((q.schedules||[]).map(async schedule=>{
    const template=await api('GET',`/api/assignments/${schedule.id}/template`);
    machineValues[schedule.id]=Object.fromEntries((template.all_items||template.items).map(i=>[i.test_id,{...(i.override||{})}]));
    machineSelections[schedule.id]=template.test_selection||{};
  }));
  const machineName = (aid) => ((q.schedules || []).find((x) => String(x.id) === String(aid)) || {}).machine || "";
  const valuesPick = (q.schedules || []).length ? el("div", { class: "row", role: "radiogroup", "aria-label": "Tests and limits for" },
    [["", "Default template"], ...q.schedules.map((x) => [String(x.id), x.machine])].map(([value, label]) =>
      el("label", { class: "check" }, el("input", { type: "radio", name: "values_for", value, checked: value === valuesFor,
        onchange: async (e) => {
          const controls = [...valuesPick.querySelectorAll("input")];
          if (dirty) {
            controls.forEach((control) => { control.checked = control.value === valuesFor; });
            toast("Save your changes before switching machines or defaults.", true);
            return;
          }
          controls.forEach((control) => { control.disabled = true; });
          try {
            if (value && !machineValues[value]) {
              const template = await api("GET", `/api/assignments/${value}/template`);
              machineValues[value] = Object.fromEntries((template.all_items || template.items).map((i) => [i.test_id, { ...(i.override || {}) }]));
              machineSelections[value] = template.test_selection || {};
            }
            valuesFor = value;
            draw();
          } catch (err) {
            controls.forEach((control) => { control.checked = control.value === valuesFor; });
            toast(err.message, true);
          } finally {
            controls.forEach((control) => { control.disabled = false; });
          }
        },
      }), value?machineLabel(label):label))) : null;
  const changed = Object.fromEntries(q.items.map((i) => [i.test_id, i]));
  const body = el("tbody");
  const holder = el("div");
  const customizationNote = el("p", { class: "muted small", role: "status" });
  const reloadMachine = async () => {   // the last step of a machine-test save (request(), see api)
    const template = await request("GET", `/api/assignments/${valuesFor}/template`);
    machineSelections[valuesFor] = template.test_selection || {};
    machineValues[valuesFor] = Object.fromEntries((template.all_items || template.items).map((i) => [i.test_id, { ...(i.override || {}) }]));
    draw();
  };
  const customizeButton = el("button", { type: "button", hidden: true, onclick: () => {
    if (dirty) { toast("Save your changes before customizing tests.", true); return; }
    const selection = machineSelections[valuesFor] || {};
    const baseIds = new Set(items.map((i) => i.test_id));
    const checked = new Set([...baseIds].filter((tid) => !(selection.excluded || []).includes(tid)).concat(selection.added || []));
    const candidates = tests.filter((t) => t.active && (!t.owner_queue_id || String(t.owner_queue_id) === String(id)));
    const rows = candidates.filter((t) => baseIds.has(t.id) || checked.has(t.id)).map((t) =>
      el("label", { class: "check" }, el("input", { type: "checkbox", value: String(t.id), checked: checked.has(t.id), onchange: (e) => {
        if (e.target.checked) checked.add(t.id); else checked.delete(t.id);
      } }), t.name, el("span", { class: "muted small" }, baseIds.has(t.id) ? "Template" : `${machineName(valuesFor)} only`)));
    const rowsBox = el("div", { class: "machine-test-choices" }, rows);
    const add = select("extra_test", [["", "Add an existing test…"], ...candidates.filter((t) => !baseIds.has(t.id) && !checked.has(t.id)).map((t) => [t.id, t.name])], "", {
      onchange: (e) => {
        if (!e.target.value) return;
        const tid = Number(e.target.value), t = byId[tid]; checked.add(tid);
        rowsBox.append(el("label", { class: "check" }, el("input", { type: "checkbox", value: String(tid), checked: true, onchange: (e) => { if (e.target.checked) checked.add(tid); else checked.delete(tid); } }), t.name, el("span", { class: "muted small" }, `${machineName(valuesFor)} only`)));
        e.target.selectedOptions[0].disabled = true; e.target.value = "";
      },
    });
    modal(`Tests for ${machineName(valuesFor)}`, el("div", {},
      el("p", { class: "muted" }, "Checked tests are included for this machine. Unchecking a template test affects only this machine."),
      el("input", { type: "search", placeholder: "Find a test…", "aria-label": "Find tests to include", oninput: (e) => {
        const query = e.target.value.toLowerCase();
        [...rowsBox.children].forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(query); });
      } }), rowsBox, add,
      el("button", { type: "button", onclick: () => { checked.clear(); baseIds.forEach((tid) => checked.add(tid)); rowsBox.querySelectorAll("input").forEach((control) => { control.checked = baseIds.has(Number(control.value)); }); } }, "Reset to template")), async () => {
      await api("PUT", `/api/assignments/${valuesFor}/tests`, { excluded: [...baseIds].filter((tid) => !checked.has(tid)), added: [...checked].filter((tid) => !baseIds.has(tid)) });
      await reloadMachine(); toast("Machine tests saved");
    }, "Save machine tests");
  } }, "Customize tests");
  const machineToleranceHelp=(test,item)=>{
    const names=(q.schedules||[]).filter(schedule=>machineTestDifferences(test,item,machineValues[schedule.id]?.[item.test_id]||{}).length).map(schedule=>schedule.machine);
    return names.length?el('span',{class:'machine-difference-note'},...names.map(name=>el('button',{type:'button',class:machineColorClass(name)+' machine-difference-line machine-tolerances-button','aria-label':`${name} differs — open machine tolerances`,onclick:()=>showMachineTolerances(test,item)},`${name} differs`))):null;
  };
  const showMachineTolerances=(test,item)=>{
    const blank=v=>v===null||v===undefined||v==='';
    const keys=['expected','warn','fail','tol_mode'],labels={expected:'Baseline',warn:'Warning',fail:'Action',tol_mode:'Mode'};
    const defaults=()=>Object.fromEntries(keys.map(k=>[k,!blank(item[k])?item[k]:test[k]??(k==='tol_mode'?'absolute':null)]));
    const body=el('tbody');
    const paint=(field,custom,base)=>{
      const differs=!blank(custom)&&(field.dataset.inheritKey==='tol_mode'?custom!==base:blank(base)||Number(custom)!==Number(base));
      field.classList.toggle('machine-limit-different',differs);
      field.closest('td')?.classList.toggle('machine-limit-changed-cell',differs);
      field.classList.remove('machine-color','machine-color-gtr1','machine-color-gtr2','machine-color-gtr5','machine-color-eyeline');
      const color=machineColorClass(field.dataset.machineName);if(differs&&color)field.classList.add(...color.split(' '));
      field.title=differs?`Different from default (${blank(base)?'not set':base})`:'';
    };
    const changed=aid=>{if(aid)modifiedMachineValues.add(String(aid));else defaultLimitsDirty=true;markDirty();};
    const drawRows=()=>{
      const base=defaults();
      const cells=(name,target,aid)=>keys.map(k=>{
        const control=k==='tol_mode'?select('',[['absolute','Absolute'],['percent','Percent']],aid?(target[k]||base[k]):base[k],{'aria-label':`${name} ${labels[k]}`,disabled:!editable}):el('input',{type:'number',step:'any',...(k==='warn'||k==='fail'?{min:0}:{}),value:aid?(target[k]??base[k]??''):(base[k]??''),placeholder:blank(base[k])?'Not set':String(base[k]),'aria-label':`${name} ${labels[k]}`,disabled:!editable});
        if(aid){control.dataset.inheritKey=k;control.dataset.machineId=aid;control.dataset.machineName=name;}
        if(k!=='tol_mode'){
          control.addEventListener('focus',()=>{if(aid&&blank(target[k]))control.select();});
          control.addEventListener('blur',()=>{if(control.value.trim()!==''&&Number.isFinite(Number(control.value)))control.value=String(Number(control.value));else if(aid&&blank(target[k]))control.value=defaults()[k]??'';});
        }
        if(aid)paint(control,target[k],base[k]);
        const update=()=>{
          target[k]=control.value;changed(aid);
          if(!aid&&['expected','warn','fail'].includes(k))for(const schedule of q.schedules||[]){machineValues[schedule.id][item.test_id][k]=null;changed(schedule.id);}
          const latest=defaults();
          for(const field of body.querySelectorAll('[data-inherit-key]')){
            const key=field.dataset.inheritKey;
            const custom=machineValues[field.dataset.machineId]?.[item.test_id]?.[key];
            if(blank(custom)&&field!==document.activeElement)field.value=latest[key]??'';
            paint(field,custom,latest[key]);
            if(key!=='tol_mode')field.placeholder=blank(latest[key])?'Not set':String(latest[key]);
          }
          for(const row of body.querySelectorAll('tr[data-machine-id]')){const name=row.querySelector('th span');if(name)name.className=machineTestDifferences(test,item,machineValues[row.dataset.machineId][item.test_id]).length?machineColorClass(name.textContent):'';}
        };
        control.addEventListener('input',update);control.addEventListener('change',update);
        return el('td',{class:control.classList.contains('machine-limit-different')?'machine-limit-changed-cell':''},control);
      });
      const sync=el('button',{type:'button',class:'icon-btn sync-machine-defaults',title:'Sync all machines to this default','aria-label':'Sync all machines to default',disabled:!editable||!(q.schedules||[]).length,onclick:()=>{
        for(const schedule of q.schedules||[]){
          const own=machineValues[schedule.id][item.test_id] ||= {};
          for(const k of keys)own[k]=null;
          changed(schedule.id);
        }
        drawRows();toast('All machines now use this test’s defaults. Save template to keep these changes.');
      }},'↻');
      body.replaceChildren(el('tr',{},el('th',{scope:'row'},el('div',{class:'row'},'Default template',sync)),...cells('Default template',item,null)),...(q.schedules||[]).map(schedule=>{
        const own=machineValues[schedule.id][item.test_id] ||= {};
        return el('tr',{'data-machine-id':schedule.id},el('th',{scope:'row'},machineLabel(schedule.machine,machineTestDifferences(test,item,own).length>0)),...cells(schedule.machine,own,schedule.id));
      }));
    };
    const popupError=el('p',{class:'error',role:'alert'});
    const dialog=el('dialog',{class:'machine-tolerances-dialog','aria-label':'Machine-Specific Tolerances'},
      el('h2',{},'Machine-Specific Tolerances'),el('p',{},el('strong',{},test.name)),
      el('div',{class:'table-wrap'},el('table',{},el('thead',{},el('tr',{},['Machine',`Baseline${test.unit?' ('+test.unit+')':''}`,'Warning ±','Action ±','Mode'].map(h=>el('th',{},h)))),body)),
      !(q.schedules||[]).length?el('p',{},'Schedule this QA template on a machine to compare its limits.'):null,
      popupError,el('div',{class:'buttons'},el('button',{type:'button',onclick:()=>dialog.close()},'Close'),
        editable?el('button',{type:'button',class:'primary',onclick:async event=>{
          const button=event.currentTarget;button.disabled=true;popupError.textContent='';
          try{await saveTemplateChanges();dialog.close();}catch(err){popupError.textContent=err.message;button.disabled=false;}
        }},'Save template'):null));
    dialog.addEventListener('close',()=>{dialog.remove();draw();});drawRows();document.body.append(dialog);dialog.showModal();
  };
  // Setup QA adds a test or a block where it belongs (Brook, 2026-11-20: "create blocks and tests per block"): each
  // section's title has ＋ Test and ＋ Block. What is added goes to the end of that section, with the section's number
  // and name already in its field (nothing is typed for them), and the list is saved. A block is several tests on one
  // row under one name ("Couch shift": X, Y, Z): one numeric test per field, named for the block and the field. X, Y, Z
  // are a block by their names; other fields share the row of the first ("Same row as the test above").
  const sectionField = (n, name, step = 0) => {   // how a new test's field starts in section n, and its category
    const inside = items.map((it) => byId[it.test_id]).filter((t) => t && sectionNumber(t) === n), category = inside.at(-1)?.category || "";
    if (!inside.some((t) => TEMPLATE_NUMBER.test(t.description || ""))) return { description: "", category };
    const next = Math.max(0, ...inside.map((t) => parseInt((TEMPLATE_NUMBER.exec(t.description || "") || [])[2], 10) || 0)) + 1 + step;
    return { description: `Template ${n}.${String(next).padStart(2, "0")}.${name ? ` [Section: ${name}]` : ""}`, category };
  };
  const addToSection = async (n, ids) => {
    let at = -1;
    items.forEach((it, i) => { const t = byId[it.test_id]; if (t && sectionNumber(t) === n) at = i; });
    items.splice(at < 0 ? items.length : at + 1, 0, ...ids.map((test_id) => ({ test_id })));
    await saveTemplateChanges();
  };
  const sectionTools = (n, name, title) => (!editable || valuesFor || isNew || searchTerm || !saveTemplateChanges ? null : el("span", { class: "section-tools" },
    el("button", { type: "button", class: "small", title: `Add a test to ${title}`, "aria-label": `Add a test to ${title}`, onclick: () => {
      const start = sectionField(n, name);
      modal(`New test in ${title}`, testForm({ type: "numeric", tol_mode: "absolute", active: 1, category: start.category, description: start.description }, items.map((x) => byId[x.test_id])), async (data) => {
        const r = await api("POST", "/api/tests", { ...testFormData(data), owner_queue_id: Number(id) });
        await addToSection(n, [r.id]);
      });
    } }, "＋ Test"),
    el("button", { type: "button", class: "small", title: `Add a block to ${title}`, "aria-label": `Add a block to ${title}`, onclick: () => {
      modal(`New block in ${title}`, el("div", { class: "form-grid" },
        field("Block name", el("input", { name: "block", required: true })),
        field("Fields", el("input", { name: "fields", required: true, value: "X, Y, Z", title: "One test per field, separated by commas" })),
        field("Unit", el("input", { name: "unit", placeholder: "mm, cm, %" })),
        field("Baseline", el("input", { name: "expected", type: "number", step: "any" })),
        field("Default Warning ±", el("input", { name: "warn", type: "number", step: "any", min: 0 })),
        field("Default Action ±", el("input", { name: "fail", type: "number", step: "any", min: 0 })),
        el("p", { class: "muted small wide" }, "One test per field, on one row under the block's name. A limit left blank is recorded, not judged.")),
      async (data) => {
        const block = String(data.block || "").trim(), unit = String(data.unit || "").trim();
        const labels = String(data.fields || "").split(",").map((s) => s.trim()).filter(Boolean);
        if (!block) throw new Error("Give the block a name.");
        if (labels.length < 2) throw new Error("A block has two or more fields, separated by commas.");
        if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw new Error("Each field needs a name of its own.");
        const xyz = labels.join(" ") === "X Y Z";   // a block by its names alone
        const made = labels.map((label, i) => { const start = sectionField(n, name, i);
          return { name: `${block} ${label}${unit ? ` [${unit}]` : ""}`, category: start.category || block, type: "numeric", unit, expected: data.expected, warn: data.warn, fail: data.fail,
            tol_mode: "absolute", active: true, description: withRowMark(start.description, i > 0 && !xyz), owner_queue_id: Number(id) }; });
        const taken = made.find((m) => tests.some((t) => t.name === m.name && (t.category || "") === m.category && Number(t.owner_queue_id) === Number(id)));
        if (taken) throw new Error(`A test named '${taken.name}' is already in this list.`);
        const ids = [];
        try { for (const m of made) ids.push((await api("POST", "/api/tests", m)).id); }
        finally { if (ids.length) await addToSection(n, ids); }   // what was made is in the list, whatever happened after
      }, "Add block");
    } }, "＋ Block")));
  const draw = () => {
    const selection = machineSelections[valuesFor] || {};
    const baseIds = new Set(items.map((i) => i.test_id));
    const extras = valuesFor ? (selection.added || []).filter((tid) => !baseIds.has(tid) && byId[tid]).map((test_id) => ({ test_id })) : [];
    const scopedItems = valuesFor ? [...items.filter((i) => !(selection.excluded || []).includes(i.test_id)), ...extras] : items;
    customizationNote.textContent = valuesFor ? `${machineName(valuesFor)}: ${(selection.excluded || []).filter((tid) => baseIds.has(tid)).length} excluded · ${extras.length} machine-only tests. Other tests stay synced.` : "Highlighted gantry labels show tests that differ from the default. Open a label to see each change.";
    customizeButton.hidden = !valuesFor || !editable;
    // Laid out like the myQA sheet: a heading per section, then each numbered item with its directions.
    const sectionCats = new Map();
    for (const it of scopedItems) { const t = byId[it.test_id]; const n = sectionNumber(t); if (!sectionCats.has(n)) sectionCats.set(n, []); sectionCats.get(n).push(t.category); }
    let lastSection = null;
    const numbers = blockNumbers(scopedItems.map((i) => ({ ...byId[i.test_id], test_id: i.test_id })));
    const axisFamilies = new Map();
    scopedItems.forEach((item, index) => {
      const t = byId[item.test_id], axis = t.type === "numeric" ? axisParts(t.name) : null;
      if (!axis) return;
      const key = JSON.stringify([sectionNumber(t), t.category, t.unit, axis.base]);
      if (!axisFamilies.has(key)) axisFamilies.set(key, []);
      axisFamilies.get(key).push({ item, index, axis });
    });
    const familyOf = new Map();
    for (const family of axisFamilies.values()) {
      if (family.length < 2 || new Set(family.map((x) => x.axis.axis)).size !== family.length) continue;
      family.sort((a, b) => "XYZ".indexOf(a.axis.axis) - "XYZ".indexOf(b.axis.axis));
      for (const member of family) familyOf.set(member.item.test_id, family);
    }
    const displayed = [], seen = new Set();
    scopedItems.forEach((item, index) => {
      if (seen.has(item.test_id)) return;
      const family = familyOf.get(item.test_id);
      for (const member of family || [{ item, index }]) {
        displayed.push(member);
        seen.add(member.item.test_id);
      }
    });
    const matches = displayed.filter(({ item }) => {
      const family = familyOf.get(item.test_id);
      const text = (family || [{ item }]).map((member) => {
        const t = byId[member.item.test_id];
        return `${t.name} ${t.category || ""} ${t.description || ""}`;
      }).join(" ").toLowerCase();
      return searchTerm.split(/\s+/).every((word) => text.includes(word));
    });
    searchCount.textContent = `${matches.length} of ${scopedItems.length} tests`;
    body.replaceChildren(...matches.flatMap(({ item, index, axis }) => {
      if (!valuesFor) index = items.indexOf(item);
      const t = byId[item.test_id];
      const numeric = t.type === "numeric" || t.type === "derived";
      const editDefinition = (field, value) => {
        t[field] = value;
        if(field==='choices')t.description=(t.description||'').replace(/\s*\[choices: [^\]]+\]/g,'')+' [choices: '+encodeURIComponent(JSON.stringify(value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)))+']';
        testUpdates.set(t.id, { ...(testUpdates.get(t.id) || {}), [field]: value });
        markDirty();
      };
      const own = valuesFor ? (machineValues[valuesFor][item.test_id] = machineValues[valuesFor][item.test_id] || {}) : null;
      const target = own || item;            // what the inputs edit: this machine's own values, or the list's default
      const fallback = (name) => (own ? (item[name] ?? t[name]) : t[name]);
      const input = (name, props) => el("input", { type: "number", step: "any", value: target[name] ?? "", placeholder: fmt(fallback(name)), disabled: !editable || !numeric,
        class: own && target[name] !== undefined && target[name] !== null && target[name] !== "" ? "own-value" : null,
        title: own ? `${machineName(valuesFor)} only. Blank uses the default (${fmt(fallback(name))}).` : null,
        onchange:()=>draw(), oninput: (e) => { target[name] = e.target.value; e.target.classList.toggle("own-value", !!own && e.target.value !== ""); }, ...(props || {}) });
      const m = changed[item.test_id] || {};
      const shortName = t.category && t.name.startsWith(t.category + " – ") ? t.name.slice(t.category.length + 3) : t.name;
      const tolUnit = ((own && own.tol_mode) || item.tol_mode || t.tol_mode) === "percent" ? "%" : t.unit;
      const n = sectionNumber(t);
      const head = n !== lastSection ? el("tr", { class: "section-row" }, el("td", { colspan: 6 }, el("div", { class: "section-row-line" },
        el("span", {}, sectionTitle(n, sectionCats.get(n), sectionNameOf(t))), sectionTools(n, sectionNameOf(t), sectionTitle(n, sectionCats.get(n), sectionNameOf(t)))))) : null;
      const family = familyOf.get(item.test_id);
      const firstInFamily = family && family[0].item === item;
      const lastInFamily = family && family[family.length - 1].item === item;
      const groupHead = firstInFamily ? el("tr", { class: "group" }, el("td", { colspan: 6 }, el("strong", {}, `${numbers.get(item.test_id)}: ${axis.base}`))) : null;
      const familyDirections = family
        ? (firstInFamily ? [...new Set(family.map((x) => (byId[x.item.test_id].description || "").replace(TEMPLATE_NUMBER, "").replace(SECTION_NAME, "").replace(MARKER, "").replace(DEFAULT_MARK, "").replace(/\[(?:choices|excel|rule|derived|device|row|direction): [^\]]+\]\s*/g, "").trim()).filter(Boolean))].map((text) => helpText(text)) : "")
        : null;
      // Directions sit above their test. In the editor they are edited in place, like the name and category;
      // the markers kept in the same field are not shown and are kept as they were. Sphinx-measured tests keep
      // their marker text, so their directions are not edited here.
      const sphinxTest = /^Measured by Sphinx/.test(t.description || "");
      const inlineDirections = editable && !valuesFor && !family && !sphinxTest;
      const directionText = directionsParts(t.description).text;
      let dirRow = null;
      if (family) {
        dirRow = familyDirections && familyDirections.some(Boolean) ? el("tr", { class: "directions-row directions-above", ...dragProps(index) }, el("td", { colspan: 6 }, familyDirections)) : null;
      } else if (inlineDirections && (directionText || addingDirections.has(t.id))) {
        const box = el("textarea", { rows: 1, value: directionText, placeholder: "Shown with this test when performing it", "aria-label": `Directions: ${t.id}`,
          oninput: (e) => { editDefinition("description", joinDirections(directionsParts(t.description), e.target.value)); fitTextarea(e.target); } });
        requestAnimationFrame(() => fitTextarea(box));
        dirRow = el("tr", { class: "directions-row directions-above", ...dragProps(index) },
          el("td", { colspan: 6 }, el("label", { class: "directions directions-edit" }, el("span", { class: "directions-label" }, "Directions"), box)));
      } else {
        const shown = helpText(t.description);
        dirRow = shown ? el("tr", { class: "directions-row directions-above", ...dragProps(index) }, el("td", { colspan: 6 }, shown)) : null;
      }
      const addDirections = inlineDirections && !dirRow ? el("button", { type: "button", class: "link small add-directions", title: "Add directions shown with this test",
        onclick: () => { addingDirections.add(t.id); draw(); requestAnimationFrame(() => body.querySelector(`textarea[aria-label="Directions: ${t.id}"]`)?.focus()); } }, "+ Directions") : null;
      lastSection = n;
      const number = numbers.joined.has(item.test_id) ? null : numbers.get(item.test_id);   // on the row above: no number of its own
      // Offered only where it can join (a single test right below another in the same section), or to clear it.
      const sameRow = editable && !valuesFor && !family && (numbers.joinable.has(item.test_id) || ROW_MARK.test(t.description || "")) ? el("label", { class: "check small same-row" },
        el("input", { type: "checkbox", checked: ROW_MARK.test(t.description || ""), onchange: (e) => { editDefinition("description", withRowMark(t.description, e.target.checked)); draw(); } }), "Same row as the test above") : null;
      const derivedRow=editable&&!valuesFor&&QADerived.read(t.description)?el('tr',{class:'derived-definition-row'},el('td',{colspan:6},QADerived.read(t.description)?derivedEditor(QADerived.read(t.description),items.slice(0,index).map(x=>byId[x.test_id]),rule=>{t.description=(t.description||'').replace(/\s*\[derived: [^\]]+\]/g,'')+' [derived: '+encodeURIComponent(JSON.stringify(rule))+']';testUpdates.set(t.id,{...(testUpdates.get(t.id)||{}),type:'derived',derived:rule});markDirty();}):null)):null;
      return [head, family ? dirRow : null, groupHead, family ? null : dirRow, el("tr", { class: `compact${family ? " grouped-axis-row" : ""}${dirRow && !family ? " after-directions" : ""}`, ...dragProps(index), draggable: editable && !valuesFor ? "true" : null },
        el("td", { class: "item-cell" }, el("div", { class: "name-with-edit" },
          editable ? el("span", { class: "drag-handle", title: "Drag to reorder" }, "⠿") : null,
          editable && !valuesFor ? el("div", { class: "inline-test-name" }, number ? el("strong", {}, `${number}:`) : isDirection(t) ? el("span", { class: "direction-tag", title: directionKind(t) === "next" ? "A direction: shown behind the ⓘ of the test below it on the QA form. Nothing is recorded." : "A direction: listed behind the ⓘ beside its section's title on the QA form. Nothing is recorded." }, "ⓘ") : null, sameRow,
            el("textarea", { rows: 1, value: t.name, "aria-label": `Test name: ${t.id}`, oninput: e => { editDefinition('name', e.target.value); e.target.style.height='auto';e.target.style.height=`${e.target.scrollHeight}px`; } }))
            : el("strong", {}, family ? "" : number ? `${number}: ` : "", family ? axis.axis : shortName), valuesFor && !baseIds.has(item.test_id) ? el("span", { class: "muted small" }, `${machineName(valuesFor)} only`) : null, machineToleranceHelp(t,item), addDirections)),
        el("td", {}, editable && !valuesFor ? el("input", { value: t.category || '', "aria-label": `Category: ${t.id}`, list: 'template-category-options', oninput: e => editDefinition('category', e.target.value) }) : categoryLabel(t.category) || el("span", { class: "muted" }, "—")),
        el("td", {}, editable && !valuesFor ? el('div', {}, select('', [...Object.entries(TYPE_LABELS),...(/\[calc: workbook\]/.test(t.description||'')?[["workbook","Derived (Excel)"]]:[])], directionType(t)||(QADerived.read(t.description)?'derived':/\[calc: workbook\]/.test(t.description||'')?'workbook':t.type), { "aria-label": `Result type: ${t.id}`, onchange: e => { if(e.target.value==='workbook')return; const kind={direction:'section',direction_next:'next'}[e.target.value]; if(isDirection(t)&&!kind)editDefinition('description',withDirectionMark(t.description,null)); if(kind){t.type='text';t.description=withDirectionMark(QADerived.encode(t.description,null),kind);testUpdates.set(t.id,{...(testUpdates.get(t.id)||{}),type:'text',description:t.description,derived:null});markDirty();draw();return;} if(e.target.value==='derived'){t.type='numeric';const rule=defaultDerivedRule(items.slice(0,index).map(x=>byId[x.test_id]));t.description=QADerived.encode(t.description,null)+' [derived: '+encodeURIComponent(JSON.stringify(rule))+']';testUpdates.set(t.id,{...(testUpdates.get(t.id)||{}),type:'derived',derived:rule});markDirty();}else{t.description=QADerived.encode(t.description,null);editDefinition('type',e.target.value);testUpdates.set(t.id,{...(testUpdates.get(t.id)||{}),derived:null});}draw(); } }), t.type==='choice'&&!isDirection(t)?el('textarea',{rows:4,'aria-label':`Answer options: ${t.id}`,placeholder:'One answer per line',oninput:e=>editDefinition('choices',e.target.value),onchange:()=>draw()},(testUpdates.get(t.id)?.choices ?? choiceOptions(t.description).join('\n'))):null) : typeLabel(t)),
        el("td", {}, numeric ? el("div", { class: "row nowrap" }, input("expected"), t.unit && t.unit !== "unitless" ? el("span", { class: "muted small" }, t.unit) : null)
          : el("span", { class: "muted" }, isDirection(t) ? `${directionKind(t) === "next" ? "ⓘ of the test below" : "ⓘ of the section"} · Not recorded` : t.type === "boolean" ? "Pass" : TYPE_LABELS[t.type])),   // where a direction shows on the QA form
        el("td", {}, numeric ? el("div", { class: "tol-cell" },
          el("label", { class: "inline small" }, valuesFor ? "Warning ±" : "Default Warning ±", input("warn", { min: 0 }), tolUnit ? el("span", { class: "muted" }, tolUnit) : null),
          el("label", { class: "inline small" }, valuesFor ? "Action ±" : "Default Action ±", input("fail", { min: 0 }), tolUnit ? el("span", { class: "muted" }, tolUnit) : null),
          el('div',{class:'tolerance-mode-actions'},select("", [["absolute", "Absolute"], ["percent", "Percent"]], target.tol_mode || (own ? item.tol_mode : null) || t.tol_mode || "absolute",
            { disabled: !editable, onchange: (e) => { target.tol_mode = e.target.value; draw(); } }),el('button',{type:'button',class:'small machine-tolerances-button',title:'Machine-Specific Tolerances','aria-label':`Machine-Specific Tolerances: ${t.name}`,onclick:()=>showMachineTolerances(t,item)},'Machines'))) : el("span", { class: "muted" }, "—")),
        el("td", {}, editable ? el("div", { class: "row nowrap row-actions" },
          el("button", { type: "button", class: "small edit-test", title: "Edit all of this test's settings", "aria-label": `Edit test: ${t.name}`, onclick: () => modal(`Edit ${t.name}`, el("div", {}, testForm(t,items.slice(0,index).map(x=>byId[x.test_id])), m.modified_at ? el("p", { class: "small muted" }, `Last Modified: ${m.modified_at.slice(0, 16).replace("T", " ")}${m.modified_by ? " · " + m.modified_by : ""}`) : null), async (data) => {
            await api("PUT", `/api/tests/${t.id}`, { ...testFormData(data), owner_queue_id: t.owner_queue_id });
            // Renamed here, it stays the input of the calculations that used it (derivedAfterRenames).
            const renamed = { ...t, name: String(data.name || "").trim(), category: String(data.category || "").trim() };
            for (const [test, rule] of derivedAfterRenames(items.map((i) => (i.test_id === t.id ? renamed : byId[i.test_id])).filter(Boolean), namedAtLoad))
              if (test.id !== t.id) await api("PUT", `/api/tests/${test.id}`, { ...test, type: "derived", derived: rule, description: QADerived.encode(test.description, rule) });
            toast("Test saved");
            route();
          }) }, "✎ Edit"),
          valuesFor ? null : el("button", { class: "icon-btn", title: "Move up", disabled: index === 0, onclick: () => { [items[index - 1], items[index]] = [items[index], items[index - 1]]; unsaved.hidden = false; draw(); } }, "↑"),
          valuesFor ? null : el("button", { class: "icon-btn", title: "Move down", disabled: index === items.length - 1, onclick: () => { [items[index + 1], items[index]] = [items[index], items[index + 1]]; unsaved.hidden = false; draw(); } }, "↓"),
          valuesFor ? null : el("button", { class: "icon-btn danger", title: "Remove", onclick: () => { items.splice(index, 1); draw(); } }, "✕")) : null)), derivedRow];
    }).filter(Boolean));
    if(valuesFor){
      for(const tid of selection.excluded||[]){const test=byId[tid],item=items.find(x=>x.test_id===tid);if(!test||!item)continue;if(searchTerm&&!`${test.name} ${test.category||''}`.toLowerCase().includes(searchTerm))continue;
        body.append(el('tr',{class:'machine-only-difference-row'},el('td',{colspan:6},el('strong',{},test.name),' ',el('span',{class:'test-machine-only-label'},`${machineName(valuesFor)} · excluded`),el('span',{class:'muted small'},' · Included in the default template. Use Customize tests to include it.'))));
      }
    }
    if(!valuesFor){
      const extraIds=[...new Set(Object.values(machineSelections).flatMap(x=>x.added||[]))].filter(tid=>!baseIds.has(tid)&&byId[tid]);
      for(const tid of extraIds){const test=byId[tid];if(searchTerm&&!`${test.name} ${test.category||''}`.toLowerCase().includes(searchTerm))continue;
        const flags=(q.schedules||[]).filter(a=>(machineSelections[a.id]?.added||[]).includes(tid)).map(a=>el('span',{class:'test-machine-only-label'},`${a.machine} only`));
        body.append(el('tr',{class:'machine-only-difference-row'},el('td',{colspan:6},el('strong',{},test.name),' ',flags,el('span',{class:'muted small'},' · Not in the default template'))));
      }
    }
    if (!matches.length && items.length) body.append(el("tr", {}, el("td", { colspan: 6, class: "muted" }, "No matching tests. Clear the search to see all tests.")));
    holder.replaceChildren(scopedItems.length ? el("div", { class: "table-wrap" }, el("table", { class: "list-editor" },
      el("thead", {}, el("tr", {}, ["Test Name", "Category", "Result Type", valuesFor ? `Baseline · ${machineName(valuesFor)}` : "Baseline",
        valuesFor ? `Warning / Action · ${machineName(valuesFor)}` : "Default Warning / Default Action", ""].map((h) => el("th", {}, h)))), body))
      : el("div", { class: "card empty" }, valuesFor ? "No tests included for this machine. Use Customize tests to include tests." : "No tests in this list yet."));
    requestAnimationFrame(()=>{for(const name of holder.querySelectorAll('.inline-test-name textarea')){name.style.height='auto';name.style.height=`${name.scrollHeight}px`;}});
    if (saveBtn) saveBtn.textContent = valuesFor ? `Save ${machineName(valuesFor)} limits` : "Save template";
    holder.classList.toggle("machine-mode", !!valuesFor);
    // Only this list's own tests (or shared library tests) can be added here.
    picker.replaceChildren(el("option", { value: "" }, "Add an existing test…"),
      ...tests.filter((t) => t.active && (!t.owner_queue_id || String(t.owner_queue_id) === id) && !scopedItems.some((i) => i.test_id === t.id))
        .map((t) => el("option", { value: t.id }, testLabel(t))));
  };
  const picker = el("select", { onchange: async (e) => {
    if (!e.target.value) return;
    const tid = Number(e.target.value);
    if (valuesFor) {
      if (dirty) { toast("Save your changes before adding a machine test.", true); return; }
      try {
        const selection = machineSelections[valuesFor] || {};
        await api("PUT", `/api/assignments/${valuesFor}/tests`, { excluded: selection.excluded || [], added: [...(selection.added || []), tid] });
        await reloadMachine();
      } catch (err) { toast(err.message, true); }
    } else { items.push({ test_id: tid }); markDirty(); draw(); }
  } });
  // Drag and drop: drag a test row (by its handle) onto another test to move it there; Save keeps the new order.
  let dragFrom = null;
  const unsaved = el("span", { class: "chip due", hidden: true, role: "status" }, "Unsaved changes");
  info.addEventListener("input", markDirty);
  holder.addEventListener("input", markDirty);
  holder.addEventListener("change", markDirty);
  holder.addEventListener("click", (e) => { if (e.target.closest("button") && !e.target.closest('.machine-tolerances-button')) markDirty(); });

  function dragProps(index) {
    if (!editable || valuesFor) return {};
    return {
      ondragstart: (e) => { dragFrom = index; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(index)); e.currentTarget.classList.add("dragging"); },
      ondragend: (e) => { e.currentTarget.classList.remove("dragging"); body.querySelectorAll(".drop-before, .drop-after").forEach((r) => r.classList.remove("drop-before", "drop-after")); },
      ondragover: (e) => {
        if (dragFrom === null) return;
        e.preventDefault();
        const below = index > dragFrom;
        e.currentTarget.classList.toggle("drop-after", below);
        e.currentTarget.classList.toggle("drop-before", !below);
      },
      ondragleave: (e) => e.currentTarget.classList.remove("drop-before", "drop-after"),
      ondrop: (e) => {
        e.preventDefault();
        if (dragFrom === null || dragFrom === index) return;
        const [moved] = items.splice(dragFrom, 1);
        items.splice(index, 0, moved);
        dragFrom = null;
        markDirty();
        draw();
      },
    };
  }
  app.append(el("div", { class: "row values-for" }, el("h2", {}, "Tests"),
    valuesPick ? el("div", { title: "Default limits apply to all machines. Select a machine to specify its limits." }, valuesPick) : null, customizeButton), customizationNote, holder);
  const search = el("input", { type: "search", placeholder: "Find a test, category or instruction…", "aria-label": "Find tests", oninput: (e) => { searchTerm = e.target.value.trim().toLowerCase(); draw(); } });
  holder.before(el("div", { class: "row template-search" }, search, el("button", { type: "button", onclick: () => { search.value = ""; searchTerm = ""; draw(); search.focus(); } }, "Clear"), searchCount),
    el("p", { class: "muted small" }, "Default limits apply to all machines. Select a machine above to set its own limits; blank fields use the defaults."));
  if (editable) {
    const newCheck = el("button", { disabled: isNew, title: isNew ? "Save the list first" : "", onclick: () => { if (valuesFor && dirty) { toast("Save your limits before adding a test.", true); return; } modal("New test for this list", testForm(null,items.map(x=>byId[x.test_id])), async (data) => {
      const r = await api("POST", "/api/tests", { ...testFormData(data), owner_queue_id: Number(id) });
      if (valuesFor) {
        const refreshed = await request("GET", "/api/tests");   // a step of this save (see api)
        const created = refreshed.find((t) => t.id === r.id); tests.push(created); byId[r.id] = created;
        const selection = machineSelections[valuesFor] || {};
        await api("PUT", `/api/assignments/${valuesFor}/tests`, { excluded: selection.excluded || [], added: [...(selection.added || []), r.id] });
        await reloadMachine();
        toast(`${machineName(valuesFor)}-only test added`);
      } else {
        items.push({ test_id: r.id });
        await save();
      }
    }); } }, "New test");
    const error = el("p", { class: "error" });
    const save = async () => {
      error.textContent = "";
      let result;
      if(!valuesFor||defaultLimitsDirty||importBlocksDirty){
        // A renamed test stays the input of the calculations that used it (derivedAfterRenames).
        for (const [test, rule] of derivedAfterRenames(items.map((i) => byId[i.test_id]).filter(Boolean), namedAtLoad)) {
          test.description = QADerived.encode(test.description, rule);
          testUpdates.set(test.id, { ...(testUpdates.get(test.id) || {}), type: 'derived', derived: rule });
        }
        const payload = { ...formData(info), items, import_blocks:importBlocks, test_updates: [...testUpdates].map(([test_id, fields]) => ({ test_id, ...fields })) };
        result=isNew?await api('POST','/api/queues',payload):await api('PUT',`/api/queues/${id}`,payload);
      }
      if(valuesFor)modifiedMachineValues.add(String(valuesFor));
      for(const aid of modifiedMachineValues){
        const overrides=Object.entries(machineValues[aid]).map(([tid,o])=>({test_id:Number(tid),expected:o.expected??'',warn:o.warn??'',fail:o.fail??'',tol_mode:o.tol_mode||''}));
        await api('PUT',`/api/assignments/${aid}/overrides`,{overrides});
      }
      modifiedMachineValues.clear();defaultLimitsDirty=false;importBlocksDirty=false;dirty=false;unsaved.hidden=true;
      toast('QA list and machine values saved');
      // Saving keeps your place in the list (a new list opens at its top). A new address is drawn by the hashchange
      // listener; the same address is drawn here, so the save (and a dialog waiting for it) finishes.
      if(!result)draw();else if(location.hash!==`#/queues/${result.id}`)location.hash=`#/queues/${result.id}`;else{const y=scrollY;await route();requestAnimationFrame(()=>scrollTo(0,y));}
    };
    saveTemplateChanges=save;
    app.append(el("div", { class: "row" }, newCheck, el("div", {}, picker)));
    app.append(error, el("div", { class: "row template-save-bar" }, el("a", { class: "button", href: "#/setup" }, "Back"),
      saveBtn = el("button", { class: "primary", onclick: () => save().catch((err) => (error.textContent = err.message)) }, "Save"), unsaved));
  }
  app.append(el('datalist', { id: 'template-category-options' }, [...new Set(tests.map(t => t.category).filter(Boolean))].sort().map(category => el('option', { value: category }))));
  draw();
}

function choiceOptions(description) {
  const m=/\[choices: ([^\]]+)\]/.exec(description||'');
  try{return m?JSON.parse(decodeURIComponent(m[1])):[];}catch{return [];}
}
function defaultDerivedRule(prior=[]) {
  const temperature=prior.find(t=>t.type==='numeric'&&/chamber temperature|air temperature|temperature \[/i.test(t.name));
  const pressure=prior.find(t=>t.type==='numeric'&&/air pressure|pressure \[/i.test(t.name));
  const inputs=temperature&&pressure?[temperature,pressure].map(t=>({name:t.name,category:t.category||''})):[];
  return {inputs,formula:`(273.15 + A) / 295.15 * ${pressure&&/hpa/i.test(pressure.unit||'')?'1013.25':'101.325'} / B`};
}

function derivedPresetFormula(preset,count,pressureUnit='kPa') {
  const letters=Array.from({length:count},(_,i)=>String.fromCharCode(65+i));
  if(preset==='ptp')return `(273.15 + A) / 295.15 * ${/hpa/i.test(pressureUnit)?'1013.25':'101.325'} / B`;
  if(!letters.length)throw Error('Add at least one input.');
  const squares=letters.map(x=>`${x} * ${x}`).join(' + ');
  if(preset==='rms')return `sqrt((${squares}) / ${letters.length})`;
  if(preset==='rss')return `sqrt(${squares})`;
  if(preset==='mean')return `mean(${letters.join(', ')})`;
  throw Error('Choose an equation preset.');
}

function derivedPresetFor(formula) {
  const f=String(formula||'').replace(/\s/g,'');
  const letters=[...new Set(f.match(/\b[A-Z]\b/g)||[])];
  const count=letters.length;
  for(const type of ['ptp','rss','rms','mean']){
    if(!count)continue;
    for(const unit of ['kPa','hPa'])if(f===derivedPresetFormula(type,count,unit).replace(/\s/g,''))return type;
  }
  return 'custom';
}

function derivedEditor(rule,prior=[],onChange,formMode=false) {
  let current=rule||defaultDerivedRule(prior);
  const mode=select('',[['equation','Equation'],['lookup','Device calibration lookup']],current.kind==='lookup'?'lookup':'equation',{'aria-label':'Derivation method'});
  const host=el('div');
  const changed=value=>{current=value;if(onChange)onChange(value);};
  const draw=()=>host.replaceChildren(mode.value==='lookup'?derivedLookupEditor(current,prior,changed,formMode):arithmeticDerivedEditor(current,prior,changed,formMode));
  mode.addEventListener('change',()=>{
    const source=prior.find(t=>t.type==='choice');
    current=mode.value==='lookup'?{kind:'lookup',inputs:[{name:source?.name||'',category:source?.category||''}],values:source?choiceOptions(source.description).map(choice=>({choice,value:null})):[]}:defaultDerivedRule(prior);
    changed(current);draw();
  });draw();
  return el('div',{class:'derived-method-editor wide'},field('Derivation method',mode),host);
}
function derivedLookupEditor(rule,prior,onChange,formMode) {
  const choices=prior.filter(t=>t.type==='choice'),key=t=>JSON.stringify([t.name,t.category||'']);
  let selected=choices.find(t=>key(t)===key(rule.inputs?.[0]||{}));
  const hidden=el('input',{type:'hidden',name:formMode?'derived':null,value:JSON.stringify(rule)});
  const pick=select('',[['','Choose the device-selection test…'],...choices.map(t=>[key(t),t.name])],selected?key(selected):'',{'aria-label':'Device selection test'});
  const rows=el('div',{class:'calibration-lookup-rows'});
  const save=()=>{rule={kind:'lookup',inputs:[{name:selected?.name||'',category:selected?.category||''}],values:[...rows.querySelectorAll('input')].map(input=>({choice:input.dataset.choice,value:input.value.trim()===''?null:Number(input.value)}))};hidden.value=JSON.stringify(rule);if(onChange)onChange(rule);};
  const draw=()=>{
    const options=selected?choiceOptions(selected.description):[];
    rows.replaceChildren(...options.map(choice=>{const value=rule.values?.find(row=>row.choice===choice)?.value;return field(choice,el('input',{type:'number',step:'any',value:value??'','data-choice':choice,'aria-label':`Calibration factor for ${choice}`,placeholder:'Not configured',oninput:save}));}));
    if(!options.length)rows.append(el('p',{class:'muted'},'Add the device choices to the earlier multiple-choice test, then enter each device’s calibration factor here.'));
  };
  pick.addEventListener('change',()=>{selected=choices.find(t=>key(t)===pick.value);draw();save();});draw();
  return el('div',{class:'derived-editor wide'},hidden,rule.sample?el('p',{class:'muted'},'Sample devices and placeholder factors. Replace these with your device calibration data.'):null,field('Device selection',pick),el('strong',{},'Calibration factors'),rows,el('p',{class:'muted small'},'A blank or unrecognized selection leaves this result blank. Values are recalculated when the device changes and again on submission.'));
}

function arithmeticDerivedEditor(rule,prior,onChange,formMode=false) {
  rule=rule||defaultDerivedRule(prior);
  const numeric=prior.length?prior.filter(t=>t.type==='numeric'):rule.inputs.map(x=>({...x,type:'numeric'}));
  const inputNumbers=blockNumbers(prior.map(t=>({...t,test_id:t.test_id||t.id})));
  const inputLabel=t=>{const n=inputNumbers.get(t.test_id||t.id)||checkNumber(t.description);return n?`Test ${n} · ${t.name}`:t.name;};
  const key=t=>JSON.stringify([t.name,t.category||'']);
  const selected=rule.inputs.map(x=>key(x));
  const referenced=rule.formula.match(/\b[A-Z]\b/g)||[];
  const required=referenced.length?Math.max(...referenced.map(l=>l.charCodeAt(0)-64)):0;
  while(selected.length<required)selected.push('');
  if(!selected.length)selected.push('','');
  const hidden=el('input',{type:'hidden',name:formMode?'derived':null,value:JSON.stringify(rule)});
  const formula=el('textarea',{'aria-label':'Derived formula',rows:4,value:rule.formula,spellcheck:false,wrap:'soft',placeholder:'Enter an equation using A, B, C…'});
  const rows=el('div',{class:'derived-variable-rows'}),status=el('p',{class:'small derived-formula-status','aria-live':'polite'});
  const update=()=>{
    rule={inputs:selected.map(k=>{const t=numeric.find(x=>key(x)===k);return {name:t?.name||'',category:t?.category||''};}),formula:formula.value};
    hidden.value=JSON.stringify(rule);
    try{if(selected.some(x=>!x))throw Error('Choose a prior test for each variable.');if(formula.value.includes('?'))throw Error('Replace ? in the equation after removing a variable.');QADerived.validate(rule);status.textContent='';}
    catch(err){status.textContent=err.message;}
    if(onChange)onChange(rule);
  };
  const draw=()=>{
    rows.replaceChildren(...selected.map((k,i)=>{
      const letter=String.fromCharCode(65+i);
      const pick=select('',[['','Choose a prior test…'],...numeric.map(t=>[key(t),inputLabel(t)])],k,{'aria-label':`Prior test for ${letter}`,onchange:e=>{selected[i]=e.target.value;update();}});
      const remove=el('button',{type:'button',class:'derived-remove',title:`Remove variable ${letter}`,'aria-label':`Remove variable ${letter}`,onclick:()=>{
        selected.splice(i,1);
        formula.value=formula.value.replace(/\b[A-Z]\b/g,l=>{const n=l.charCodeAt(0)-65;return n===i?'?':n>i?String.fromCharCode(64+n):l;});
        draw();update();
      }},'×');
      return el('div',{class:'derived-variable-row'},el('strong',{class:'derived-variable-letter'},letter),pick,remove);

    }));
    add.disabled=selected.length>=26||!numeric.length;
  };
  const add=el('button',{type:'button',class:'small',onclick:()=>{selected.push('');draw();update();rows.lastElementChild?.querySelector('select')?.focus();}},'+ Add input');
  const preset=select('',[['custom','Custom equation'],['ptp','PTP — temperature / pressure correction'],['rms','RMS — root mean square'],['rss','RSS — distance / magnitude'],['mean','Average — arithmetic mean']],derivedPresetFor(rule.formula),{'aria-label':'Equation preset'});
  const presetNote=el('p',{class:'muted small'});
  const describePreset=()=>{presetNote.textContent=({ptp:'A: temperature in °C · B: pressure. Reference: 22 °C and 101.325 kPa.',rms:'Square each selected input, average the squares, then take the square root.',rss:'Square each selected input, add the squares, then take the square root. Use this for a 3D offset.',mean:'Average all selected inputs.',custom:''})[preset.value];applyPreset.disabled=preset.value==='custom';};
  const applyPreset=el('button',{type:'button',class:'small',onclick:()=>{
    try{
      if(preset.value==='ptp'){
        const defaults=defaultDerivedRule(prior);selected.splice(0,selected.length,...(defaults.inputs.length?defaults.inputs.map(key):selected.slice(0,2)));
        while(selected.length<2)selected.push('');
      }
      const pressure=numeric.find(x=>key(x)===selected[1]);
      formula.value=derivedPresetFormula(preset.value,selected.length,pressure?.unit||'kPa');
      draw();update();describePreset();formula.style.height='auto';formula.style.height=Math.max(120,formula.scrollHeight)+'px';
    }catch(err){status.textContent=err.message;}
  }},'Apply equation');
  preset.addEventListener('change',describePreset);describePreset();
  formula.addEventListener('input',()=>{preset.value=derivedPresetFor(formula.value);describePreset();formula.style.height='auto';formula.style.height=Math.max(120,formula.scrollHeight)+'px';update();});draw();
  try{QADerived.validate(rule);}catch(err){status.textContent=err.message;}
  requestAnimationFrame(()=>{if(formula.clientWidth)formula.style.height=Math.max(120,formula.scrollHeight)+'px';});
  return el('div',{class:'derived-editor wide'},hidden,el('strong',{},'Calculation inputs'),rows,add,
    el('div',{class:'derived-formula-heading'},el('strong',{},'Equation'),infoDisclosure(el('div',{},el('p',{},'Each letter represents the prior test selected beside it. Type that letter in the equation. + Add input creates another variable; × removes it. Replace any ? left by a removed variable before saving.'),el('p',{},'Use numbers, + − * /, parentheses, sqrt(), abs(), min(), max(), or mean(). Example: 100 * (A - B) / A. Missing inputs leave the result blank.')),'Equation help')),
    el('div',{class:'derived-preset-bar'},field('Equation preset',preset),applyPreset),presetNote,formula,status);
}

function testForm(test,prior=[]) {
  const t = test || { type: "numeric", tol_mode: "absolute", active: 1 };
  const type = select("type", Object.entries(TYPE_LABELS), directionType(t)||(QADerived.read(t.description)?'derived':t.type));
  const limits = el("div", { class: "form-grid wide" },
    field("Unit", el("input", { name: "unit", value: t.unit || "", placeholder: "mm, %, cGy, °" })),
    field("Expected value", el("input", { name: "expected", type: "number", step: "any", value: t.expected ?? "" })),
    field("Default Warning ±", el("input", { name: "warn", type: "number", step: "any", min: 0, value: t.warn ?? "" })),
    field("Default Action ±", el("input", { name: "fail", type: "number", step: "any", min: 0, value: t.fail ?? "" })),
    // A one-sided limit is a rule of the test, kept in its description ("[rule: at-least]"), chosen here (Brook, 2026-11-30).
    field("Limits are", select("tol_mode", [["absolute", "Absolute (same units)"], ["percent", "Percent of expected"], ["at-least", "At least the Action value (≥)"],
      ["at-most", "At most the Action value (≤)"]], ONE_SIDED[criterionOf(t.description)] ? criterionOf(t.description) : t.tol_mode)));
  const choices=field('Answer options (one per line)',el('textarea',{name:'choices',rows:5},choiceOptions(t.description).join('\n')),'wide');
  const derivedBox=derivedEditor(QADerived.read(t.description),prior,null,true);
  const sync = () => {limits.hidden=!['numeric','derived'].includes(type.value);choices.hidden=type.value!=='choice';derivedBox.hidden=type.value!=='derived';};
  type.addEventListener("change", sync);
  sync();
  return el("div", { class: "form-grid" },
    t.id ? field("QA list", el("div", { class: "muted" }, t.owner_name || (t.owner_queue_id ? "This list" : "Shared library (used by any list)")), "wide") : null,
    field("Category", el("input", { name: "category", value: t.category || "", placeholder: "e.g. Energy, Spot, Safety" })),
    field("Test name", el("input", { name: "name", value: t.name || "", required: true })),
    field("Type", type),
    choices, derivedBox, limits,
    field("Instructions", el("textarea", { name: "description" }, withReference(withLimitRule(t.description, null), "")), "wide"),
    field("Reference", el("input", { name: "reference", value: referenceOf(t.description), placeholder: "The report this check comes from" }), "wide"),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "active", checked: !!t.active }), "Active"));
}

async function renderTests() {
  const tests = await api("GET", "/api/tests");
  const editable = can("configure");
  page("Tests", "Every test and its limits. To add one, open its QA list.");
  const listNames = [...new Set(tests.map((t) => t.owner_name || "Shared"))].sort((a, b) => a.localeCompare(b));
  const search = el("input", { type: "search", placeholder: "Filter tests…", "aria-label": "Filter tests", class: "search" });
  const listPick = select("list", [["", "All QA lists"], ...listNames.map((n) => [n, n])], "", { "aria-label": "QA list" });
  const sortPick = select("sort", [["list", "QA list, then category"], ["name", "Name"], ["category", "Category"], ["type", "Type"]], "list", { "aria-label": "Sort by" });
  const holder = el("div", { class: "stack" });
  const shortName = (t) => t.name.startsWith(t.category + " – ") ? t.name.slice(t.category.length + 3) : t.name;
  const edit = (t) => editable ? () => modal(`Edit ${t.name}`, testForm(t), async (data) => {
    await api("PUT", `/api/tests/${t.id}`, { ...testFormData(data), owner_queue_id: t.owner_queue_id });
    toast("Test saved");
    route();
  }) : null;
  const limitCells = (t) => [
    el("td", { class: "muted" }, t.type === "numeric" ? "Measured" : typeLabel(t)),
    el("td", { class: "num" }, t.type === "numeric" ? `${fmt(t.expected)} ${t.unit}`.trim() : ""),
    el("td", { class: "num" }, t.type !== "numeric" ? "" : ONE_SIDED[criterionOf(t.description)] ? "" : `${fmt(t.warn)}${t.tol_mode === "percent" ? " %" : ""}`),
    el("td", { class: "num" }, t.type !== "numeric" ? "" : ONE_SIDED[criterionOf(t.description)] ? limitCellText("numeric", { criterion: criterionOf(t.description), fail: t.fail }, "fail") || "" : `${fmt(t.fail)}${t.tol_mode === "percent" ? " %" : ""}`),
    el("td", {}, t.active ? "" : chip("", "Inactive"))];
  const draw = () => {
    const needle = search.value.trim().toLowerCase();
    const shown = tests.filter((t) => {
      const owner = t.owner_name || "Shared";
      if (listPick.value && owner !== listPick.value) return false;
      return !needle || `${owner} ${t.category} ${t.name}`.toLowerCase().includes(needle);
    });
    if (!shown.length) {
      holder.replaceChildren(el("div", { class: "card empty" }, tests.length ? "No tests match." : "No tests yet."));
      return;
    }
    if (sortPick.value === "list") {
      // Grouped: one section per QA list and category, in the list's own order.
      const groups = new Map();
      for (const t of shown) {
        const key = `${t.owner_name || "Shared"} › ${t.category || "General"}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(t);
      }
      holder.replaceChildren(...[...groups].map(([heading, list]) => el("details", { class: "card section", open: !!needle || !!listPick.value || groups.size <= 3 },
        el("summary", {}, el("strong", {}, heading), el("span", { class: "section-summary" }, `${list.length}`)),
        table(["Test", "QA list", "Type", "#Expected", "#Warning ±", "#Action ±", ""], list.map((t) =>
          el("tr", { class: editable ? "clickable" : "", onclick: edit(t) }, el("td", {}, el("strong", {}, shortName(t))),
            el("td", { class: "muted" }, t.owner_name || "Shared"), ...limitCells(t)))))));
      return;
    }
    // Flat: one table sorted by the chosen column, with the QA list shown on every row.
    const keys = { name: (t) => shortName(t), category: (t) => t.category || "General", type: (t) => typeLabel(t) };
    const key = keys[sortPick.value];
    const sorted = shown.slice().sort((a, b) => key(a).localeCompare(key(b)) || (a.owner_name || "").localeCompare(b.owner_name || "") || shortName(a).localeCompare(shortName(b)));
    holder.replaceChildren(table(["Test", "QA list", "Category", "Type", "#Expected", "#Warning ±", "#Action ±", ""], sorted.map((t) =>
      el("tr", { class: editable ? "clickable" : "", onclick: edit(t) },
        el("td", {}, el("strong", {}, shortName(t))),
        el("td", { class: "muted" }, t.owner_name || "Shared"),
        el("td", { class: "muted" }, categoryLabel(t.category) || "General"),
        ...limitCells(t)))));
  };
  for (const control of [search, listPick, sortPick]) {
    control.addEventListener("input", draw);
    control.addEventListener("change", draw);
  }
  app.append(el("div", { class: "row toolbar" }, search, el("label", { class: "inline" }, "QA list ", listPick), el("label", { class: "inline" }, "Sort by ", sortPick)), holder);
  draw();
}

// ---------------------------------------------------------------------------
// History, review, trends
// ---------------------------------------------------------------------------

// Review QA: what is waiting for a physicist's sign-off, then what was reviewed recently.
function canTrashQa(run) {return can('review') || can('therapist_approve') || can('perform') && run.performed_by===state.user.id && run.review_status==='pending';}
// Move a run to Trash (asks first), or restore it from Trash.
function qaTrashAction(run){
  return e=>{
    e?.stopPropagation();
    if(run.trashed_at){api('POST',`/api/runs/${run.id}/trash`,{trashed:false}).then(()=>{toast('QA restored');route();}).catch(err=>toast(err.message,true));return;}
    modal('Move QA to trash',el('div',{},el('p',{},`${run.machine_name} · ${run.queue_name} · ${run.qa_date}`),el('p',{class:'muted small'},'Removes this submission from review, history charts and completion counts. You can restore it from Trash.')),async()=>{await api('POST',`/api/runs/${run.id}/trash`,{trashed:true});toast('QA moved to trash');if(location.hash.startsWith('#/runs/'))location.hash='#/review';else route();},'Move to trash');
  };
}
function qaTrashButton(run) {
  if(!canTrashQa(run))return null;
  return el('button',{type:'button',class:run.trashed_at?'button small':'button danger small qa-trash-icon',title:run.trashed_at?'Restore QA':'Move QA to trash','aria-label':run.trashed_at?'Restore QA':'Move QA to trash',onclick:qaTrashAction(run)},run.trashed_at?'Restore':svg('svg',{viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'},svg('path',{d:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'})));
}

// Past Sphinx imports that still wait for review can be recorded as history (POST /api/runs/record-history): their
// results, limits and verdicts stay, and they leave the review queues. Physicist or Admin only.
async function recordHistoryDialog() {
  const machines = await api('GET', '/api/machines');
  const d = new Date(); d.setDate(d.getDate() - 1);
  const until = el('input', { type: 'date', name: 'until', required: true, value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` });
  const machine = select('machine_id', [['', 'All'], ...machines.slice().sort(machineOrder).map((m) => [m.id, m.name])], '');
  const list = select('assignment_id', [['', 'All']], '');
  const count = el('p', { role: 'status' });
  const body = () => ({ until: until.value, machine_id: machine.value ? Number(machine.value) : null, assignment_id: list.value ? Number(list.value) : null });
  let asked = 0, confirmButton = null;
  const refresh = async () => {
    const ask = ++asked;
    confirmButton.disabled = true;
    if (!until.value) { count.textContent = 'Choose a date.'; return; }
    count.textContent = 'Counting…';
    try {
      const { count: n } = await api('POST', '/api/runs/record-history', { ...body(), dry_run: true });
      if (ask !== asked) return;
      count.textContent = n ? `${n} imported Sphinx run${n === 1 ? '' : 's'} will be recorded as history. Their results and verdicts are kept; they will no longer wait for review.`
        : 'No imported Sphinx runs up to that date are waiting for review.';
      confirmButton.disabled = !n;
    } catch (err) { if (ask === asked) count.textContent = err.message; }
  };
  machine.addEventListener('change', async () => {
    // Until the new machine's lists are in and counted, the count on screen is for the old choice: Confirm waits.
    asked++; confirmButton.disabled = true; count.textContent = 'Counting…';
    const chosen = machine.value;
    const schedules = chosen ? await api('GET', `/api/machines/${chosen}/assignments`).catch(() => []) : [];
    if (chosen !== machine.value) return;
    list.replaceChildren(...[['', 'All'], ...schedules.map((a) => [a.id, a.queue_name])].map(([v, label]) => el('option', { value: v }, label)));
    refresh();
  });
  list.addEventListener('change', refresh);
  until.addEventListener('change', refresh);
  const dialog = modal('Record past imports as history', el('div', {}, field('Machine', machine), field('QA list', list), field('QA dates up to', until), count), async () => {
    const { count: n } = await api('POST', '/api/runs/record-history', body());
    toast(`${n} run${n === 1 ? '' : 's'} recorded as history`);
    route();
  }, 'Confirm');
  confirmButton = dialog.querySelector('button[type=submit]');
  refresh();
}

async function renderReview() {
  // Submitted runs and the trash in one request: one round trip, not two in a row.
  const [runs, trashed] = await apiBatch(["/api/runs?limit=400", "/api/runs?trashed=1&limit=200"]);
  page("Review QA", can("therapist_approve")&&!can("review")?"Check submitted QA and sign your therapist review.":"Submitted QA waiting for review, then recent decisions.", [el("a", { class: "button", href: "#/runs" }, "All past results")]);
  // A row (or its date) opens the run; no buttons in the rows. Moving a run to trash is on the run's own page; a run in
  // Trash keeps its Restore button.
  const row = (r, { review = true, trash = false } = {}) => el("tr", { class: "clickable", onclick: () => (location.hash = `#/runs/${r.id}`) },
    el("td", {}, el("a", { href: `#/runs/${r.id}`, title: shortDate(r.qa_date) }, compactDate(r.qa_date))),
    el("td", {}, el("strong", {}, machineLabel(r.machine_name))),
    el("td", {}, r.queue_name),
    el("td", {}, r.performer_name || r.performer || el("span", { class: "muted" }, "—")),
    el("td", {}, chip(r.overall)),
    review ? el("td", {}, reviewChip(r, true)) : null,
    trash ? el("td", { class: "center" }, qaTrashButton(r)) : null);
  const waitingCols = [["Date", "11%"], ["Machine", "14%"], ["QA list", "39%"], ["Performed by", "22%"], ["Result", "14%"]];
  const reviewedCols = [["Date", "10%"], ["Machine", "12%"], ["QA list", "30%"], ["Performed by", "17%"], ["Result", "12%"], ["Review", "19%"]];
  const trashCols = [["Date", "10%"], ["Machine", "12%"], ["QA list", "26%"], ["Performed by", "15%"], ["Result", "11%"], ["Review", "18%"], ["", "8%"]];
  const pending = runs.filter((r) => r.review_status === "pending" && r.review_ready !== false);
  const waitingTherapist=runs.filter(r=>r.review_status==='pending'&&r.therapist_approval_required&&(!r.therapist_approved_by||r.review_ready===false));
  const decided = runs.filter((r) => r.review_status === "approved" || r.review_status === "rejected").slice(0, 25);
  const queue = (id, title, list) => [el("h2", { class: "section-head modality-head", id }, title, el("span", { class: "modality-count" }, String(list.length))),
    fixedTable(waitingCols, list.map((r) => row(r, { review: false })), "Nothing is waiting for review.")];
  const physics = queue("physics-review-queue", "Awaiting Physics Review", pending), therapy = queue("therapy-review-queue", "Awaiting Therapy Review", waitingTherapist);
  // Your own queue first (a physicist's or an admin's: physics; otherwise therapy), then recent decisions, then Trash.
  app.append(can("review") ? [physics, therapy] : [therapy, physics],
    el("h2", { class: "section-head" }, "Recently reviewed"), fixedTable(reviewedCols, decided.map((r) => row(r)), "No reviews yet."));
  if(trashed.length)app.append(el('details',{class:'card qa-trash-list'},el('summary',{},`Trash (${trashed.length})`),fixedTable(trashCols,trashed.map((r)=>row(r,{trash:true})),'Trash is empty.')));
  const stage=queryParams().get('stage');
  if(stage==='therapy'||stage==='physics') requestAnimationFrame(()=>document.getElementById(`${stage}-review-queue`)?.scrollIntoView({block:'start'}));
}

async function renderRuns() {
  const params = queryParams();
  const [machines, queues, runs] = await Promise.all([api("GET", "/api/machines"), api("GET", "/api/queues"), api("GET", `/api/runs?${params}`)]);
  page("Past results", "Newest first.");
  const filters = el("form", { class: "row runs-filters" },
    select("machine_id", [["", "All machines"], ...machines.slice().sort(machineOrder).map((m) => [m.id, m.name])], params.get("machine_id")),
    select("queue_id", [["", "All QA lists"], ...queues.map((q) => [q.id, q.name])], params.get("queue_id")),
    select("review_status", [["", "Any review status"], ...Object.entries(REVIEW_LABEL)], params.get("review_status")));
  filters.addEventListener("change", () => {
    const next = new URLSearchParams(Object.entries(formData(filters)).filter(([, v]) => v));
    location.hash = `#/runs${next.toString() ? "?" + next : ""}`;
  });
  app.append(filters, el("br"));
  app.append(fixedTable([["Date", "12%"], ["Machine", "14%"], ["QA list", "40%"], ["Result", "14%"], ["Review", "20%"]], runs.map((r) =>
    el("tr", { class: "clickable", onclick: () => (location.hash = `#/runs/${r.id}`) },
      el("td", {}, tableDate(r.qa_date)),
      el("td", {}, machineLabel(r.machine_name)), el("td", {}, r.queue_name),
      el("td", {}, chip(r.overall)),
      el("td", {}, reviewChip(r, true)))), "No runs match."));
  // The list stops at its limit (200 unless the link asks for more, at most 1000): say so, and offer the rest.
  const limit = Number(params.get("limit")) || 200;
  if (runs.length >= limit) {
    const more = new URLSearchParams(params); more.set("limit", "1000");
    app.append(el("p", { class: "muted" }, `Newest ${runs.length} shown.`, limit < 1000 ? [" ", el("a", { href: `#/runs?${more}` }, "Show more")] : null));
  }
}

// A self-contained PDF exporter shared by the server and browser builds.
function qaReportPdf(run) {
  const clean = (value) => String(value ?? "").replace(/Δ/g, 'Deviation').replace(/±/g, '+/-').replace(/[–—]/g, '-').replace(/°/g, ' deg').replace(/[^\x20-\x7e\n]/g, '?');
  const wrap = (value, width = 92) => clean(value).split('\n').flatMap((line) => {
    const out = [];
    while (line.length > width) { let at = line.lastIndexOf(' ', width); if (at < 1) at = width; out.push(line.slice(0, at)); line = line.slice(at).trimStart(); }
    out.push(line); return out;
  });
  const verdict = (v) => ({ pass: 'PASS', warn: 'WARNING', fail: 'ACTION' }[v] || clean(v || 'Recorded').toUpperCase());
  const lines = [run.queue_name, `Machine: ${run.machine_name} | QA date: ${run.qa_date} | Run: ${run.id}`,
    `Performed by: ${run.performer_name || run.performer || ''} | Recorded: ${run.performed_at || ''}`,
    `Overall: ${verdict(run.overall)} | Review: ${reviewStatusText(run)}`];
  if (run.therapist_approval_required || run.therapist_approved_by) lines.push(`Therapist approval: ${run.therapist_approved_by ? `${run.therapist_approver_name || run.therapist_approved_by} | ${run.therapist_approved_at}` : 'Awaiting therapist sign-off'}`);
  if (run.reviewed_at) lines.push(`Reviewed by: ${run.reviewer_name || run.reviewer || ''} | ${run.reviewed_at}`);
  if (run.comment) lines.push(`Notes: ${run.comment}`);
  if (run.review_comment) lines.push(`Review note: ${run.review_comment}`);
  lines.push('');
  const blocks = [lines.flatMap((x) => wrap(x))];
  // Tests on one row ("Same row as the test above") share its number, as on the QA form; otherwise 1, 2, 3, ...
  const numbers = blockNumbers(run.results || []), counted = new Map();
  sharedRows(run.results || [], numbers).forEach((row, i) => row.forEach((r) => counted.set(r, i + 1)));
  for (const r of run.results || []) {
    const unit = r.unit && r.unit !== 'unitless' ? r.unit : '';
    const value = r.value_num == null && r.value_text == null ? 'Unanswered' : r.type === 'boolean' ? (r.value_num ? 'Yes' : 'No') : r.type === 'numeric' ? `${r.value_num ?? ''} ${unit}` : r.value_text || '';
    const block = [`${counted.get(r)}. ${r.name}`, `Result: ${value} | ${verdict(r.status)}`];
    if (r.type === 'numeric') {
      const suffix = r.tol_mode === 'percent' ? '%' : unit;
      block.push(`Baseline: ${r.expected ?? 'Not set'} ${unit} | Warning: +/- ${r.warn ?? 'Not set'} ${suffix} | Action: +/- ${r.fail ?? 'Not set'} ${suffix}`);
      if (r.expected != null && r.value_num != null) block.push(`Deviation: ${Number((r.value_num - r.expected).toPrecision(7))} ${unit}`);
    }
    if (r.comment) block.push(`Comment: ${r.comment}`);
    blocks.push([...block.flatMap((x) => wrap(x)), '']);
  }
  const pages = [[]];
  for (const block of blocks) {
    if (pages.at(-1).length && pages.at(-1).length + block.length > 44) pages.push([]);
    for (const line of block) { if (pages.at(-1).length >= 44) pages.push([]); pages.at(-1).push(line); }
  }
  const objects = [null, '<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const pageIds = [];
  const escape = (s) => clean(s).replace(/([\\()])/g, '\\$1');
  pages.forEach((page, index) => {
    const pageId = objects.length, streamId = pageId + 1; pageIds.push(pageId);
    const stream = `BT /F1 15 Tf 48 750 Td (${escape('GatorQA - QA Completion Report')}) Tj ET\n` +
      page.map((line, row) => `BT /F1 10 Tf 48 ${720 - row * 14} Td (${escape(line)}) Tj ET`).join('\n') +
      `\nBT /F1 8 Tf 48 40 Td (Run ${escape(run.id)} | Page ${index + 1} of ${pages.length} | Review status: ${escape(run.review_status || 'pending')}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  let pdf = '%PDF-1.4\n', offsets = [0];
  for (let id = 1; id < objects.length; id++) { offsets.push(pdf.length); pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`; }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n` + offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}
function downloadWorkbookBlob(blob, date) {
  const url=URL.createObjectURL(blob), a=el('a',{href:url,download:`TrueBeam-Monthly-QA-${date}.xlsx`});a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function monthlyWorkbookTools(template, entries=null, qaDate=null) {
  const dateInput=qaDate || el('input',{type:'date',value:localIso(new Date())});
  const picker=el('input',{type:'file',accept:'.xlsx',hidden:true,'aria-label':'Upload completed monthly Excel workbook'});
  picker.addEventListener('change',async()=>{
    const file=picker.files[0];if(!file)return;
    try {
      const parsed=await QAExcel.readFile(file);
      const matched=template.items.filter(t=>Object.hasOwn(parsed.values,QAExcel.keyOf(t)));
      if(!matched.length)throw Error('No matching completed results were found in this workbook.');
      const date=el('input',{type:'date',value:dateInput.value||localIso(new Date()),required:true});
      const preview=el('div',{},el('p',{},`${matched.length} matching values in ${file.name}. Original baselines and portal limits stay unchanged.`),field('QA date',date),
        el('details',{},el('summary',{},'Preview results'),table(['Test','Value'],matched.map(t=>el('tr',{},el('td',{},t.name),el('td',{},String(parsed.values[QAExcel.keyOf(t)])))))));
      modal(entries?'Fill QA from Excel':'Import monthly QA for review',preview,async()=>{
        if(entries){for(const e of entries){const key=QAExcel.keyOf(e.item);if(!Object.hasOwn(parsed.values,key))continue;const value=parsed.values[key];e.input.value=e.item.type==='boolean'?(value==='PASS'?'pass':'fail'):String(value);e.input.dispatchEvent(new Event('input'));}qaDate.value=date.value;qaDate.dispatchEvent(new Event('change'));toast('Excel values filled. Review, then submit.');}
        else {const result=await api('POST',`/api/assignments/${template.assignment.id}/runs`,{qa_date:date.value,comment:`Imported from ${file.name}`,results:matched.map(t=>({test_id:t.test_id,value:t.type==='boolean'?parsed.values[QAExcel.keyOf(t)]==='PASS':parsed.values[QAExcel.keyOf(t)]}))});toast('Monthly Excel imported for review');location.hash=`#/runs/${result.id}`;}
      },entries?'Fill results':'Import for review');
    } catch(err){toast(err.message,true);}finally{picker.value='';}
  });
  return el('div',{class:'card row monthly-workbook-tools'},el('strong',{},'Monthly Excel'),picker,
    el('button',{type:'button',onclick:()=>picker.click()},'Upload Excel'),
    entries?el('button',{type:'button',onclick:async()=>{try{downloadWorkbookBlob(await QAExcel.exportFile(QAExcel.valuesFromEntries(entries),dateInput.value,state.user.full_name||state.user.username),dateInput.value);}catch(err){toast(err.message,true);}}},'Download Excel'):null,
    el('span',{class:'small muted'},'Keeps the original workbook layout, sheets, formulas and images.'));
}

async function downloadQaReport(id) {
  const run = await api('GET', `/api/runs/${id}`);
  const url = URL.createObjectURL(qaReportPdf(run));
  const link = document.createElement('a');
  link.href = url;
  link.download = `QA-${run.machine_name}-${run.qa_date}-run-${id}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function therapistReviewCheck(test) {
  return /^qa reviewed by therapist\?$/i.test((test.name||'').trim()) || /Template 4\.06\./.test(test.description||'');
}
async function renderReviewMeasurements(run) {
  // History column: this run's own tests up to its own date; the 3 results before it are among the newest 61 points
  // (a margin for several runs on one date). The quick trend fetches its own points when clicked.
  const runTests=[...new Set(run.results.map(r=>r.test_id))].join(',');
  // The list's template and the history in one request (GET /api/batch), not two side by side: on a site that runs the
  // backend once per request, a second request at the same time goes to a second server, which may first have to start
  // or catch up with the latest records. Each answer that failed is left out, as before.
  const paths=[`/api/assignments/${run.assignment_id}/template`,...(runTests?[`/api/machines/${run.machine_id}/trends?tests=${runTests}&until=${run.qa_date}&last=61`]:[])];
  const answers=await api('GET',`/api/batch?paths=${encodeURIComponent(JSON.stringify(paths))}`).catch(()=>[]);
  const template=answers[0]?.ok?answers[0].value:null, history=answers[1]?.ok?answers[1].value:{};
  const numbers=blockNumbers(template?.items||run.results), fallback=blockNumbers(run.results);
  const numberFor=r=>numbers.get(r.test_id)||checkNumber(r.description)||fallback.get(r.test_id)||'';
  const groups=new Map();
  for(const r of run.results){const n=sectionNumber(r),named=sectionNameOf(r);const key=`${n}|${named||r.category||'General'}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  // Tests marked "Same row as the test above" are one row of the table, as on the QA form (measureTable's lineRow): each
  // test a line of its own on the table's columns (lineGrid), with what was recorded under Measured (a Pass / Fail
  // answer as its chip under Result), its unit, limits, result and deviation in their columns, and its comment under it.
  // Words the names share are said once, in bold, at the left of their names.
  const lineRun=parts=>{
    const rows=parts.map(p=>({test:p.r,unit:p.unit,limits:p.limits,p})),line=lineLayout(rows,qaDisplayName);
    const naming=(button,text)=>{if(button)for(const key of ['title','aria-label'])button.setAttribute(key,`${button.getAttribute(key)}: ${text}`);return button;};
    const limitCell=(p,key)=>limitCellText(p.r.type,p.limits,key);
    const {grid}=lineGrid(rows,line,(x,i)=>{
      const p=x.p,r=p.r,label=line.labels[i],own=line.ownLimits(x);
      return {name:label?el('span',{class:'qa-line-name'},label):null,info:line.fromDevice(i)?null:naming(testDetailsButton(r,run.results,numbers),label||r.name),
        under:own?el('span',{class:'qa-limits qa-limits-under'},own):null,chooser:r.type==='choice'&&!!deviceKindOf(r),answer:p.measured,
        baseline:r.type==='boolean'||r.type==='status'?null:r.expected==null?el('span',{class:'muted'},'—'):fmt(r.expected),unit:r.type==='boolean'?null:p.unit||null,
        warn:limitCell(p,'warn'),action:limitCell(p,'fail'),result:p.missing?null:p.result,comment:r.comment?el('span',{class:'qa-shared-note'},r.comment):null,title:r.name};
    });
    return {main:(line.judged.find(x=>x.limits.warn!=null||x.limits.fail!=null)||line.judged[0]||rows.find(x=>x.test.type==='numeric')||rows[0]).p,
      named:rows.filter(x=>x.test.type==='numeric').length>1,   // several numbers on the row: its History says whose it is
      label:null,cell:el('td',{class:'qa-measured qa-shared-cell qa-line-cell',colspan:QA_SHARED_COLUMNS.length},grid)};
  };
  // A section's rows: tests on one row together, except tests named for the axes of one thing (an X / Y pair), which
  // are rows of their own here, as the axes of X / Y / Z are.
  const runRows=results=>sharedRows(results,numbers).flatMap(group=>group.length>1&&joinedNames(group.map(r=>qaDisplayName(r)))?.axes?group.map(r=>[r]):[group]);
  let last=null;
  for(const[key,results]of [...groups].sort(([a],[b])=>Number(a.split('|')[0])-Number(b.split('|')[0]))){
    const [n,category]=key.split('|');
    // One decimal count for the section's History, as on the QA form (Measured and Baseline keep their own precision).
    const dp=decimalsOf(results.filter(r=>r.type==='numeric').flatMap(r=>[...(history[r.test_id]||[]).slice(-5).map(h=>h.value),r.expected]));
    if(n!==last){app.append(el('h2',{class:'section-head'},sectionTitle(Number(n),[...groups.keys()].filter(k=>k.startsWith(n+'|')).map(k=>k.split('|')[1]),sectionNameOf(results[0]))));last=n;}
    const tbody=el('tbody');
    for(const group of runRows(results)){
      const parts=group.map(r=>{
        const unit=r.unit&&r.unit!=='unitless'?r.unit:'';
        const missing=r.value_num==null&&r.value_text==null;
        // A Pass / Fail answer is the Result chip itself; writing it under Measured too would repeat it.
        const amount=missing||r.type==='boolean'||r.type==='status'||['text','choice'].includes(r.type)?null:QADerived.read(r.description)||/\[calc:/.test(r.description||'')?Number(r.value_num).toPrecision(3):fmt(r.value_num);
        const value=missing?'Unanswered':r.type==='boolean'||r.type==='status'?'':['text','choice'].includes(r.type)?r.value_text:amount;   // (the Unit column says the unit)
        const measured=el('div',{class:'review-measured'},value);
        if(therapistReviewCheck(r)&&run.therapist_approval_required&&!run.trashed_at&&can('therapist_approve')){
          const {value:input,control}=passFailInput(r.name,false,false);
          // The form's own Yes is not a sign-off: Pass shows as chosen once the run is signed, so one click signs it.
          const original=r.value_num==null||r.value_num&&!run.therapist_approved_by?'':r.value_num?'pass':'fail';input.value=original;
          const sync=()=>control.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.value===input.value));sync();
          input.addEventListener('input',async()=>{
            const decision=input.value||'clear',scroll={x:scrollX,y:scrollY};control.querySelectorAll('button').forEach(b=>b.disabled=true);control.setAttribute('aria-busy','true');
            try{
              if(decision==='clear'&&run.therapist_approved_by)await api('POST',`/api/runs/${run.id}/therapist-unapprove`,{});
              else await api('POST',`/api/runs/${run.id}/therapist-review`,{decision});
              await route();requestAnimationFrame(()=>scrollTo(scroll.x,scroll.y));toast(decision==='pass'?'Saved. Awaiting Physics Review.':'Saved. Awaiting Therapy Review.');
            }catch(err){input.value=original;sync();control.querySelectorAll('button').forEach(b=>b.disabled=false);control.removeAttribute('aria-busy');toast(err.message,true);}
          });
          measured.replaceChildren(control);
        }
        const limits={expected:r.expected,warn:r.warn,fail:r.fail,tol_mode:r.tol_mode,...(criterionOf(r.description)?{criterion:criterionOf(r.description)}:{})};
        const deviation=r.type==='numeric'&&!missing?deviationText(r.value_num,limits,unit):null,verdict=chip(r.status);
        if(deviation)verdict.title=deviation.textContent;   // where a line of tests shows PASS alone, its Δ is on the chip
        return {r,unit,missing,amount:amount??value,measured,limits,result:el('div',{class:'status-cell'},verdict,deviation)};
      });
      const inline=parts.length>1?lineRun(parts):null,lead=parts[0].r,{r,unit,measured,limits,result}=inline?inline.main:parts[0];   // whose history and trend the row shows
      const prior=(history[r.test_id]||[]).filter(h=>h.run_id!==run.id&&h.qa_date<=run.qa_date);
      const recent=[...prior].reverse().slice(0,3);
      // A chip says the number alone (the Unit column says the unit; the whole is on hover), so it fits its slot.
      const answered=r.type==='boolean'||r.type==='status',histText=h=>answered?answerWord(r.type,r.unit,h.value,h.status):fmt(h.value,dp),histTitle=h=>answered?histText(h):`${fmt(h.value,dp)}${unit?' '+unit:''}`;
      const hist=recent.length?el('span',{class:'hist-row'},recent.map(h=>el('span',{class:`hist ${h.status}`,title:`${h.qa_date}: ${histTitle(h)}`},el('span',{class:'small'},new Date(h.qa_date+'T00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})),el('span',{},histText(h))))):el('span',{class:'muted small'},'—');
      const chart=el('tr',{class:'quick-trend',hidden:true},el('td',{colspan:QA_COLUMNS.length}));
      // The quick trend shows the newest 60 points of this test, fetched on the first click: the page's own history
      // stops at this run's date, which would leave an early or trashed run's chart empty.
      let quick=null;
      const trend=el('button',{class:'icon-btn',type:'button',title:'Show the trend here','aria-label':`Show trend for ${r.name}`,onclick:async()=>{
        if(!chart.hidden){chart.hidden=true;return;}
        // A failed fetch counts as no points, as the page's own history request always has.
        if(!quick)quick=await api('GET',`/api/trend?machine_id=${run.machine_id}&test_id=${r.test_id}`).then(x=>x.points||[],()=>[]);
        const pts=quick.slice(-60);
        if(!pts.length)return toast('No numeric results yet for this test.',true);
        chart.firstChild.replaceChildren(el('div',{class:'row'},el('strong',{},r.name),el('span',{class:'spacer'}),el('a',{href:`#/trends?machine_id=${run.machine_id}&list=${run.assignment_id}&test_id=${r.test_id}&range=365`},'Full trend')),seriesChart([{label:r.name,points:pts}],unit,{small:true,yLabel:yAxisLabel([r.name])}));
        chart.hidden=false;
      }},trendIcon(16));
      const details=inline?null:testDetailsButton(r,run.results,numbers);
      // A test is one line: its limits are in the Warning ± and Action ± columns; the line under its name says them only
      // while both columns are hidden (app.css, .qa-no-limit-cols).
      const under=inline||r.type!=='numeric'?null:qaLimitsLine(limits,unit);
      if(under)under.classList.add('qa-limits-under');
      const limitCell=key=>limitCellText(r.type,limits,key);
      const row=el('tr',{'data-test-id':lead.test_id,class:inline?'qa-line-row':null},
        el('td',{class:'qa-n'},numberFor(lead)),
        inline&&inline.label?inline.label:null,
        inline?inline.cell:el('td',{class:'qa-label'},el('div',{class:'qa-test-title'},el('div',{class:'qa-test-name'},qaTestName(r,qaDisplayName(r),details)),details),under),
        inline?null:el('td',{class:'qa-unit','data-label':'Unit'},r.type==='boolean'?null:unit||null),
        inline?null:el('td',{class:'qa-baseline num','data-label':'Baseline'},r.type==='boolean'||r.type==='status'?null:r.expected==null?'—':fmt(r.expected)),
        inline?null:el('td',{class:'qa-measured','data-label':'Measured'},measured),
        inline?null:el('td',{class:'qa-warn num','data-label':'Warning ±'},limitCell('warn')),
        inline?null:el('td',{class:'qa-action num','data-label':'Action ±'},limitCell('fail')),
        inline?null:el('td',{class:'qa-result','data-label':'Result'},result),
        el('td',{class:'qa-directions','data-label':'Directions'},directionsCell(r)),
        el('td',{class:'qa-comment','data-label':'Comment'},inline?(parts.some(x=>x.r.comment)?null:'—'):r.comment?noteButton(r.comment):'—'),
        el('td',{class:'history-cell','data-label':'History'},inline&&inline.named&&recent.length?el('div',{class:'qa-shared-name'},qaDisplayName(r)):null,hist),
        el('td',{class:'qa-trends','data-label':'Trends'},r.type==='numeric'?trend:'—'));
      orderMeasurementRow(row);
      tbody.append(row,chart);
    }
    app.append(el('section',{class:'card section review-section'},el('div',{class:'review-section-title'},categoryLabel(category)),el('div',{class:'measure-wrap'},el('table',{class:'measure-table review-measure-table'+(category==='HDR treatment-day QA'?' hdr-qa-table':'')},el('thead',{},el('tr',{},qaHeaders())),tbody))));
    layoutQaTable(tbody.closest('table'),'review');   // the person's columns for a saved run
    fitQaTable(tbody.closest('table'));
  }
}

async function renderRun(id) {
  const run = await api("GET", `/api/runs/${id}`);
  // The way back: Perform QA when the run was opened from there (Submit, a last result); Machine Trends when opened from
  // a chart, a value or an insight (Back, to the place it was left there, when it was opened from there in this tab; else
  // that machine and list); otherwise Review QA (its tab).
  const from = queryParams().get('from');
  const back = from === 'perform' ? ['#/perform-qa', 'Perform QA'] : from === 'trends' ? [`#/trends?machine_id=${run.machine_id}&list=${run.assignment_id}`, 'Machine Trends'] : ['#/review', 'Review QA'];
  const backClick = from === 'trends' ? (e) => { if (history.state?.gatorqaFrom?.startsWith('#/trends')) { e.preventDefault(); history.back(); } } : null;
  // A calm head (Brook, 2026-11-30: "much more simplified of a minimalist design", "it looks too busy"): the way back
  // above the title, one line of when, who and how, one line of result and review; Download PDF, and the rest under More,
  // each said in words.
  const excel = window.QAExcel?.supported(run) ? async()=>{try{const values={};for(const r of run.results){const key=QAExcel.keyOf(r),m=QAExcel.data().mapping.find(x=>x.key===key);if(!key||m?.formula)continue;values[key]=r.type==='boolean'?(r.value_num==null?null:r.value_num?'PASS':'FAIL'):r.type==='numeric'?r.value_num:r.value_text;}downloadWorkbookBlob(await QAExcel.exportFile(values,run.qa_date,run.performer_name||run.performer),run.qa_date);}catch(err){toast(err.message,true);}} : null;
  const performer = personName(run.performer_name, run.performer);
  page(`${run.machine_name} · ${run.queue_name}`, `${shortDate(run.qa_date)} · ${run.performed_at.slice(11, 16)} · ${performer}${run.source === "sphinx" ? " · imported file" : ""}`,
    [el("button", { type: "button", onclick: () => downloadQaReport(id).catch((err) => toast(err.message, true)) }, "Download PDF"),
      actionMenu("More", [["Column Chooser", (event, at) => openQaColumnChooser("review", null, at), "Show, hide and move columns (or right-click a heading)"],
        excel ? ["Download Excel", excel] : null,
        canTrashQa(run) ? [run.trashed_at ? "Restore from Trash" : "Move to Trash", qaTrashAction(run)] : null])]);
  app.querySelector(".page-head > div").prepend(el("a", { class: "page-back", href: back[0], onclick: backClick }, `← ${back[1]}`));
  const unanswered = run.results.filter(r => r.value_num == null && r.value_text == null);
  app.append(el("div", { class: "run-status" }, chip(run.overall), reviewChip(run),
    run.reviewed_by ? el("span", { class: "muted small" }, `${personName(run.reviewer_name, run.reviewer)}, ${run.reviewed_at.slice(0, 16).replace("T", " ")}`) : null,
    unanswered.length ? el("span", { class: "muted small", title: "Submitted for review; a missing result is not a pass." }, `${unanswered.length} of ${run.results.length} unanswered`) : null));
  // What else the run says, only when it says it: a therapist sign-off given before (a run recorded as history keeps it;
  // the review card below is for runs that ask for one), the notes, the review note.
  const notes = [run.therapist_approved_by && !run.therapist_approval_required ? ["Therapist review", `Signed by ${run.therapist_approver_name || 'therapist'} · ${run.therapist_approved_at.replace('T', ' ')}`] : null,
    run.comment ? ["Notes", run.comment] : null, run.review_comment ? ["Review note", run.review_comment] : null].filter(Boolean);
  if (notes.length) app.append(el("dl", { class: "run-notes" }, notes.map(([k, v]) => [el("dt", {}, k), el("dd", { class: "pre" }, v)])));
  if (run.trashed_at) app.append(el("p",{class:"card"},"This QA is in Trash. ",run.trash_reason||"Created in error"));
  await renderReviewMeasurements(run);

  if (!run.trashed_at && run.therapist_approval_required) {
    app.append(el('section',{class:'card review-workflow'},
      el('div',{},el('strong',{},'Therapist review'),el('span',{class:'small'},run.therapist_approved_by?`Signed by ${run.therapist_approver_name||'therapist'} · ${run.therapist_approved_at.replace('T',' ')}`:'Mark the therapist-review test above.')),
      el('span',{class:'workflow-arrow','aria-hidden':'true'},'→'),
      el('div',{},el('strong',{},'Physicist approval'),el('span',{class:'small'},run.review_status==='approved'?'Approved':run.review_status==='rejected'?'Rejected':run.therapist_approved_by&&run.review_ready!==false?'Awaiting Physics Review':'Awaiting Therapy Review'))));
    if(!run.results.some(therapistReviewCheck)&&!run.therapist_approved_by&&run.review_status==='pending'&&can('therapist_approve'))app.append(el('button',{class:'primary',onclick:async()=>{try{await api('POST',`/api/runs/${id}/therapist-approve`,{});route();}catch(err){toast(err.message,true);}}},'Sign therapist review'));
  }
  if (!run.trashed_at && run.review_status === "pending" && run.review_ready !== false && can("review") && mayApprove(run)) {
    if (run.performed_by === state.user.id) {
      app.append(el("p", { class: "muted" }, "Someone else needs to review this run, because you performed it."));
    } else {
      const comment = el("textarea", { placeholder: "Review note (optional)", 'aria-label': 'Review note (optional)' });
      const error = el("p", { class: "error" });
      const decide = (decision) => async () => {
        error.textContent = "";
        buttons.forEach((b) => { b.disabled = true; });   // until the next page is drawn: a decision is sent once
        const gen = routeGen;
        try {
          await api("POST", `/api/runs/${id}/review`, { decision, comment: comment.value });
        } catch (err) {
          error.textContent = err.message;
          buttons.forEach((b) => { b.disabled = false; });
          return;
        }
        toast(decision === "approved" ? "Approved" : "Rejected");
        if (gen !== routeGen) return;   // saved; a page opened meanwhile stays as it is
        if (decision !== "approved") return route();   // Reject stays on the run
        // Approve opens the next run waiting for this physicist (none left: Review QA).
        const next = nextToApprove(await api("GET", "/api/runs?review_status=pending&limit=400").catch(() => []), run);
        location.hash = next ? `#/runs/${next.id}` : "#/review";
      };
      const buttons = [el("button", { class: "primary", onclick: decide("approved") }, "Approve"), el("button", { class: "danger", onclick: decide("rejected") }, "Reject")];
      const actions=el('div',{class:'review-action-bar'},el('strong',{},'Your review'),error,el('span',{class:'spacer'}),buttons);
      app.append(el("div", { class: "card review-box" }, el("strong", {}, "Review note (optional)"), comment, actions));
      const resize=new ResizeObserver(()=>app.style.setProperty('--review-actions-height',`${actions.getBoundingClientRect().height}px`));
      resize.observe(actions);qaTableObservers.add(resize);
    }
  }


  const selectedTest=queryParams().get('test_id');
  if(selectedTest)requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const row=[...app.querySelectorAll('[data-test-id]')].find(r=>r.dataset.testId===selectedTest)?.closest('tr');
    if(row){row.classList.add('selected-qa-result');row.setAttribute('tabindex','-1');row.focus({preventScroll:true});row.scrollIntoView({block:'center'});}
  }));
  const therapistMode=can('therapist_approve')&&!can('review');
  if(!run.trashed_at&&activeRole()==='physicist'&&run.review_status==='approved') app.append(el('div',{class:'card row'},el('strong',{},'Physics Review: Approved'),el('span',{class:'spacer'}),el('button',{type:'button',onclick:async()=>{try{await api('POST',`/api/runs/${run.id}/physics-unapprove`,{});toast('Awaiting Physics Review');route();}catch(err){toast(err.message,true);}}},'Unapprove')));

  app.append(el('div',{class:'submit-bar review-close-bar'},el('span',{class:'review-close-message',role:'status'},therapistMode&&!run.trashed_at&&run.therapist_approval_required&&run.review_status==='pending'?(run.therapist_approved_by&&run.review_ready!==false?'Your review is saved. Awaiting Physics Review.':run.results.some(r=>therapistReviewCheck(r)&&r.status==='fail')?'Saved as Fail. Awaiting Therapy Review.':'Awaiting Therapy Review.'):null),el('span',{class:'spacer'}),el('a',{class:'button primary',href:back[0],onclick:backClick},`${therapistMode&&run.therapist_approved_by&&run.review_ready!==false?'Done — back':'Back'} to ${back[1]}`)));

}

// A physicist may approve a run that needs no therapist sign-off, or one a therapist has signed (an Admin acting as one).
const mayApprove = (r) => !r.therapist_approval_required || (r.therapist_approved_by && activeRole() === 'physicist');
// The next run waiting for this person's approval: the one after this run in Review QA's order (newest first), else the
// first from the top. Never this run, their own, or one not ready.
function nextToApprove(runs, run) {
  const ok = (r) => r.id !== run.id && r.review_status === 'pending' && r.review_ready !== false && r.performed_by !== state.user.id && mayApprove(r);
  const after = (r) => r.qa_date < run.qa_date || (r.qa_date === run.qa_date && r.id < run.id);
  return runs.find((r) => ok(r) && after(r)) || runs.find(ok);
}

function bandValue(point, key, sign) {
  if (point.expected === null || point[key] === null) return null;
  const tol = point.tol_mode === "percent" ? (Math.abs(point.expected) * point[key]) / 100 : point[key];
  return point.expected + sign * tol;
}

function miniRing(counts) {
  const ring = passRing(counts, "", "");
  ring.classList.add("mini");
  return ring;
}

function passRing(counts, title, sub) {
  const total = (counts.pass || 0) + (counts.warn || 0) + (counts.fail || 0);
  const pct = total ? Math.round((100 * (counts.pass || 0)) / total) : null;
  const r = 33, c = 2 * Math.PI * r;
  const kids = [svg("circle", { class: "ring-track", cx: 44, cy: 44, r })];
  let offset = 0;
  const shares = { pass: total ? (counts.pass || 0) / total : 0, fail: total ? ((counts.warn || 0) + (counts.fail || 0)) / total : 0 };
  for (const [key, cls] of [["pass", "ring-pass"], ["fail", "ring-fail"]]) {
    const share = shares[key];
    if (share > 0) kids.push(svg("circle", { class: `ring-seg ${cls}`, cx: 44, cy: 44, r, "stroke-dasharray": `${share * c} ${c}`, "stroke-dashoffset": -offset * c, transform: "rotate(-90 44 44)" }));
    offset += share;
  }
  kids.push(svg("text", { class: "ring-pct", x: 44, y: 44, "text-anchor": "middle", "dominant-baseline": "central" }, pct === null ? "—" : `${pct}%`));
  return el("div", { class: "ring", title: total ? `${counts.pass || 0} pass · ${counts.warn || 0} warning · ${counts.fail || 0} action of ${total} results` : "No results in this period" },
    svg("svg", { viewBox: "0 0 88 88", class: "ring-svg", role: "img", "aria-label": `${title}: ${pct === null ? "no results" : pct + "% passed"}` }, kids),
    title ? el("div", { class: "ring-title" }, title) : null, sub ? el("div", { class: "ring-sub" }, sub) : null);
}

// First QA date a period shows (local calendar, YYYY-MM-DD); "all" has none.
function rangeStart(range) {
  if (range === "all") return "";
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Number(range));
  return `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
}

function filterRange(points, range) {
  if (range === "all" || !points.length) return points;
  const from = rangeStart(range);
  return points.filter((p) => p.qa_date >= from);
}

// A machine's trends from one QA date on (all of them without from): the same { testId: [points] } as the unpaged
// /api/machines/:id/trends reply, with fresh point objects per test, fetched in parts so a long history fits each
// reply. order: { assignmentId: { testId: source_order } } for each list's newest Sphinx import, from the whole
// history (Machine Trends orders its charts by it). Starts again if the results change while the parts arrive.
async function machineHistory(machineId, { from = "" } = {}) {
  const query = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(from) ? { from } : {};   // a date the server accepts, else whole history
  for (let attempt = 1; attempt <= 3; attempt++) {
    const histories = {};
    let order = null, token = null, page = "start";
    while (page) {
      const part = await api("GET", `/api/machines/${machineId}/trends?${new URLSearchParams({ ...query, page })}`);
      if (token === null) ({ token, order } = part);
      else if (part.token !== token) break;
      for (const [testId, index] of Object.entries(part.tests)) {
        const points = histories[testId] || (histories[testId] = []);
        for (const p of part.series[index]) points.push({ ...p });
      }
      if (part.next && part.next === page) throw new Error("The trends reply did not move on to the next part. Try again.");
      page = part.next;
    }
    if (!page) return { histories, order: order || {} };
  }
  throw new Error("The results changed while they were loading (3 tries). Try again in a moment.");
}

function stats(points) {
  const values = points.map((p) => p.value);
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const fails = points.filter((p) => p.status === "fail"), warns = points.filter((p) => p.status === "warn");
  const last = points[n - 1];
  const dev = last.expected !== null && last.expected !== undefined ? last.value - last.expected : null;
  return { n, mean, sd, min: Math.min(...values), max: Math.max(...values), fails, warns, last, dev,
    inTol: Math.round((100 * (n - fails.length)) / n) };
}

/// Tests that differ only by a final X, Y or Z ("Spot 140 MeV – Position X" / "… Y") share one chart.
const AXIS_NAME = /^(.*\S)\s+([XYZ])(\s*\[[^\]]*\])?$/;
// {base, axis, unitTag} for a test named for one axis of an X/Y/Z set, else null.
function axisParts(name) {
  const m = AXIS_NAME.exec(name || "");
  if (!m) return null;
  return { base: m[1].replace(/\s*[-–—]$/, "").trim(), axis: m[2], unitTag: (m[3] || "").trim() };
}
// Rotations of one thing (couch pitch, roll, rotation) also share a chart.
const ROTATION_NAME = /^(.*\S)\s+(Pitch|Roll|Rotation)$/;
const AXIS_ORDER = { X: 0, Y: 1, Z: 2, Pitch: 0, Roll: 1, Rotation: 2 };

// History column: the latest QA dates in the header, each row's value under its date, trimmed to what fits one line.
const histDateLabel = (d) => new Date(d + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
function histDateSlot(d) {
  const dt = new Date(d + "T00:00");
  return el("span", { class: "hist date", title: histDateLabel(d) },
    el("div", {}, dt.toLocaleDateString(undefined, { day: "numeric", month: "short" })), el("div", { class: "yr" }, String(dt.getFullYear())));
}
function histChips(points, dates, unit, dp) {
  const byDate = new Map((points || []).map((h) => [h.qa_date, h]));
  return el("span", { class: "hist-row" }, dates.map((d) => byDate.get(d) || null).map((h) => h
    ? el("span", { class: `hist ${h.status}`, title: `${histDateLabel(h.qa_date)}: ${fmt(h.value, dp)} ${unit}${h.expected !== null && h.expected !== undefined ? ` (Δ ${signed(h.value - h.expected)} ${unit})` : ""}`.trim() }, fmt(h.value, dp))
    : el("span", { class: "hist empty" }, "—")));
}
function latestDates(pointLists, count = 3) {
  return [...new Set(pointLists.flatMap((pts) => (pts || []).map((h) => h.qa_date)))].sort().slice(-count).reverse();
}
// Only as many date slots as fit on one line of the History column (re-checked when the window is resized).
function fitHistoryRows(tableEl, nDates) {
  const fit = () => {
    const th = tableEl.querySelector("th.history-cell");
    if (!th || !th.clientWidth) return;
    const n = Math.max(1, Math.min(nDates, Math.floor((th.clientWidth - 10) / 66)));
    tableEl.querySelectorAll(".hist-row").forEach((row) => [...row.children].forEach((c, i) => { c.hidden = i >= n; }));
  };
  requestAnimationFrame(fit);
  window.addEventListener("resize", fit);
}

function axisGroups(items) {
  const groups = new Map();
  for (const item of items) {
    const r = ROTATION_NAME.exec(item.name);
    const m = AXIS_NAME.exec(item.name) || r;
    const prefix = m ? m[1].replace(/\s*[-–]$/, "") : "";
    const key = m ? `${item.category}|${prefix}|${r ? "rot" : "xyz"}` : `${item.category}|#${item.test_id}`;
    const base = !m ? item.name : r ? `${prefix} – Pitch, Roll and Rotation` : prefix;
    if (!groups.has(key)) groups.set(key, { base, category: item.category, members: [] });
    groups.get(key).members.push({ ...item, axis: m ? m[2] : "" });
  }
  // A lone "X" with no partner is just a single test.
  return [...groups.values()].map((g) => (g.members.length === 1 ? { ...g, base: g.members[0].name, members: [{ ...g.members[0], axis: "" }] } : g))
    .map((g) => ({ ...g, members: g.members.sort((a, b) => (AXIS_ORDER[a.axis] ?? 9) - (AXIS_ORDER[b.axis] ?? 9)) }));
}

// Deviation from expected, in the test's own units, with the tolerances in the same units.
function asDeviation(p) {
  if (p.expected === null || p.expected === undefined) return { ...p, dev: p.value, warnAbs: null, failAbs: null };
  const scale = p.tol_mode === "percent" ? Math.abs(p.expected) / 100 : 1;
  return { ...p, dev: p.value - p.expected, warnAbs: p.warn === null ? null : p.warn * scale, failAbs: p.fail === null ? null : p.fail * scale };
}

const latest = (points) => points[points.length - 1];

/// Nice tick step for a span, and how many decimals its labels need. `fixed2` (two-decimal labels on Machine Trends):
/// the step is a whole multiple of 0.01 (0.02 where it would be 0.025), so each label is exactly its gridline's value.
function niceTicks(lo, hi, count, fixed2 = false) {
  const raw = (hi - lo) / count, mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  if (fixed2) step = Math.max(mag < 0.1 && step === 2.5 * mag ? 2 * mag : step, 0.01);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / mag === 2.5 ? 1 : 0));
  const ticks = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) ticks.push(v);
  return { ticks, decimals };
}

function seriesStats(values) {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const half = n > 1 ? 1.96 * sd / Math.sqrt(n) : 0;             // 95 % confidence interval of the mean
  let outlier = 0;
  values.forEach((v, i) => { if (Math.abs(v - mean) > Math.abs(values[outlier] - mean)) outlier = i; });
  return { n, mean, sd, ciLow: mean - half, ciHigh: mean + half, min: Math.min(...values), max: Math.max(...values), outlier };
}

// One chart for one or more series. Single series: actual values, with the expected line and limit bands.
// Several series (X/Y/Z, pitch/roll/rotation): deviation from each one's expected value, on one scale.
// The y axis is scaled to the data (limit bands are clipped to the plot), carries the unit, and the x axis is dated.
// Each chart carries its own statistics: n, mean ± SD and range per series.
// The quantity a chart plots, for its Y axis: the test name without unit tags and list prefixes, in Title Case;
// for an X / Y / Z set the common part without the axis letter ("Offset").
function yAxisLabel(names) {
  const clean = (n) => String(n || "").replace(/\s*\[[^\]]*\]/g, "").replace(/^.*:\s*/, "").replace(/^.*\s[–-]\s/, "").trim();
  let parts = names.map(clean).filter(Boolean);
  if (parts.length > 1) parts = parts.map((t) => t.replace(/^(X|Y|Z|Pitch|Roll|Rotation)\s+/i, "").replace(/\s+(X|Y|Z|Pitch|Roll|Rotation)$/i, "")).filter(Boolean);
  const t = parts[0] || "Value";
  return t.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
}

const trendKey = (show, multi = false, prediction = true) => (show ? [
  el("span", { class: "key-item" }, el("span", { class: `key-swatch fit${multi ? " multi" : ""}` }), multi ? "Trend (Least-Squares Fit, Each Series)" : "Trend (Least-Squares Fit)"),
  el("span", { class: "key-item" }, el("span", { class: `key-swatch fit forecast${multi ? " multi" : ""}` }), `Projected (Next ${FORECAST_DAYS / 7} Weeks)`)].filter((_, i) => prediction || i === 0) : []);

// Compare each value with the other results so a gross error cannot inflate its own SD cutoff.
function trendPlotPoints(points, delta = false) {
  const value = p => delta ? asDeviation(p).dev : p.value;
  const finite = points.filter(p => Number.isFinite(value(p)));
  if (finite.length < 5) return finite;
  // Each value is worked out once (a Δ copies the point): the same sums, in the same order, as before, so the same
  // points are kept, without copying every point n times (Machine Trends draws spot position as Δ on load).
  const vals = finite.map(value), n = vals.length;
  return finite.filter((point, index) => {
    let sum = 0;
    for (let j = 0; j < n; j++) if (j !== index) sum += vals[j];
    const mean = sum / (n - 1);
    let squares = 0;
    for (let j = 0; j < n; j++) if (j !== index) squares += (vals[j] - mean) ** 2;
    const sd = Math.sqrt(squares / (n - 2));
    return Math.abs(vals[index] - mean) <= Math.max(5 * sd, 1e-12);
  });
}

// One quiet line when a value is left off the plot (Brook, 2026-11-30: "I don't need this explanation"); how it is
// chosen is on hover.
function trendExclusionNote(series, delta) {
  const count = series.reduce((n, item) => n + item.points.length - trendPlotPoints(item.points, delta).length, 0);
  return count ? el('p', { class: 'small muted trend-exclusion-note', title: 'More than 5 standard deviations from the other results of the same series (at least 5 results). Left off the lines, the axis and the fit; counted in the statistics.' },
    `${count} extreme ${count === 1 ? 'value' : 'values'} not plotted`) : null;
}

function trendPassCounts(points) {
  const counts = { pass: 0, warn: 0, fail: 0, other: 0, total: points.length };
  for (const point of points) counts[['pass','warn','fail'].includes(point.status) ? point.status : 'other']++;
  const raw = counts.total ? counts.pass / counts.total * 100 : 0;
  const percent = counts.total && counts.pass === counts.total ? 100 : Math.min(99, Number(raw.toPrecision(2)));
  return { ...counts, percent };
}

function trendPassRing(points, label = 'Selected period') {
  const c = trendPassCounts(points), scale = c.total ? 100 / c.total : 0;
  if (!c.pass && !c.warn && !c.fail) return null;   // nothing judged (no Warning or Action on any result): no ring
  const passEnd = c.pass * scale, warningEnd = passEnd + c.warn * scale, actionEnd = warningEnd + c.fail * scale;
  const description = `${label}: ${c.percent}% passed. ${c.pass} pass, ${c.warn} warning, ${c.fail} action${c.other ? `, ${c.other} unclassified` : ''}; ${c.total} measurements in selected period. Uses the baseline and verdict saved with each result; includes extreme values.`;
  return el('span', { class: 'trend-pass-rate', title: description, role: 'img', 'aria-label': description },
    el('span', { class: 'trend-pass-donut', style: `background: conic-gradient(var(--pass) 0% ${passEnd}%, var(--warn) ${passEnd}% ${warningEnd}%, var(--fail) ${warningEnd}% ${actionEnd}%, var(--border) ${actionEnd}% 100%)` },
      el('span', { class: 'trend-pass-value' }, el('span', {}, `${c.percent}`, el('span', { class: 'trend-pass-pct' }, '%')))),   // (a small %, on the number's line: "100%" fits its ring)
    el('span', { class: 'trend-pass-label' }, 'passed'));
}

function trendPassBreakdown(series) {
  const rings = series.map(item => [item.label, trendPassRing(item.points, item.label)]).filter(([, ring]) => ring);
  return rings.length ? el('div', { class: 'trend-pass-breakdown', 'aria-label': 'Pass rate by energy' }, rings.map(([label, ring]) => el('div', { class: 'trend-energy-rate' }, el('strong', {}, label), ring))) : null;
}

function trendStatistics(series, unit, delta = false, colorIndex = null) {
  return el('div', { class: 'trend-statistics' }, series.map((item, index) => {
    const values = item.points.map(p => delta ? asDeviation(p).dev : p.value);
    const st = seriesStats(values), outlier = item.points[st.outlier];
    const color = item.colorIndex !== undefined ? `axis-${item.colorIndex}` : colorIndex !== null ? `axis-${colorIndex}` : series.length > 1 ? `axis-${index}` : 'single';
    return el('div', { class: 'trend-statistics-line' }, el('span', { class: `key-swatch line ${color}`, 'aria-hidden': 'true' }),
      ` ${item.label}: Baseline: ${fmt(item.points.at(-1)?.expected) || "—"}: Trend Avg: ${fmt(st.mean)} ± ${sig(st.sd)}${unit ? ` ${unit}` : ''}, Max Outlier: ${fmt(values[st.outlier])} on ${shortDate(outlier.qa_date)}`);
  }));
}

// Machine Trends summary under a chart: one row per series, to two decimals. Every result in the period counts (also any
// left off the plot). Baseline = the latest result's saved baseline. "Farthest from mean" = seriesStats' outlier: the one
// result farthest from that series' own mean, with its date. On a Δ chart, Mean and Farthest are Δ from each result's
// saved baseline. The colour matches the series' line on the chart.
function trendSummary(series, delta = false) {
  const years = new Set(series.flatMap((s) => s.points.map((p) => String(p.qa_date).slice(0, 4))));
  const day = (iso) => new Date(iso + "T00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", ...(years.size > 1 ? { year: "numeric" } : {}) });
  return series.map((item, index) => {
    const color = item.colorIndex !== undefined ? `axis-${item.colorIndex}` : series.length > 1 ? `axis-${index}` : "single";
    const points = item.points.filter((p) => Number.isFinite(p.value) && Number.isFinite(delta ? asDeviation(p).dev : p.value));
    const values = points.map((p) => (delta ? asDeviation(p).dev : p.value));
    // Warning ± and Action ± as Perform QA shows them ("±0.5", "±2 %"; Brook, 2026-11-30), from the latest result.
    const last = item.points.at(-1) || {}, limit = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—" : `±${fmt(v)}${last.tol_mode === "percent" ? " %" : ""}`);
    const one = ONE_SIDED[last.criterion];   // a one-sided limit: "≥ 2.5" under Action ±, nothing under Warning ±
    const row = { label: item.label, color, n: values.length, baseline: fmt2(last.expected), warn: one ? "—" : limit(last.warn),
      action: one ? (Number.isFinite(Number(last.fail)) && last.fail !== null && last.fail !== "" ? `${one} ${fmt(last.fail)}` : "—") : limit(last.fail), mean: "—", sd: "—", farthest: "—", date: "—", qa_date: null };
    if (!values.length) return row;
    const st = seriesStats(values), far = points[st.outlier];
    return { ...row, mean: fmt2(st.mean, delta), sd: st.n > 1 ? fmt2(st.sd) : "—", farthest: fmt2(values[st.outlier], delta), date: day(far.qa_date), qa_date: far.qa_date };
  });
}

// Where a series name in that table may wrap besides its spaces: after an underscore (Field1_Exp_IsoDepth) and before a
// bracket (Factor(Proton)), so a narrow phone table fits without breaking a word; a short symbol such as k_Q stays whole.
function seriesNameWraps(name) {
  return String(name ?? "").replace(/(\w\w_)(?=\w)|(\w)(?=\()/g, "$1$2\u0001").split("\u0001").flatMap((part, i) => (i ? [el("wbr"), part] : [part]));
}

function trendSummaryTable(series, unit, delta = false, name = "") {
  const units = unit && unit !== "unitless" ? unit : "";
  const caption = `${delta ? "Δ " : ""}${name || "Trend"} summary${units ? ` (${units})` : ""}`;
  const heads = [["Baseline", "Saved baseline of the latest result"], ["Warning ±", "Warning limit saved with the latest result"], ["Action ±", "Action limit saved with the latest result"],
    [delta ? "Mean Δ" : "Mean", delta ? "Mean Δ from each result's saved baseline" : "Mean of all results in the period"],
    ["SD", "Standard deviation of all results in the period"], ["Farthest from mean", "The result farthest from the mean"], ["Date", "Date of that result"]];
  // A named region that takes keyboard focus, so a table wider than a phone can be scrolled without a pointer.
  return el("div", { class: "trend-summary-wrap", role: "region", tabindex: "0", "aria-label": caption }, el("table", { class: "trend-summary" },
    el("caption", { class: "visually-hidden" }, caption),
    el("thead", {}, el("tr", {}, el("th", { scope: "col", class: "trend-summary-unit", "aria-label": units ? `Series (${units})` : "Series" }, units),
      heads.map(([h, title], i) => el("th", { scope: "col", class: i < heads.length - 1 ? "num" : "", title }, h)))),
    el("tbody", {}, trendSummary(series, delta).map((r) => el("tr", {},
      el("th", { scope: "row" }, el("span", { class: `key-swatch line ${r.color}`, "aria-hidden": "true" }), seriesNameWraps(r.label)),
      el("td", { class: "num" }, r.baseline), el("td", { class: "num trend-limit" }, r.warn), el("td", { class: "num trend-limit" }, r.action),
      el("td", { class: "num" }, r.mean), el("td", { class: "num" }, r.sd),
      el("td", { class: "num" }, r.farthest), el("td", { title: r.qa_date ? shortDate(r.qa_date) : null }, r.date))))));
}

// Limit bands on a Δ chart of several series only when, on each date, every result of that date carries the same Warning ±
// and Action ± (in the chart's unit, from the limits saved with each result). Limits changed for the whole list part-way
// through the period keep the bands (they step on that date); a series with other limits, or none, removes them, and the
// chart says so. Where a band is drawn, at each result's date it is that result's own limits.
function trendSharedLimits(series) {
  const key = (v) => (v === null || v === undefined ? "" : String(Number(Number(v).toPrecision(12))));
  const byDate = new Map();
  for (const s of series) for (const p of s.points) {
    const d = asDeviation(p), limits = `${key(d.warnAbs)}|${key(d.failAbs)}`;
    if (!byDate.has(p.qa_date)) byDate.set(p.qa_date, limits);
    else if (byDate.get(p.qa_date) !== limits) return false;
  }
  return true;
}

// Machine Trends passes `trends`: two decimals and a summary table under each chart (the small charts on Perform QA and a
// saved run keep their statistics line). `deltaOnly` (spot position) shows only Δ from each result's saved baseline.
function seriesChart(series, unit, { small = false, delta = null, yLabel = null, axisPanels = false, trends = false, deltaOnly = false } = {}) {
  yLabel = yLabel || yAxisLabel(series.map((x) => x.label));
  // Open every trend in Absolute mode; prediction is opt-in.
  let mode = deltaOnly ? "delta" : "absolute";
  const hasRef = series.some((x) => x.points.some((pt) => pt.expected !== null && pt.expected !== undefined));
  let prediction = false;
  const box = el("div", { class: `chart-box${small ? " small" : ""}${series.length > 1 ? " multi" : ""}${trends ? " trend-box" : ""}` });
  const show = (...kids) => box.replaceChildren(...kids.filter(Boolean));     // replaceChildren would print a null as "null"
  const keyItem = (cls, text) => el("span", { class: "key-item" }, el("span", { class: `key-swatch ${cls}` }), text);
  // The bands' names carry their numbers when every series ends on the same limits (Brook, 2026-11-30, of the key over a
  // chart's summary table: "This should have numbers?"): "Within Warning ±2.5 %", "Warning to Action ±2.5 to ±3 %".
  const bandWords = (items) => {
    const last = items.map((x) => x.points.at(-1)).filter(Boolean);
    const one = (field) => { const v = [...new Set(last.map((pt) => pt[field] ?? null))]; return v.length === 1 ? v[0] : null; };
    const u = one("tol_mode") === "percent" ? " %" : unit ? ` ${unit}` : "", w = one("warn"), f = one("fail");
    return { warn: w === null ? "Within Warning" : `Within Warning ±${fmt(w)}${u}`,
      fail: f === null ? "Warning to Action" : w === null ? `Warning to Action ±${fmt(f)}${u}` : `Warning to Action ±${fmt(w)} to ±${fmt(f)}${u}` };
  };
  const bandNote = () => el("p", { class: "muted small trend-band-note" }, "No limit bands: these series' limits differ on some dates.");
  const draw = () => {
    const buttons = hasRef && !deltaOnly ? el("div", { class: "chart-mode" }, ["absolute", "delta"].map((m) =>
      el("button", { type: "button", class: `link small${mode === m ? " on" : ""}`, "aria-pressed": String(mode === m),
        onclick: (e) => { e.stopPropagation(); mode = m; draw(); } }, m === "absolute" ? `Absolute${unit ? ` ${unit}` : ""}` : "Δ from Reference"))) : null;
    const predictionControl = el('label', { class: 'check prediction-toggle' }, el('input', { type: 'checkbox', checked: prediction, 'aria-label': 'Show 4-week prediction', onchange: e => { prediction = e.target.checked; draw(); } }), '4-week prediction');
    const controls = el('div', { class: 'chart-controls' }, buttons, predictionControl);
    const delta = mode === "delta";
    const multi = series.length > 1;
    const pts = series.flatMap((x) => x.points);
    const hasLimit = (items, field) => items.some((x) => x.points.some((pt) => pt[field] !== null && pt[field] !== undefined));
    if (axisPanels) {
      const energies = new Map();
      for (const item of series) {
        const energy = item.label.replace(/\s*·\s*[XYZ]$/, '');
        if (!energies.has(energy)) energies.set(energy, energies.size);
      }
      const banded = [];
      const panels = ['X', 'Y'].map(axis => {
        const members = series.filter(item => item.label.endsWith(`· ${axis}`)).map(item => {
          const label = item.label.replace(/\s*·\s*[XYZ]$/, '');
          return { ...item, label, colorIndex: energies.get(label) };
        }).sort((a, b) => a.colorIndex - b.colorIndex);              // the same energy order (and colours) in X and in Y
        if (!members.length) return null;
        const bands = !delta || trendSharedLimits(members), breakdown = trendPassBreakdown(members);
        if (delta && bands) banded.push(...members);
        return el('section', { class: 'subplot skewness-axis-panel' }, el('div', { class: 'subplot-title' }, `${yLabel} ${axis}`, trendPassRing(members.flatMap(item => item.points), `${yLabel} ${axis}`)),
          drawSeries(members, unit, { compact: true, delta, yLabel: `${yLabel} ${axis}`, prediction, bands, fixed2: trends }),
          bands ? null : bandNote(),
          trendExclusionNote(members, delta),
          trends ? trendSummaryTable(members, unit, delta, `${yLabel} ${axis}`) : trendStatistics(members, unit, delta),
          breakdown && el('details', { class: 'small' }, el('summary', {}, 'Pass rate by energy'), breakdown));
      }).filter(Boolean);
      show(controls, el('div', { class: 'energy-plot-grid plots-2 skewness-axis-grid' }, ...panels),
        el('div', { class: 'chart-key' }, delta && hasRef ? keyItem('ref', 'Reference (0)') : null,
          hasLimit(banded, 'warn') ? keyItem('band-warn', bandWords(banded).warn) : null, hasLimit(banded, 'fail') ? keyItem('band-fail', bandWords(banded).fail) : null,
          ...trendKey(true, true, prediction)));
      return;
    }
    // Absolute view of several series (X and Y sit around different references): one subplot per series, stacked,
    // each on its own scale with its own reference line and bands. Machine Trends: one summary table under them all.
    if (multi && !delta) {
      show(controls, el('div', { class: `energy-plot-grid plots-${series.length}` }, ...series.map((x, k) => el('div', { class: 'subplot' },
        el('div', { class: 'subplot-title' }, el('span', {}, x.label), trendPassRing(x.points, x.label)),
        drawSeries([x], unit, { compact: true, delta: false, yLabel, prediction, colorIndex: k, fixed2: trends }),
        trendExclusionNote([x], false),
        trends ? null : trendStatistics([x], unit, false, k)
      ))), el('div', { class: 'chart-key energy-shared-key' },
        keyItem('ref', 'Reference'), keyItem('band-warn', bandWords(series).warn), keyItem('band-fail', bandWords(series).fail), ...trendKey(true, false, prediction)),
        trends ? trendSummaryTable(series, unit, false, yLabel) : null);
      return;
    }
    // A Δ chart of several series draws limit bands only when they carry the same limits on each date.
    const bands = !(multi && delta) || trendSharedLimits(series);
    const drawRef = hasRef && !(multi && !delta);
    const lastOne = !multi && !delta ? series[0].points.at(-1) : null;
    const key = el("div", { class: "chart-key" },
      drawRef ? keyItem('ref', delta ? "Reference (0)" : "Reference") : null,
      lastOne && ONE_SIDED[lastOne.criterion] && lastOne.fail != null ? keyItem('band-fail', `Action: ${lastOne.criterion === "at-least" ? "under" : "over"} ${fmt(lastOne.fail)}${unit ? ` ${unit}` : ""}`) : null,
      drawRef && bands && pts.some((pt) => pt.warn !== null && pt.warn !== undefined) ? keyItem('band-warn', bandWords(series).warn) : null,
      drawRef && bands && pts.some((pt) => pt.fail !== null && pt.fail !== undefined) ? keyItem('band-fail', bandWords(series).fail) : null,
      ...trendKey(series.some((x) => x.points.length >= 3), series.length > 1, prediction));
    show(controls, ...(multi ? [trendPassBreakdown(series)] : []), drawSeries(series, unit, { small, delta, yLabel, prediction, bands, fixed2: trends }),
      bands ? null : bandNote(), trendExclusionNote(series, delta),
      ...(trends ? [key, trendSummaryTable(series, unit, delta, yLabel)] : [trendStatistics(series, unit, delta), key]));
  };
  draw();
  return box;
}

const FORECAST_DAYS = 28;                                   // the straight-line trend is projected this far past the last result

let activePointTooltip=null;
// A run opened from Machine Trends (a chart dot, a value, an insight) says so (from=trends): its way back is Machine Trends.
function trendRunHref(point) {
  return `#/runs/${point.run_id}?${point.source_test_id?`test_id=${point.source_test_id}&`:''}from=trends`;
}
function pointTooltip(dot,point,label,unit,event,fixed2=false) {
  let tip=document.getElementById('qa-point-tooltip');
  if(!tip){tip=el('div',{id:'qa-point-tooltip',class:'point-tooltip',role:'tooltip',hidden:true});document.body.append(tip);window.addEventListener('hashchange',hidePointTooltip);document.addEventListener('scroll',hidePointTooltip,true);document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('.dot'))hidePointTooltip();});}
  const num=fixed2?fmt2:fmt,ref=point.expected,change=ref==null?null:point.value-ref;
  const deltaText=change==null?'Δ: — (no reference)':`Δ: ${fixed2?fmt2(change,true):sigSigned(change)}${unit?' '+unit:''}`;
  tip.replaceChildren(el('strong',{},`${point.source_test_number?'Test '+point.source_test_number+' · ':''}${label}`),el('span',{},`Date: ${shortDate(point.qa_date)}`),el('span',{},`Measured: ${num(point.value)}${unit?' '+unit:''}`),el('span',{},deltaText),el('span',{},`Baseline: ${ref==null?'—':num(ref)+(unit?' '+unit:'')}`),point.current_expected!=null&&point.current_expected!==ref?el('span',{},`Current template baseline: ${num(point.current_expected)}${unit?' '+unit:''}`):null);
  tip.hidden=false;activePointTooltip=dot;dot.setAttribute('aria-describedby',tip.id);
  const rect=dot.getBoundingClientRect(),cx=event?.clientX||rect.left+rect.width/2,cy=event?.clientY||rect.top;
  tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,cx+14))+'px';
  tip.style.top=Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,cy+14))+'px';
}
function hidePointTooltip(){const tip=document.getElementById('qa-point-tooltip');if(tip)tip.hidden=true;if(activePointTooltip)activePointTooltip.removeAttribute('aria-describedby');activePointTooltip=null;}

// `bands: false` keeps the reference line but draws no limit bands; `fixed2` (Machine Trends) prints numbers to two decimals.
function drawSeries(series, unit, { small = false, compact = false, delta = false, prediction = true, colorIndex = null, yLabel = "Value", bands = true, fixed2 = false } = {}) {
  const num = fixed2 ? fmt2 : fmt, numSigned = fixed2 ? (v) => fmt2(v, true) : sigSigned;
  const multi = series.length > 1;
  const W = compact ? 480 : 900, H = compact ? 185 : small ? 200 : 360;
  const L = small ? 78 : 70, R = 40, T = small ? 10 : 20, B = small ? 40 : 52;
  const lineH = small ? 17 : 16;
  const keyH = 0;                                            // the key is HTML under the chart (see seriesChart)
  const statH = compact ? 0 : keyH + lineH * series.length * (small ? 2 : 1) + 6;   // small charts: statistics on one line, the trend on the next
  const plotBottom = H - B;
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.qa_date)))].sort();
  const timeOf = (d) => new Date(d + "T00:00").getTime();
  const t0 = timeOf(dates[0]), t1 = timeOf(dates[dates.length - 1]);
  const tEnd = prediction ? t1 + FORECAST_DAYS * 86400000 : Math.max(t1, t0 + 86400000);                 // room on the right for the projection
  const xt = (t) => L + ((t - t0) * (W - L - R)) / (tEnd - t0);
  const x = (d) => xt(timeOf(d));
  const val = (p) => (delta ? asDeviation(p).dev : p.value);
  series = series.map(item => ({ ...item, points: trendPlotPoints(item.points, delta) }));
  // Straight-line fit (least squares on days since the first result) per series, projected FORECAST_DAYS ahead.
  const fits = series.map((s) => {
    const n = s.points.length;
    if (n < 3) return null;
    const xs = s.points.map((p) => (timeOf(p.qa_date) - t0) / 86400000), ys = s.points.map(val);
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((a, v) => a + (v - mx) ** 2, 0);
    if (!sxx) return null;
    const slope = xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx;
    const at = (t) => my + slope * ((t - t0) / 86400000 - mx);
    return { slope, at, end: at(tEnd) };
  });
  // Reference line and bands: around 0 on a Δ chart, around the reference on an absolute chart (one series only). A Δ chart
  // of several series takes every series' dates (with bands, their limits agree on each date: trendSharedLimits).
  const byDay = (a, b) => (a.qa_date < b.qa_date ? -1 : a.qa_date > b.qa_date ? 1 : 0);
  const refPoints = !multi ? series[0].points : delta ? [...new Map(series.flatMap((s) => s.points).sort(byDay).map((p) => [p.qa_date, p])).values()] : [];
  const ref = refPoints.map((p) => {
    if (delta) { const d = asDeviation(p); return { d: p.qa_date, w: d.warnAbs, f: d.failAbs, c: 0 }; }
    return { d: p.qa_date, w: p.warn === null ? null : bandValue(p, "warn", 1) - p.expected, f: p.fail === null ? null : bandValue(p, "fail", 1) - p.expected, c: p.expected };
  }).filter((b) => b.c !== null && b.c !== undefined).map((b) => (bands ? b : { ...b, w: null, f: null }));

  // The axis spans twice the Action limit on each side of the reference (twice Warning where there is no Action):
  // Brook, 2026-11-30: "if the action level is +/- 1 mm, the y axis default should be +/- 2 mm". So the bands sit at the
  // same height on every chart; only a result beyond that stretches it, with a little room beyond the result. A chart
  // without limits takes in its results, with a tenth of their span beyond.
  const values = series.flatMap((s) => s.points.map(val));
  for (const f of fits) if (f && prediction) values.push(f.end);
  // A one-sided limit (Brook, 2026-11-30: "Add ≥ / ≤ limits"): its threshold is in view, a line, the side beyond it shaded.
  const lastPoint = !multi && !delta ? series[0].points.at(-1) : null;
  const threshold = lastPoint && ONE_SIDED[lastPoint.criterion] && lastPoint.fail !== null && lastPoint.fail !== "" && Number.isFinite(Number(lastPoint.fail)) ? Number(lastPoint.fail) : null;
  if (threshold !== null) values.push(threshold);
  const edges = [];
  for (const b of ref) { const k = b.f ?? b.w; if (k !== null && k !== undefined && Number.isFinite(k)) edges.push(b.c - 2 * Math.abs(k), b.c + 2 * Math.abs(k)); }
  let lo, hi;
  if (edges.length && Math.max(...edges) > Math.min(...edges)) {
    lo = Math.min(...edges); hi = Math.max(...edges);
    const dlo = values.length ? Math.min(...values) : lo, dhi = values.length ? Math.max(...values) : hi, room = (Math.max(hi, dhi) - Math.min(lo, dlo)) * 0.05;
    if (dlo < lo) lo = dlo - room;
    if (dhi > hi) hi = dhi + room;
  } else {
    lo = Math.min(...values); hi = Math.max(...values);
    const pad = lo === hi ? Math.abs(lo) * 0.05 || 1 : (hi - lo) * 0.1;
    lo -= pad; hi += pad;
  }
  // Two-decimal tick labels need a span of at least 0.04 so no two ticks print the same.
  if (fixed2 && hi - lo < 0.04) { const mid = (hi + lo) / 2; lo = mid - 0.02; hi = mid + 0.02; }
  const y = (v) => T + ((hi - v) * (plotBottom - T)) / (hi - lo);
  const clipId = `clip-${Math.random().toString(36).slice(2)}`;
  const kids = [svg("defs", {}, svg("clipPath", { id: clipId }, svg("rect", { x: L-6, y: T-6, width: W-L-R+12, height: plotBottom-T+12 })))];
  const refX = ref.flatMap((b, i) => (i === ref.length - 1 ? [b, { ...b, d: null }] : [b]));   // the last limits carry on to the right edge
  const bx = (b) => (b.d === null ? xt(tEnd) : x(b.d));
  const band = (key) => {
    const up = [], dn = [];
    for (const b of refX) if (b[key] !== null && b[key] !== undefined) { up.push(`${bx(b)},${y(b.c + b[key])}`); dn.unshift(`${bx(b)},${y(b.c - b[key])}`); }
    return up.length ? up.concat(dn).join(" ") : null;
  };
  // A strip from the warning limit out to the action limit, on one side of the reference.
  const strip = (sign) => {
    const outer = [], inner = [];
    for (const b of refX) if (b.f !== null && b.f !== undefined && b.w !== null && b.w !== undefined) { outer.push(`${bx(b)},${y(b.c + sign * b.f)}`); inner.unshift(`${bx(b)},${y(b.c + sign * b.w)}`); }
    return outer.length ? outer.concat(inner).join(" ") : null;
  };
  const plot = [];
  if (threshold !== null) {
    const yt = y(threshold), below = lastPoint.criterion === "at-least";
    plot.push(svg("rect", { class: "band-fail", x: L, y: below ? yt : T, width: W - L - R, height: Math.max(0, below ? plotBottom - yt : yt - T) }));
    plot.push(svg("polyline", { class: "threshold", points: `${L},${yt} ${W - R},${yt}` }));
  }
  const fail = band("f"), warn = band("w");
  if (fail && warn) { for (const sign of [1, -1]) { const pts = strip(sign); if (pts) plot.push(svg("polygon", { class: "band-fail", points: pts })); } }
  else if (fail) plot.push(svg("polygon", { class: "band-fail", points: fail }));
  if (warn) plot.push(svg("polygon", { class: "band-warn", points: warn }));
  if (ref.length) plot.push(svg("polyline", { class: "expected", points: refX.map((b) => `${bx(b)},${y(b.c)}`).join(" ") }));

  // Y axis: gridlines, labels, and the unit as the axis title.
  const { ticks, decimals } = niceTicks(lo, hi, small ? 3 : 5, fixed2);
  const seenTickLabels = new Set();
  for (const v of ticks) {
    const tickLabel = fixed2 ? fmt2(v, delta) : (delta && v > 0 ? "+" : "") + fmt(v,decimals);
    if (seenTickLabels.has(tickLabel)) continue;
    seenTickLabels.add(tickLabel);
    kids.push(svg("line", { class: "axis", x1: L, x2: W - R, y1: y(v), y2: y(v) }),
      svg("text", { x: L - 5, y: y(v) + 4, "text-anchor": "end" }, tickLabel));
  }
  const shortLabel = small && yLabel.length > 30 ? `${yLabel.slice(0, 29)}…` : yLabel;
  const yTitle = `${delta ? "Δ " : ""}${shortLabel}${unit ? ` (${unit})` : ""}`;   // "Y Offset (mm)" / "Δ Y Offset (mm)": the unit never changes between the two views
  kids.push(svg("text", { class: "axis-title", x: 14, y: (T + plotBottom) / 2, "text-anchor": "middle", transform: `rotate(-90 14 ${(T + plotBottom) / 2})` }, yTitle));

  // X axis: dates, and the axis title.
  kids.push(svg("line", { class: "axis-base", x1: L, x2: W - R, y1: plotBottom, y2: plotBottom }));
  // Label the whole displayed date range, even when all measurements are within one month.
  const tickCount = compact ? 4 : small ? 5 : 7;
  let lastTick = null;
  for (let i = 0; i < tickCount; i++) {
    const time = t0 + (tEnd - t0) * i / (tickCount - 1);
    const label = new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...((tEnd-t0)>365*86400000 ? { year: '2-digit' } : {}) });
    if (label === lastTick) continue;   // a span of a day or two prints each date once, not "Nov 26" three times
    lastTick = label;
    const tx = xt(time);
    kids.push(svg('line', { class: 'month-line', x1: tx, x2: tx, y1: T, y2: plotBottom }),
      svg('text', { class: 'date-tick', x: tx, y: plotBottom + 19, 'text-anchor': i === 0 ? 'start' : i === tickCount-1 ? 'end' : 'middle' }, label));
  }
  kids.push(svg("text", { class: "axis-title", x: (L + W - R) / 2, y: H - 4, "text-anchor": "middle" }, "Date QA performed"));

  if (prediction) plot.push(svg("line", { class: "forecast-line", x1: xt(t1), x2: xt(t1), y1: T, y2: plotBottom }));
  series.forEach((s, k) => {
    const cls = s.colorIndex !== undefined ? `axis-${s.colorIndex}` : colorIndex !== null ? `axis-${colorIndex}` : multi ? `axis-${k}` : "";
    // Smaller dots when many series share one plot (spot position: six energies), so the lines stay readable.
    const r = (small ? (dates.length > 120 ? 2.2 : 3) : (dates.length > 150 ? 2.6 : 3.6)) * (series.length > 3 ? 0.7 : 1);
    // A line from each result to the next, then the dots on top.
    if (s.points.length > 1) plot.push(svg("polyline", { class: `series ${cls || "single"}`, points: s.points.map((p) => `${x(p.qa_date)},${y(val(p))}`).join(" ") }));
    for (const p of s.points) {
      const change=p.expected==null?null:p.value-p.expected;
      const description=`${p.source_test_number?"Test "+p.source_test_number+" · ":""}${s.label} · Date: ${shortDate(p.qa_date)} · Measured: ${num(p.value)}${unit?' '+unit:''} · Δ: ${change==null?'— (no reference)':numSigned(change)+(unit?' '+unit:'')}`;
      const dot=svg('circle',{class:`dot ${cls||'single'} st-${p.status}`,cx:x(p.qa_date),cy:y(val(p)),r,tabindex:0,'aria-label':description},svg('title',{},description));
      dot.addEventListener('pointerenter',e=>pointTooltip(dot,p,s.label,unit,e,fixed2));
      dot.addEventListener('pointermove',e=>pointTooltip(dot,p,s.label,unit,e,fixed2));
      dot.addEventListener('pointerleave',hidePointTooltip);
      dot.addEventListener('focus',()=>pointTooltip(dot,p,s.label,unit,undefined,fixed2));
      dot.addEventListener('blur',hidePointTooltip);
      dot.addEventListener('keydown',e=>{if(e.key==='Escape')hidePointTooltip();if((e.key==='Enter'||e.key===' ')&&p.run_id){e.preventDefault();location.hash=trendRunHref(p);}});
      dot.addEventListener('click',e=>{e.stopPropagation();if(p.run_id){hidePointTooltip();location.hash=trendRunHref(p);}else pointTooltip(dot,p,s.label,unit,e,fixed2);});
      plot.push(dot);
    }
  });
  series.forEach((s, k) => {
    const f = fits[k];
    if (!f) return;
    const cls = s.colorIndex !== undefined ? `axis-${s.colorIndex}` : colorIndex !== null ? `axis-${colorIndex}` : multi ? `axis-${k}` : "single";
    plot.push(svg("line", { class: `fit ${cls}`, x1: xt(t0), y1: y(f.at(t0)), x2: xt(t1), y2: y(f.at(t1)) }));
    if (prediction) plot.push(svg("line", { class: `fit forecast ${cls}`, x1: xt(t1), y1: y(f.at(t1)), x2: xt(tEnd), y2: y(f.end) },
      svg("title", {}, `Projected ${fixed2 ? fmt2(f.end, delta) : sig(f.end)}${unit ? ` ${unit}` : ""} in ${FORECAST_DAYS / 7} weeks (least-squares fit)`)));

  });
  const plotGroup = svg("g", { "clip-path": `url(#${clipId})` }, plot);
  kids.push(plotGroup);


  return svg("svg", { class: small ? "spark" : "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": series.map((s) => s.label).join(", ") }, kids);
}

function axisLegend(group) {
  return group.members.length > 1
    ? el("span", { class: "axis-legend" }, group.members.map((m, k) => el("span", { class: `axis-key axis-${k}` }, m.axis)))
    : null;
}

const signed = (v, d = 2) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`;
// Compact precision is used only for statistical summaries; measurements and baselines use fmt.
const sig = (v, n = 2) => (v === null || v === undefined || Number.isNaN(v) ? "—" : v === 0 ? "0" : String(Number(Number(v).toPrecision(n))));
const sigSigned = (v, n = 2) => `${v >= 0 ? "+" : "−"}${sig(Math.abs(v), n)}`;

// Historical charts retain the same baseline and verdict shown in their source run.
// Explicit current-limit comparisons remain available in the labeled CSV columns.
function trendSourceNumberer(templates) {
  const maps=new Map(templates.map(t=>[String(t.assignment.id),blockNumbers(t.items)]));
  return point=>({...point,source_test_number:maps.get(String(point.assignment_id))?.get(point.source_test_id)||point.source_test_number});
}
function judgedByList(item, points, current = false) {
  const L=withCriterion({...item,limits:item.limits||{}}).limits;
  return points.map(p=>({...p,...(L.criterion?{criterion:L.criterion}:{}),current_expected:L.expected,
    recorded_expected:p.recorded_expected??p.expected,recorded_status:p.recorded_status??p.status,
    ...(current&&L.expected!=null?{expected:L.expected,warn:L.warn??null,fail:L.fail??null,tol_mode:L.tol_mode||'absolute',status:evaluate('numeric',p.value,L)}:{})}));
}

function trendDisplayName(name) {
  return String(name || '').replace(/\bSpot\s+\d+(?:\s*(?=\[)|\s+(?=\d+(?:\.\d+)?\s*MeV))/gi, '').trim();
}

function trendGroups(items) {
  const families = new Map(), plain = [];
  for (const item of items) {
    const coincidence = /isocent(?:er|re).*coincidence|coincidence.*isocent(?:er|re)/i.test(item.name);
    const coincidenceAxis = /\b([XYZ])\s+(?:offset|position|residual)\b|\b(?:offset|position|residual)\s*[-:–]?\s*([XYZ])\b|(?:[-:–]\s*|\s)([XYZ])(?:\s*\[[^\]]*\])?$/i.exec(item.name);
    if (coincidence && coincidenceAxis) {
      const axis = (coincidenceAxis[1] || coincidenceAxis[2] || coincidenceAxis[3]).toUpperCase();
      const key = `isocenter-coincidence|${item.category || ''}|${item.unit || ''}`;
      if (!families.has(key)) families.set(key, { base: 'Isocenter Coincidence', category: item.category, members: [] });
      families.get(key).members.push({ ...item, axis });
      continue;
    }
    const energy = /(\d+(?:\.\d+)?)\s*MeV/i.exec(item.name);
    if (!energy) { plain.push(item); continue; }
    let metric = item.name.replace(/\[\s*\d+(?:\.\d+)?\s*MeV\s*\]|\d+(?:\.\d+)?\s*MeV/ig, '').replace(/^.*?:\s*/, '').replace(/^\s*(?:Energy|Spot)\s*[-–—:]?\s*/i, '').replace(/^\s*[-–—:]\s*/, '').trim();
    // X and Y of one measurement share a family ("100 MeV · X", "100 MeV · Y"); spot position X/Y is shown as two panels.
    const axis = axisParts(metric);
    if (axis) metric = axis.base;
    const labels = { 'dfo': 'Distal Fall Off', 'distal falloff': 'Distal Fall Off', 'distal fall off': 'Distal Fall Off', 'distal depth': 'Distal Depths', 'position': 'Spot Position' };
    metric = labels[metric.toLowerCase()] || metric;
    const key = `${item.category || ''}|${metric.toLowerCase()}|${item.unit || ''}`;
    if (!families.has(key)) families.set(key, { base: metric, category: item.category, members: [] });
    families.get(key).members.push({ ...item, axis: `${Number(energy[1])} MeV${axis ? ` · ${axis.axis}` : ''}` });
  }
  // Two spots at one energy (say Spot 1 and Spot 4 at 225 MeV) keep their spot number ("Spot 4 · 225 MeV · X"), so their
  // lines, colours and summary rows stay apart. `saved_name` is the test's name as saved (before trendDisplayName).
  for (const family of families.values()) {
    const energyOf = (m) => m.axis.replace(/\s*·\s*[XYZ]$/, '');
    const count = new Map();
    for (const m of family.members) count.set(m.axis, (count.get(m.axis) || 0) + 1);
    const shared = new Set(family.members.filter((m) => count.get(m.axis) > 1).map(energyOf));
    for (const m of family.members) {
      const spot = /\bSpot\s*(\d+)/i.exec(m.saved_name || '');
      if (spot && shared.has(energyOf(m))) m.axis = `Spot ${spot[1]} · ${m.axis}`;
    }
  }
  const order = new Map(items.map((item, index) => [item.test_id, index]));
  return [...axisGroups(plain), ...families.values()].sort((a,b) => Math.min(...a.members.map(m => order.get(m.test_id))) - Math.min(...b.members.map(m => order.get(m.test_id))));
}

// Key checks lead each QA list on Machine Trends, open: distal depth, then spot position (X/Y). They are recognised from
// the test names by the Sphinx matching rules (MEASURE_RULES), so "Energy [100 MeV] – Distal Depth" and
// "Energy [100.00 MeV]: Distal Depth [mm]" both count, and Distal Fall Off does not.
function trendKeyCheck(group) {
  const kind = { distal: 'depth', pos_x: 'position', pos_y: 'position' };
  const kinds = new Set(group.members.map((m) => kind[measureParts(m.name)?.metric] || null));
  return kinds.size === 1 ? [...kinds][0] : null;
}
// Members named for one axis of a pair ("100 MeV · X", "100 MeV · Y") are drawn as an X panel and a Y panel.
function trendAxisSplit(group) {
  return group.members.length > 1 && group.members.every((m) => /· [XY]$/.test(m.axis || ''));
}

// The chart for one group, on the overview and on its own page. Spot position: X and Y panels side by side, every energy
// on one scale as Δ from each result's saved baseline. Skewness X/Y: the same two panels, Absolute or Δ.
function trendGroupChart(group) {
  const split = trendAxisSplit(group), spot = split && trendKeyCheck(group) === 'position';
  return seriesChart(group.members.map((m) => ({ label: m.axis || m.name, points: m.points })), group.members[0].unit, {
    yLabel: yAxisLabel(group.members.map((m) => m.name)), trends: true, deltaOnly: spot, axisPanels: spot || (split && /skewness/i.test(group.base)) });
}

async function renderTrendOverview(machines, machineId, range, listId = "", sourceTemplates = [], historyRequest = null, lists = []) {
  // renderTrends has already read this machine's lists (active, as this role sees them) and their templates
  // (sourceTemplates[i] is lists[i]'s), so neither is asked for again: the chosen list's template is picked out.
  const templates = sourceTemplates.filter((t, i) => !lists[i].archived && (!listId || String(lists[i].id) === String(listId)));
  // The period's history, in parts (machineHistory); renderTrends may already have asked for it to pick the busiest list.
  const { histories, order: sphinxOrder } = await (historyRequest || machineHistory(machineId, { from: rangeStart(range) }));
  const numberPoint=trendSourceNumberer(sourceTemplates.length?sourceTemplates:templates);
  const sections = [], insights = [];
  for (const template of templates) {
    const items = template.items.filter(i => i.type === 'numeric').map(i => ({ ...i, saved_name: i.name, name: trendDisplayName(i.name), points: judgedByList(i, filterRange(histories[i.test_id] || [], range)).map(numberPoint) })).filter(i => i.points.length);
    // Result insertion order preserves the CSV analysis order, including for existing templates: the newest Sphinx
    // import's order (from the whole history, so it holds even when that import is older than the period shown).
    const order = new Map(Object.entries(sphinxOrder[String(template.assignment.id)] || {}));
    if (order.size) items.sort((a,b) => (order.get(String(a.test_id)) ?? Infinity) - (order.get(String(b.test_id)) ?? Infinity));
    const groups = trendGroups(items);
    const categories = new Map(), keyChecks = [];
    for (const group of groups) {
      const category = categoryLabel(group.category) || 'Other measurements';
      const keyCheck = trendKeyCheck(group);
      const href = `#/trends?machine_id=${machineId}&list=${template.assignment.id}&test_id=${group.members.map(m => m.test_id).join(',')}&range=${range}`;
      insights.push(...group.members.map(m => ({ ...m, href })));
      const body = el('div', { class: 'trend-chart-body' });
      const chart = el('details', { class: 'trend-chart-row' }, el('summary', {}, el('strong', {}, group.base), trendPassRing(group.members.flatMap(m => m.points), group.base)), body);
      chart.dataset.search = `${group.base} ${category} ${template.queue.name}${keyCheck ? ' key checks' : ''}`.toLowerCase();
      let drawn = false;
      const draw = () => {
        if (drawn) return;
        drawn = true;
        body.append(trendGroupChart(group), el('a', { href, class: 'button small' }, 'View values and details'));
      };
      const key = `${machineId}|${template.assignment.id}|${group.base}`;
      chart.addEventListener('toggle', () => { if (chart.open) { openTrendGroups.add(key); draw(); } else openTrendGroups.delete(key); });
      // Distal depth and spot position open (drawn) on load, under Key checks; every other group stays in its category,
      // closed unless it was opened here before.
      if (keyCheck) { chart.open = true; draw(); keyChecks.push({ keyCheck, chart }); continue; }
      if (openTrendGroups.has(key)) { chart.open = true; draw(); }
      if (!categories.has(category)) categories.set(category, []);
      categories.get(category).push(chart);
    }
    if (groups.length) {
      // (The list's name is the one chosen above: said again for a screen reader only, not on the page.)
      const section = el('section', { class: 'trend-organized-list' }, el('h2', { class: 'section-head visually-hidden' }, template.queue.name));
      if (keyChecks.length) section.append(el('h3', { class: 'trend-key-checks' }, 'Key checks'), ...keyChecks.sort((a, b) => (a.keyCheck === 'depth' ? 0 : 1) - (b.keyCheck === 'depth' ? 0 : 1)).map(k => k.chart));
      for (const [category, charts] of categories) section.append(el('h3', {}, category), ...charts);
      sections.push(section);
    }
  }
  // Nothing to show: one card that says why, without Export CSV or the trend summary. Import Folder stays where this page
  // offers it (GatorQA's own builds) and there is a list to import into; only then does the card say to import.
  if (!sections.length) {
    const canImport = lists.length > 0 && can('perform') && browserFolders();
    const tools = app.querySelector('.trend-file-tools');
    if (canImport) tools?.querySelector('.trend-export')?.remove(); else tools?.remove();
    const machine = machines.find((m) => String(m.id) === String(machineId));
    return app.append(el('div', { class: 'card empty' }, !lists.length ? 'Nothing scheduled.'
      : !templates.some((t) => t.items.some((i) => i.type === 'numeric')) ? 'This list has no measured values.'
      : `No QA recorded on ${machine?.name || 'this machine'} in this period.${canImport ? ' Import reports or choose a longer period.' : ''}`));
  }
  app.append(trendInsightsCard(insights));
  const search = el('input', { type: 'search', class: 'filter-box', placeholder: 'Find an energy or measurement…', 'aria-label': 'Find measurements', oninput: e => {
    const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const section of sections) {
      const rows = [...section.querySelectorAll('.trend-chart-row')];
      rows.forEach(row => row.hidden = !words.every(w => row.dataset.search.includes(w)));
      section.hidden = rows.every(row => row.hidden);
    }
  }});
  app.append(el('h2', { class: 'section-head' }, 'Measurements'), search, ...sections);
}

function renderTrendDetail(group, range, assignments=[]) {
  const unit = group.members[0].unit;
  app.append(trendGroupChart(group));
  // X / Y pairs (spot position, skewness): one values table per axis, so a table never runs off the page.
  const split = trendAxisSplit(group), energyOf = (m) => (m.axis || '').replace(/\s*·\s*[XY]$/, '');
  const order = [...new Set(group.members.map(energyOf))];            // the same energy order in X and Y, as on the chart
  const sets = split ? ['X','Y'].map(axis=>({axis,members:group.members.filter(m=>m.axis.endsWith(`· ${axis}`)).sort((a,b)=>order.indexOf(energyOf(a))-order.indexOf(energyOf(b)))})).filter(s=>s.members.length) : [{axis:'',members:group.members}];
  for (const {axis,members} of sets) {
    // Keep separate runs on the same date so a later pass never hides an earlier failure.
    const byRun=new Map();
    members.forEach((m,k)=>m.points.forEach(p=>{
      const key=`${p.qa_date}|${p.run_id}`;
      if(!byRun.has(key))byRun.set(key,{qa_date:p.qa_date,run_id:p.run_id,cells:[]});
      byRun.get(key).cells[k]=p;
    }));
    const rows=[...byRun.values()].sort((a,b)=>b.qa_date.localeCompare(a.qa_date)||b.run_id-a.run_id).slice(0,100);
    const valueRows=rows.map(row=>{
      const cells=members.map((m,k)=>{
        const p=row.cells[k];
        const title=p?`Baseline at submission: ${fmt2(p.expected)} ${unit}. Current template baseline: ${fmt2(p.current_expected)} ${unit}.`:null;
        return el('td',{class:'num',title},p?el('a',{href:trendRunHref(p),class:'trend-result-link'},
          p.source_test_number?el('span',{class:'small'},`Test ${p.source_test_number}`):null,
          el('span',{},`${fmt2(p.value)} ${unit}`.trim()),chip(p.status)):'');
      });
      return el('tr',{},el('td',{},el('a',{href:`#/runs/${row.run_id}?from=trends`},row.qa_date)),
        el('td',{},assignments.find(a=>String(a.id)===String(row.cells.find(Boolean)?.assignment_id))?.queue_name||'Recorded QA'),cells);
    });
    const title=`${byRun.size>100?'Latest 100 runs':'Values'}${axis?` · ${yAxisLabel(members.map(m=>m.name)).replace(/\s+[XY]$/,'')} ${axis}`:''}`;
    // A long values table starts closed; opened, it opens again when this page is drawn again (Back from a run).
    const key=`values|${members.map(m=>m.test_id).join(',')}`;
    // Its values as a CSV file: every result of the period, not only the 100 shown (the page's Export CSV, for these tests).
    const exportValues=el('button',{type:'button',class:'small trend-values-export',title:'Download these values as a CSV file',onclick:(event)=>{event.preventDefault();event.stopPropagation();
      const tools=app.querySelector('.trend-file-tools');if(tools?.qaExport)tools.qaExport(exportValues,members.map(m=>String(m.test_id)));}},'Export CSV');
    const card=el('details',{class:'card',open:rows.length<=20||openTrendGroups.has(key)},
      el('summary',{},title,exportValues),
      table(['QA date','Source QA list',...members.map(m=>(axis?energyOf(m):m.axis)||'Value')],valueRows));
    card.addEventListener('toggle',()=>{if(card.open)openTrendGroups.add(key);else openTrendGroups.delete(key);});
    app.append(card);
  }
}

function stat(label, value, note) {
  return el("div", { class: "stat" }, el("div", { class: "muted small" }, label), el("div", { class: "stat-value" }, value), el("div", { class: "small muted" }, note));
}

// Search: machines, QA lists and tests whose names contain the words typed; each result links to where it lives.
async function renderSearch() {
  const q = (queryParams().get("q") || "").trim();
  page("Search", q ? `Results for "${q}"` : "Type in the box at the top right and press Enter.");
  if (!q) return;
  const words = q.toLowerCase().split(/\s+/);
  const hit = (text) => words.every((w) => String(text || "").toLowerCase().includes(w));
  const editor = can("configure");
  const [machines, queues, tests, schedules] = await Promise.all([api("GET", "/api/machines"), api("GET", "/api/queues"), editor ? api("GET", "/api/tests") : [],
    editor ? [] : api("GET", "/api/assignments")]);
  // Without setup rights a QA list opens where it is performed (its QA form on one machine, else Perform QA), never the
  // read-only list editor; only lists scheduled somewhere, and for a therapist no monthly list, as on the Dashboard.
  const performedOn = (x) => schedules.filter((a) => a.queue_id === x.id && a.active && (activeRole() !== "therapist" || a.frequency !== "monthly"));
  const listHref = (x) => { if (editor) return `#/queues/${x.id}`; const on = performedOn(x); return on.length === 1 ? `#/perform/${on[0].id}` : "#/perform-qa"; };
  const section = (title, rows, cols) => {
    if (!rows.length) return;
    app.append(el("h2", { class: "section-head" }, `${title} (${rows.length})`), fixedTable(cols, rows));
  };
  section("Machines", machines.filter((m) => hit(`${m.name} ${m.kind}`)).map((m) => el("tr", {},
    el("td", {}, el("a", { href: `#/machines/${m.id}` }, el("strong", {}, m.name))), el("td", { class: "muted" }, m.kind || "—"),
    el("td", {}, el("a", { class: "button small", href: `#/trends?machine_id=${m.id}` }, "Trends")))),
    [["Machine", "40%"], ["Kind", "40%"], ["", "20%"]]);
  section("QA lists", queues.filter((x) => hit(`${x.name} ${x.machines || ""}`) && (editor || (x.active && performedOn(x).length))).map((x) => el("tr", {},
    el("td", {}, el("a", { href: listHref(x) }, el("strong", {}, x.name))), el("td", { class: "muted" }, x.machines || "Not scheduled"),
    el("td", { class: "center" }, x.item_count))),
    [["QA list", "50%"], ["Where", "40%"], ["Tests", "10%"]]);
  const byQueue = new Map(queues.map((x) => [x.id, x]));
  section("Tests", tests.filter((t) => hit(`${t.name} ${t.category || ""} ${t.owner_name || ""}`)).slice(0, 200).map((t) => {
    const owner = byQueue.get(t.owner_queue_id);
    return el("tr", {},
      el("td", {}, owner ? el("a", { href: `#/queues/${owner.id}` }, t.name) : t.name), el("td", { class: "muted" }, categoryLabel(t.category) || "—"),
      el("td", { class: "muted" }, t.owner_name || "Shared"), el("td", { class: "muted" }, t.unit || ""));
  }), [["Test", "45%"], ["Category", "20%"], ["QA list", "25%"], ["Unit", "10%"]]);
  if (!app.querySelector("h2")) app.append(el("p", { class: "muted" }, "Nothing matches."));
}

// Folder handles stay in this browser; they are never put in shared QA backups.
const trendExportFolders = {
  async database() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('qa-trend-export-folders', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('folders');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  key(machineId) { return `${state.user.id}:${machineId}`; },
  async get(machineId) {
    const db = await this.database();
    try { return await new Promise((resolve, reject) => { const request = db.transaction('folders').objectStore('folders').get(this.key(machineId)); request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error); }); }
    finally { db.close(); }
  },
};
function trendCsvCell(value) {
  let text = String(value ?? '');
  // Spreadsheet formula protection for names, comments and units in downloaded CSVs.
  if (/^[=+@\t\r]/.test(text) || /^-(?!\d)/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function trendCsvRows(machine, templates, histories, range, testIds = []) {
  const rows = [['Machine', 'QA list', 'Test', 'Unit', 'QA date', 'Run ID', 'Value', 'Recorded baseline', 'Recorded warning', 'Recorded action', 'Recorded mode', 'Recorded result', 'Current baseline', 'Current warning', 'Current action', 'Current mode', 'Current result']];
  const seen = new Set();
  for (const t of templates) for (const item of t.items) {
    if (item.type !== 'numeric' || (testIds.length && !testIds.includes(String(item.test_id)))) continue;
    const points = filterRange(histories[item.test_id] || [], range).filter(p=>String(p.assignment_id)===String(t.assignment.id));
    const judged = judgedByList(item, points, true);
    points.forEach((point, i) => {
      const key = `${point.run_id}:${point.source_order??item.test_id}`; if (seen.has(key)) return; seen.add(key);
      const l = item.limits;
      const word = (s) => ({ pass: 'PASS', warn: 'WARNING', fail: 'ACTION' }[s] || s || 'Recorded');
      rows.push([machine.name, t.queue.name, item.name, item.unit === 'unitless' ? '' : item.unit, point.qa_date, point.run_id, point.value,
        point.expected, point.warn, point.fail, point.tol_mode, word(point.status), l.expected, l.warn, l.fail, l.tol_mode, word(judged[i].status)]);
    });
  }
  return rows;
}
async function saveTrendCsv(machineId, filename, text, handle) {
  const blob = new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' });
  if (handle) {
    let permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') permission = await handle.requestPermission({ mode: 'readwrite' });
    if (permission !== 'granted') throw new Error('Allow the export folder or choose Browser downloads in Folder settings.');
    const file = await handle.getFileHandle(filename, { create: true });
    const writer = await file.createWritable();
    try { await writer.write(blob); await writer.close(); } catch (err) { await writer.abort().catch(() => {}); throw err; }
    return handle.name;
  }
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'Downloads';
}
// Export CSV exports the list on screen (listId). Import uses a list named in the link (importListId); when the page
// opened its own default list, it uses the "Default import QA list" remembered in Folder settings.
function trendFileTools(machine, lists, listId, range, testIds, importListId = listId) {
  const storageKey = `qa-trends-import:${state.user.id}:${machine.id}`;
  const preferred = localStorage.getItem(storageKey);
  let selectedId = String(importListId || (lists.find((a) => String(a.id) === preferred) || lists.find((a) => a.import_folder) || lists[0] || {}).id || '');
  let exportHandle = null;
  const status = el('span', { class: 'muted small', role: 'status' });
  const selected = () => lists.find((a) => String(a.id) === selectedId);
  const remember = () => { if (selectedId) localStorage.setItem(storageKey, selectedId); };
  const refreshStatus = () => { const a = selected(); status.textContent = `Import: ${a?.import_folder || 'Choose a folder'} · Export: ${exportHandle?.name || 'Downloads'}`; };
  if (browserFolders()) trendExportFolders.get(machine.id).then((handle) => { exportHandle = handle; refreshStatus(); }).catch(() => { refreshStatus(); });
  const importFromFolder = async (initialFiles = []) => {
    const a = selected();
    if (!a) return toast('Schedule a QA list on this machine first.', true);
    const summary = {imported:[], skipped:[]};
    let duplicates = 0;
    status.textContent = 'Scanning folder and subfolders…';
    try {
      let pending = initialFiles;
      if (!pending.length) {
        const found = await request('GET', `/api/assignments/${a.id}/files`);   // steps of this import (see api)
        if (found.permission && found.permission !== 'granted') throw new Error('Allow access to the selected folder.');
        duplicates = found.files.filter(f=>f.run_id).length;
        pending = found.files.filter(f=>!f.run_id);
      }
      for (let i=0; i<pending.length; i+=25) {
        status.textContent = `Importing ${i+1}–${Math.min(i+25,pending.length)} of ${pending.length}…`;
        const files=[];
        for (const file of pending.slice(i,i+25)) {
          try { files.push(initialFiles.length ? await readFileBase64(file) : await request('GET', `/api/assignments/${a.id}/file?path=${encodeURIComponent(file.path)}`)); }
          catch (err) { summary.skipped.push({file:file.path || file.name,reason:err.message}); }
        }
        if (!files.length) continue;
        if(can('configure')) {
          const result=await api('POST',`/api/assignments/${a.id}/sphinx/import`,{files,historical:true});summary.imported.push(...result.imported);summary.skipped.push(...result.skipped);
        } else for(const file of files) {
          try {const preview=await api('POST',`/api/assignments/${a.id}/sphinx/preview`,{file});if(preview.duplicate_run){duplicates++;continue;}if(!preview.matched.length)throw Error('No measurements match this QA list.');const run=await api('POST',`/api/assignments/${a.id}/runs`,{qa_date:preview.qa_date,source_ref:preview.source_ref,comment:`Imported from ${file.name}`,results:preview.matched.map(m=>({test_id:m.test_id,value:m.value}))});summary.imported.push({run_id:run.id});}catch(err){summary.skipped.push({file:file.name,reason:err.message});}
        }
      }
      if (summary.imported.length && location.hash.startsWith('#/trends')) await route();   // not a page opened meanwhile
      modal('Folder import complete', el('div', {},
        el('p', {}, `${summary.imported.length} imported · ${duplicates} already recorded · ${summary.skipped.length} skipped`),
        el('p', {class:'muted small'}, `${machine.name} · ${a.queue_name}. Subfolders were included.`),
        summary.skipped.length ? el('details', {}, el('summary', {}, 'Skipped files'), el('ul', {class:'small'}, summary.skipped.map(x=>el('li',{},`${x.file}: ${x.reason}`)))) : null), async()=>{}, 'Done');
    } finally { refreshStatus(); }
  };
  // Export CSV: the list on screen, or the tests a values table shows (`ids`; Brook, 2026-11-30: "I should be able to
  // export values as well for machine trends").
  const exportCsv = async (button, ids = testIds) => {
    button.disabled = true;
    try {
      // Read permissions while the export button still has browser user activation.
      if (exportHandle && await exportHandle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await exportHandle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Allow the export folder or select Use Downloads in Folder settings.');
      const targets = lists.filter((a) => String(a.id) === String(listId));   // the one list on screen
      const [templates, { histories }] = await Promise.all([Promise.all(targets.map((a) => api('GET', `/api/assignments/${a.id}/template`))), machineHistory(machine.id, { from: rangeStart(range) })]);
      const rows = trendCsvRows(machine, templates, histories, range, ids);
      if (rows.length < 2) return toast('No numeric results in the selected list and period.');
      const csv = rows.map((row) => row.map(trendCsvCell).join(',')).join('\r\n');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `${machine.name}-trends-${range}-${stamp}.csv`.replace(/[^a-zA-Z0-9._-]/g, '_');
      const where = await saveTrendCsv(machine.id, filename, csv, exportHandle);
      toast(`Exported ${rows.length - 1} results to ${where}`);
    } catch (err) { if (err.name !== 'AbortError') toast(err.message, true); }
    finally { button.disabled = false; }
  };
  const exportButton = el('button', { type: 'button', class: 'trend-export', onclick: () => exportCsv(exportButton) }, 'Export CSV');
  refreshStatus();
  const tools = el('div', { class: 'row trend-file-tools' },
    can('perform') && browserFolders() ? el('button', { type: 'button', disabled: !lists.length, onclick: async () => {
      try {
        if (window.localApi && 'showDirectoryPicker' in window) {
          const a = selected();
          a.import_folder = await window.localFolders.choose(a.id);
          remember(); refreshStatus(); await importFromFolder();
        } else {
          const picker = el('input', { type: 'file', multiple: true, webkitdirectory: '', accept: '.csv,.xls' });
          picker.addEventListener('change', () => { const files = [...picker.files].filter(file => /\.(csv|xls)$/i.test(file.name)); if (files.length) importFromFolder(files).catch(err => toast(err.message, true)); else toast('No CSV or XLS files found in that folder.', true); });
          picker.click();
        }
      } catch (err) { if (err.name !== 'AbortError') toast(err.message, true); }
    } }, 'Import Folder') : null,
    exportButton);
  tools.qaExport = exportCsv;   // a values table's own Export CSV (renderTrendDetail)
  return tools;
}

function trendPattern(points) {
  const data = points.slice(-20).filter((p) => Number.isFinite(p.value));
  if (data.length < 5 || new Set(data.map((p) => p.qa_date)).size < 5) return null;
  const start = new Date(data[0].qa_date + 'T12:00:00').getTime();
  const x = data.map((p) => (new Date(p.qa_date + 'T12:00:00').getTime() - start) / 86400000);
  const y = data.map((p) => p.value - (p.expected ?? 0));
  const meanX = x.reduce((a,b) => a+b,0) / x.length, meanY = y.reduce((a,b) => a+b,0) / y.length;
  const xx = x.reduce((s,v) => s + (v-meanX)**2,0), yy = y.reduce((s,v) => s + (v-meanY)**2,0);
  if (!xx || !yy) return null;
  const xy = x.reduce((s,v,i) => s + (v-meanX)*(y[i]-meanY),0), slope = xy/xx;
  const r2 = Math.min(1, Math.max(0, xy*xy/(xx*yy))), change = slope*(x.at(-1)-x[0]);
  const last = data.at(-1), warning = last.warn == null ? null : last.tol_mode === 'percent' ? Math.abs(last.expected || 0)*last.warn/100 : last.warn;
  if (r2 < 0.6 || Math.abs(change) < 1e-10 || (warning && Math.abs(change) < warning/2)) return null;
  return { direction: slope > 0 ? 'Rising' : 'Falling', change, slope, r2, n: data.length };
}
function trendInsightsCard(series) {
  const messages = [];
  for (const item of series) {
    const last = item.points.at(-1); if (!last) continue;
    const who = item.machine_name ? `${item.machine_name} · ` : '';
    if (last.status === 'fail' || last.status === 'warn') messages.push({ priority: last.status === 'fail' ? 3 : 2,
      href: last.run_id?trendRunHref(last):item.href, text: `${who}${last.source_test_number?'Test '+last.source_test_number+' · ':''}${item.name}: latest result is at ${last.status === 'fail' ? 'action' : 'warning'} level (${shortDate(last.qa_date)}).` });
    const pattern = trendPattern(item.points);
    if (pattern) messages.push({ priority: 1, href: item.href, text: `${who}${item.name}: ${pattern.direction.toLowerCase()} pattern, ${fmt2(pattern.change, true)} ${item.unit || ''} fitted change across ${pattern.n} results (R² ${fmt2(pattern.r2)}).` });
  }
  messages.sort((a,b) => b.priority-a.priority);
  const populated=series.filter(s=>s.points.length);
  const enough=populated.some(s=>new Set(s.points.map(p=>p.qa_date)).size>=5);
  const emptyText=!populated.length?`No measurements in this period. Choose another period${browserFolders()?' or use Import Folder':''}.`:!enough?'More history is needed to check for a trend: at least 5 different QA dates per measurement.':'No warning, action, or steady drift found in the selected period.';
  return el('section', { class: 'card trend-insights', 'aria-label': 'Automatic trend insights' },
    el('h3', {}, 'Trend summary'),
    messages.length ? el('ul', {}, messages.slice(0,6).map((m) => el('li', {}, m.href ? el('a', { href: m.href, class: 'trend-insight-link' }, m.text, ' → View graph') : m.text))) : el('p', { class: 'muted small' }, emptyText),
    el('details', {}, el('summary', { class: 'small' }, 'How trends are checked'),
      el('p', { class: 'muted small' }, 'Each measurement is checked separately against its current baseline and limits. A least-squares line checks for steady change using up to 20 results across at least 5 QA dates. Suggested patterns are prompts to inspect the graph.')));
}
// The machine's QA list with the most recorded runs, counted in the machine's trend history (every point names its run
// and list, so a run counts once however many measurements it holds). On a tie the earlier list in the menu wins.
function busiestList(lists, histories) {
  const runs = new Map();
  for (const points of Object.values(histories || {})) for (const p of points) {
    const id = String(p.assignment_id);
    if (!runs.has(id)) runs.set(id, new Set());
    runs.get(id).add(p.run_id);
  }
  const count = (a) => runs.get(String(a.id))?.size || 0;
  return lists.reduce((best, a) => (count(a) > count(best) ? a : best), lists[0]);
}
// The tests opened on Machine Trends in this tab (machine|list|test), opened and drawn again when the overview is drawn
// again (Back, "← All tests", another period), so the place Back returns to shows what it showed.
const openTrendGroups = new Set();
async function renderTrends() {
  const params = queryParams();
  // The machines and every machine's lists in one request; the lists of the machine shown are picked out below.
  const [allMachines, schedules] = await apiBatch(["/api/machines", "/api/assignments"]);
  const machines = allMachines.filter((m) => m.active);
  const requested = (params.get('machine_id') || params.get('machine_ids') || '').split(',')[0];
  const fallback = machines.find(m => m.name === 'GTR1') || machines[0];
  const machineId = machines.some(m => String(m.id) === requested) ? requested : fallback?.id;
  const range = params.get("range") || "90";
  let testIds = (params.get("test_id") || "").split(",").filter(Boolean);
  // The machine, QA list and range stay frozen at the top while the tests scroll under them (as on Perform QA).
  // In the Dashboard's order (daily first), so a tie for the busiest list opens the daily one.
  const lists = machineId ? machineSchedules(schedules, machineId).filter((a) => a.active && (activeRole()!=='therapist'||a.frequency!=='monthly')).sort(scheduleOrder) : [];
  const templates=lists.length?await apiBatch(lists.map(a=>`/api/assignments/${a.id}/template`)):[];   // every list's template, in one request
  // The overview then reads the chosen period's history (in parts): after the templates, not beside them. On a site that
  // runs the backend once per request, two requests at once need two servers, and the second may first have to start or
  // catch up with the latest records, which costs more than the round trip saved.
  let historyRequest = machineId && !testIds.length ? machineHistory(machineId, { from: rangeStart(range) }) : null;
  if(activeRole()==='therapist'){const visible=new Set(templates.flatMap(t=>t.items.map(i=>String(i.test_id))));testIds=testIds.filter(id=>visible.has(id));}
  const numberPoint=trendSourceNumberer(templates);
  let listId = lists.some((a) => String(a.id) === params.get("list")) ? params.get("list") : "";
  if(testIds.length){
    const matches=t=>testIds.every(id=>t.items.some(i=>String(i.test_id)===id));
    const selected=templates.find(t=>String(t.assignment.id)===listId&&matches(t))||templates.find(matches);
    if(selected)listId=String(selected.assignment.id);
  }
  // One QA list at a time. With none named (or one not on this machine), open the list with the most recorded runs here.
  const namedListId = listId;   // Import keeps the remembered import list unless the link names a list, as before
  if (!listId && lists.length) {
    historyRequest = historyRequest || machineHistory(machineId, { from: rangeStart(range) });
    listId = String(busiestList(lists, (await historyRequest).histories).id);   // most runs in the chosen period
  }
  const go = (next) => { location.hash = `#/trends?${new URLSearchParams(Object.entries(next).filter(([, v]) => v))}`; };
  page("Machine Trends", null, [
    select('machine_id', machines.slice().sort(machineOrder).map(m => [m.id, m.name]), machineId, { 'aria-label': 'Machine', onchange: e => { newPage(); go({ machine_id: e.target.value, range }); } }),
    lists.length ? select("list", lists.map((a) => [a.id, a.queue_name]), listId, { "aria-label": "QA list", onchange: (e) => { newPage(); go({ machine_id: machineId, list: e.target.value, range }); } }) : null,
    select("range", [["30", "Last 30 days"], ["90", "Last 3 months"], ["365", "Last year"], ["all", "All history"]], range, { "aria-label": "Period", onchange: (e) => go({ machine_id: machineId, list: listId, test_id: testIds.join(","), range: e.target.value }) }),
    // Opened from the overview (the page before it in this tab): Back, to its place and open tests. Otherwise a link.
    testIds.length ? el("a", { class: "button", onclick: (e) => { if (pageKey(history.state?.gatorqaFrom || "") === "#/trends|") { e.preventDefault(); history.back(); } },
      href: `#/trends?${new URLSearchParams(Object.entries({ machine_id: machineId, list: listId, range }).filter(([, v]) => v))}` }, "← All tests") : null]);
  app.querySelector(".page-head").classList.add("sticky-head", "trends-head");
  if (!machines.length) return app.append(el("div", { class: "card empty" }, "No machines yet."));
  app.append(trendFileTools(machines.find((m) => String(m.id) === String(machineId)), lists, listId, range, testIds, namedListId));
  if (!testIds.length) return renderTrendOverview(machines, machineId, range, listId, templates, historyRequest, lists);
  // Several tests' trends in one request (GET /api/batch), for the same reason; one test, one request as before.
  const trendPaths = testIds.map((id) => `/api/trend?machine_id=${machineId}&test_id=${id}`);
  const data = trendPaths.length > 1 ? await apiBatch(trendPaths) : await Promise.all(trendPaths.map((p) => api("GET", p)));
  const listItems = new Map(templates.filter(t=>!listId||String(t.assignment.id)===listId).flatMap(t=>t.items).map(i=>[String(i.test_id),i]));
  const items = data.map((d) => {
    const li = listItems.get(String(d.test.id));
    const limits = li ? li.limits : { expected: d.test.expected, warn: d.test.warn, fail: d.test.fail, tol_mode: d.test.tol_mode };
    return { ...d.test, saved_name: d.test.name, name: trendDisplayName(d.test.name), test_id: d.test.id, limits, points: judgedByList({ limits }, filterRange(d.points, range)).map(numberPoint) };
  }).filter((i) => i.points.length);
  const head = data[0].test;
  const group = trendGroups(items)[0];
  app.append(el("h2", {}, group ? group.base : trendDisplayName(head.name), group && !trendAxisSplit(group) ? axisLegend(group) : null),
    el("p", { class: "muted small" }, [sectionOf(head), categoryLabel(head.category)].join(" · ")));
  if (!group) return app.append(el("div", { class: "card empty" }, "No results for this test in this period."));
  renderTrendDetail(group, range, lists);
}

// ---------------------------------------------------------------------------
// Users, audit, account
// ---------------------------------------------------------------------------

function userForm(user) {
  const u = user || { role: "therapist", active: 1 };
  return el("div", { class: "form-grid" },
    user ? null : field("Username", el("input", { name: "username", required: true, autocomplete: "off" })),
    field("Full name", el("input", { name: "full_name", value: u.full_name || "" })),
    field("Role", select("role", Object.entries(ROLE_LABEL), u.role)),
    field(user ? "New password (leave blank to keep)" : "Temporary password", el("input", { name: "password", type: "password", autocomplete: "new-password", minlength: 10, required: !user })),
    user ? el("label", { class: "check" }, el("input", { type: "checkbox", name: "active", checked: !!u.active }), "Active") : null,
    el("p", { class: "muted small wide" }, "Admins manage users. Physicists configure machines, queues and limits, and review runs. Therapists perform QA and sign required therapist approvals. MPA users perform QA; approval and setup access are restricted."));
}

// Admin: who can sign in and what they may do, and the folders each QA list reads its export files from.
const RIGHTS = [
  ["perform", "Perform QA"],
  ["review", "Review and approve"],
  ["therapist_approve", "Therapist sign-off"],
  ["configure", "Set up QA lists, machines, limits and folders"],
  ["manage_users", "Manage users"],
];
const ROLE_RIGHTS = { admin: ["perform", "review", "configure", "manage_users"], physicist: ["perform", "review", "configure"], therapist: ["perform", "therapist_approve"], mpa: ["perform"] };

function importUserSpreadsheet() {
  const picker=el('input',{type:'file',accept:'.xlsx,.xls,.csv','aria-label':'User spreadsheet'}), preview=el('div'),error=el('p',{class:'error'});
  let users=[];
  picker.addEventListener('change',async()=>{users=[];preview.replaceChildren();error.textContent='';try{
    const file=picker.files[0];if(!file)return;if(file.size>5*1024*1024)throw Error('Choose a spreadsheet smaller than 5 MB.');
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:'',raw:false});
    const aliases={username:'username',user:'username',login:'username',name:'full_name',fullname:'full_name',password:'password',pw:'password',temporarypassword:'password',role:'role'};
    users=rows.map(row=>{const user={};for(const [key,v]of Object.entries(row)){const field=aliases[key.toLowerCase().replace(/[^a-z]/g,'')];if(field)user[field]=String(v);}const roles={admin:'admin',physicist:'physicist',therapy:'therapist',therapist:'therapist',mpa:'mpa'};user.role=roles[(user.role||'').trim().toLowerCase()]||'';return user;});
    if(!users.length||users.length>500)throw Error('Include 1–500 users with Username, Password (or PW), Role, and optional Name columns.');
    const names=new Set();users.forEach((u,i)=>{u.username=(u.username||'').trim();if(!u.username||names.has(u.username.toLowerCase()))throw Error(`Row ${i+2}: username is missing or duplicated.`);names.add(u.username.toLowerCase());if(!u.role)throw Error(`Row ${i+2}: role must be Admin, Physicist, Therapist or MPA.`);if((u.password||'').length<10)throw Error(`Row ${i+2}: temporary password must have at least 10 characters.`);});
    preview.replaceChildren(el('p',{},`${users.length} users ready. Passwords are hidden in this preview.`),table(['Username','Name','Role'],users.map(u=>el('tr',{},el('td',{},u.username),el('td',{},u.full_name||''),el('td',{},ROLE_LABEL[u.role])))));
  }catch(err){users=[];error.textContent=err.message;}});
  modal('Import users',el('div',{},el('p',{},'Upload Excel or CSV with Username, Password (or PW), Role, and optional Name columns. Existing usernames are preserved. Temporary passwords need 10+ characters.'),picker,preview,error),async()=>{if(!users.length)throw Error('Choose a valid user spreadsheet first.');try{const result=await api('POST','/api/users/import',{users});users=[];picker.value='';toast(`${result.created} users added`);route();}finally{users=[];}},'Add users');
}

async function renderAdmin() {
  const addUser = () => modal('Add user', userForm(), async data => {
    await api('POST','/api/users',data);toast('User added');route();
  });
  page("Data Administration", "Rights, import folders and the database.", [
    el('button', { class: 'primary', disabled: !can('manage_users'), onclick: addUser }, 'Add user'),
    can('manage_users')?el('button',{onclick:importUserSpreadsheet},'Import users'):null]);
  app.append(el('p', { class: 'admin-role-notice' }, `Signed in as ${ROLE_LABEL[state.user.role]}. `,
    can('manage_users') ? 'Use Add user above to create Admin, Physicist, Therapist or MPA accounts.'
      : ['Adding users requires an Admin account. ', el('button', { class: 'small', onclick: logout }, 'Sign in as Admin'),
        window.localApi ? ' This browser demo requires the Admin test account and password. The shared server requires an existing Admin account and password.' : ' Ask the portal administrator if you need Admin access.']));
  // Users, machines and every machine's lists in one request (not one request per machine, one after another), beside
  // the database file on the server build.
  const [answers, info] = await Promise.all([apiBatch([...(can("manage_users") ? ["/api/users"] : []), "/api/machines", "/api/assignments"]),
    window.localApi ? null : api("GET", "/api/dbinfo").catch(() => null)]);
  const users = can("manage_users") ? answers.shift() : null, [machines, schedules] = answers;

  // 1. Users and rights. Rights come from the role, so they are shown once, per role (every role sees this table); an
  // admin also gets the people, with their role and no rights columns: active accounts first, disabled ones last.
  app.append(el("h2", { class: "section-head" }, "Users and rights"));
  const roleRights = fixedTable([["Role", "16%"], ...RIGHTS.map(([key, label]) => [label, key === "configure" ? "24%" : "15%"])],
    Object.entries(ROLE_RIGHTS).map(([role, rights]) => el("tr", {},
      el("td", {}, el("strong", {}, ROLE_LABEL[role])),
      RIGHTS.map(([key]) => rights.includes(key) ? el("td", { class: "center has-right" }, el("span", { class: "tick" }, "✓")) : el("td", { class: "center no-right" }, el("span", { class: "muted" }, "—"))))));
  roleRights.className += " role-rights";
  if (!users) app.append(el("p", { class: "muted" }, "Only an admin can add users or change roles. What each role may do:"), roleRights);
  if (users) {
    const people = [...users].sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0));   // stable: the server's order within each
    app.append(el('p', { class: 'muted' }, 'Rights come from each person’s role. Use Add user at the top to create an account.'),
      fixedTable([["Username", "34%"], ["Name", "26%"], ["Role", "16%"], ["Status", "14%"], ["", "10%"]], people.map((u) => el("tr", { class: "person-row" },
        el("td", {}, el("strong", {}, u.username)),
        el("td", {}, u.full_name || ""),
        el("td", {}, ROLE_LABEL[u.role]),
        el("td", {}, u.active ? chip("pass", "Active") : chip("", "Disabled")),
        el("td", { class: "right" }, el("button", { class: "small", onclick: () => modal(`Edit ${u.username}`, userForm(u), async (data) => {
          await api("PUT", `/api/users/${u.id}`, data);
          toast("User saved");
          route();
        }) }, "Edit"))))),
      el("p", { class: "muted" }, "What each role may do:"), roleRights);
  }

  // 2. Import folders: one per scheduled QA list. When a list has a folder, its newest unrecorded export
  // is read automatically when someone starts that list's QA (no file dialog). Without browser folders
  // (browserFolders()) the paths are only typed here, by a Physicist or Admin; the scheduled import reads the folders.
  const scans = browserFolders();
  app.append(el("h2", { class: "section-head" }, scans ? "Import folders (auto-read)" : "Import folders"),
    el("p", { class: "muted" }, !scans ? "New files in these folders are imported by the scheduled import on a UFHPTI computer." : window.localApi
      ? "Choose the folder each list's Sphinx exports (.xls or .csv) are saved to. All new files are scanned and imported when you open this page or choose a folder, then every minute while this page is open. Imported results await review. Folders are remembered in this browser on this computer (Chrome or Edge)."
      : "The folder (on this PC or a network share it can read) each list's Sphinx exports (.xls or .csv) are saved to. All new files are scanned and imported when you open this page or choose a folder, then every minute while this page is open. Imported results await review."));
  const rows = [];
  for (const m of machines.filter((x) => x.active)) {
    for (const a of machineSchedules(schedules, m.id)) {
      const status = el("span", { class: "muted small" }, a.import_folder ? "Checking…" : "No folder");
      let scanning = false;
      const rejected = new Map();
      const check = async () => {
        if (scanning || !scans) return;
        scanning = true;
        if (!a.import_folder && !window.localApi) { status.textContent = "No folder"; scanning = false; return; }
        try {
          const r = await api("GET", `/api/assignments/${a.id}/files`);
          if (r.permission === "none" && window.localApi) { status.textContent = "No folder chosen on this computer"; return; }
          if (r.permission && r.permission !== "granted" && r.permission !== "none") { status.textContent = "Needs permission again (open the list's Perform page)"; return; }
          const waiting = r.files.filter((f) => !f.run_id && !rejected.has(`${f.path}|${f.modified}|${f.size}`));
          let imported = 0;
          for (const file of waiting) {
            status.textContent = `Scanning ${file.name}… (${++imported}/${waiting.length})`;
            try {
              const upload = await api("GET", `/api/assignments/${a.id}/file?path=${encodeURIComponent(file.path)}`);
              const result = await api("POST", `/api/assignments/${a.id}/sphinx/import`, { files: [upload], historical: false });
              for (const skip of result.skipped) rejected.set(`${file.path}|${file.modified}|${file.size}`, `${file.name}: ${skip.reason}`);
            } catch (err) { rejected.set(`${file.path}|${file.modified}|${file.size}`, `${file.name}: ${err.message}`); }
          }
          status.replaceChildren(chip(rejected.size ? "due" : "pass", `${r.files.length} files scanned${rejected.size ? ` · ${rejected.size} need attention` : " · Up to date"}`));
          if (rejected.size) status.append(el("details", {}, el("summary", {}, "File details"), ...[...rejected.values()].map((reason) => el("div", { class: "small" }, reason))));
        } catch (err) {
          status.replaceChildren(el("span", { class: "error small" }, err.message));
        } finally { scanning = false; }
      };
      const onFolderChange = (event) => { if (Number(event.detail) === Number(a.id)) check(); };
      if (scans) {
        window.addEventListener("import-folder-changed", onFolderChange);
        const timer = setInterval(() => {
          if (!status.isConnected) { clearInterval(timer); window.removeEventListener("import-folder-changed", onFolderChange); return; }
          if (!document.hidden) check();
        }, 60000);
      }
      let pathCell;
      if (window.localApi && scans) {
        pathCell = importFolderField(a);
      } else if (!scans && !can("configure")) {
        pathCell = a.import_folder || "No folder";
      } else {
        // One example (on the first row), and a quiet Save that shows once the folder is changed.
        const input = el("input", { value: a.import_folder || "", "aria-label": `Folder for ${m.name} · ${a.queue_name}`, placeholder: rows.length ? null : "e.g. G:\\My Drive\\…\\ProtonDaily\\G1 Sphinx" });
        const save = el("button", { class: "small", hidden: true, onclick: async () => {
          try {
            await api("PUT", `/api/assignments/${a.id}`, { frequency: a.frequency, interval_days: a.interval_days, weekdays: String(a.weekdays).split(",").map(Number),
              start_date: a.start_date, active: !!a.active, import_folder: input.value.trim() });
            a.import_folder = input.value.trim();
            save.hidden = true;
            toast("Folder saved");
            check();
          } catch (err) {
            toast(err.message, true);
          }
        } }, "Save");
        input.addEventListener("input", () => { save.hidden = input.value.trim() === (a.import_folder || ""); });
        pathCell = el("div", { class: "row nowrap folder-field" }, input, save);
      }
      rows.push(el("tr", {}, el("td", {}, el("strong", {}, m.name)), el("td", {}, a.queue_name), el("td", { class: "folder-cell" }, pathCell), scans ? el("td", {}, status) : null));
      check();
    }
  }
  // Machine at 18%: "TrueBeam" stays whole at 768 px, where floridaphysics.com still shows this table (cards from 767 px).
  app.append(fixedTable(scans ? [["Machine", "12%"], ["QA list", "28%"], ["Folder", "36%"], ["Status", "24%"]] : [["Machine", "18%"], ["QA list", "36%"], ["Folder", "46%"]],
    rows, "No QA lists are scheduled yet."));
  // Past imports still waiting for review (a one-off clean-up): here with the folders they came from, for the review right.
  if (can("review")) app.append(el("p", {}, el("button", { type: "button", onclick: () => recordHistoryDialog().catch((err) => toast(err.message, true)) }, "Record past imports as history…")));

  // 3. Database location. Server build: one SQLite file on the host PC (set with --db or PROTON_QA_DB when starting).
  if (!window.localApi) {
    if (info) {
      app.append(el("h2", { class: "section-head" }, "Database"), el("div", { class: "card" },
        el("p", {}, el("strong", {}, info.path), el("span", { class: "muted small" }, ` · ${(info.size / 1048576).toFixed(1)} MB`)),
        el("p", { class: "muted small" }, "All results are in this one file on the host PC. Back it up by copying it while the portal is stopped."),
        can("manage_users") && !info.managed ? dbSwitchForm(info.path) : null));
    }
  }
  // Browser build: where this browser keeps the database, and backups.
  if (window.localApi && can("configure")) {
    const restore = el("input", { type: "file", accept: ".json", hidden: true });
    restore.addEventListener("change", async () => {
      const file = restore.files[0];
      if (!file) return;
      try {
        const backup = JSON.parse(await file.text());
        if (!confirm(`Replace everything in this browser with the backup from ${backup.exported_at || "unknown date"}?`)) return;
        await api("POST", "/api/restore", backup);
        toast("Backup restored");
        route();
      } catch (err) {
        toast(err.message, true);
      }
    });
    app.append(el("h2", { class: "section-head" }, "Database and backup"), databaseLocationCard(),
      el("div", { class: "card" }, el("p", { class: "muted" }, "Save a backup file regularly, and restore it on another computer to move the data."),
        el("div", { class: "row" },
          el("button", { onclick: async () => {
            try {
              const backup = await api("GET", "/api/backup");
              const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
              const link = el("a", { href: URL.createObjectURL(blob), download: `qa-portal-backup-${today()}.json` });
              document.body.append(link); link.click(); link.remove();
            } catch (err) {
              toast(err.message, true);   // a refused backup is never silent
            }
          } }, "Save backup"),
          el("button", { onclick: () => restore.click() }, "Restore from backup"), restore)));
  }
}

async function renderUsers() {
  const users = await api("GET", "/api/users");
  page("Users", null, [el("button", { class: "primary", onclick: () => modal("Add user", userForm(), async (data) => {
    await api("POST", "/api/users", data);
    toast("User added");
    route();
  }) }, "Add user")]);
  app.append(table(["Username", "Name", "Role", "Status", "Created"], users.map((u) =>
    el("tr", { class: "clickable", onclick: () => modal(`Edit ${u.username}`, userForm(u), async (data) => {
      await api("PUT", `/api/users/${u.id}`, data);
      toast("User saved");
      route();
    }) },
      el("td", {}, el("strong", {}, u.username)), el("td", {}, u.full_name), el("td", {}, ROLE_LABEL[u.role]),
      el("td", {}, u.active ? chip("pass", "Active") : chip("", "Disabled")), el("td", {}, u.created_at.slice(0, 10))))));
}

async function renderAudit() {
  const rows = await api("GET", "/api/audit");
  page("Audit log", "Who changed what, newest first.");
  app.append(table(["When", "User", "Action", "Item", "Details"], rows.map((a) => el("tr", {},
    el("td", {}, a.at.replace("T", " ")), el("td", {}, a.username || ""), el("td", {}, a.action),
    el("td", {}, `${a.entity}${a.entity_id ? " #" + a.entity_id : ""}`),
    el("td", { class: "small muted" }, a.detail === "{}" ? "" : a.detail)))));
}

async function renderAccount() {
  page("My account", `${personName(state.user.full_name, state.user.username)} · ${ROLE_LABEL[state.user.role]}`);
  const error = el("p", { class: "error" });
  const form = el("form", { class: "card" }, el("h2", {}, "Change password"), el("div", { class: "form-grid" },
    field("Current password", el("input", { name: "current", type: "password", autocomplete: "current-password", required: true })),
    field("New password (10+ characters)", el("input", { name: "new", type: "password", autocomplete: "new-password", minlength: 10, required: true }))),
    error, el("br"), el("button", { class: "primary", type: "submit" }, "Change password"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    try {
      await api("POST", "/api/password", formData(form));
      form.reset();
      toast("Password changed");
    } catch (err) {
      error.textContent = err.message;
    }
  });
  app.append(form);
}

// ---------------------------------------------------------------------------

// A new page opens at its top, as page() draws it. Back and Forward return to the place a page was left. A new query on
// the same page (a Machine Trends period, Past results filters or Show more) keeps the place. Each place is put back once
// the page is drawn again (drawing it empties it first). One test's trend (test_id) is a page of its own, and so is
// another machine or QA list on Machine Trends (newPage()).
history.scrollRestoration = "manual";   // GatorQA puts the place back itself, once the page has loaded
const pageKey = (hash) => { const [path, query] = hash.split("?"); return `${path}|${new URLSearchParams(query || "").get("test_id") || ""}`; };
const places = new Map();   // where each page in this tab's history was left
let routedPage = pageKey(location.hash), entry;
const newPage = () => { routedPage = ""; };
// Each new entry also notes the GatorQA page it was opened from (gatorqaFrom), so a Back button goes Back only to that
// page: never out of GatorQA (a bookmark, a pasted link, another page before it in the tab) or to an unrelated page.
const markEntry = (from) => { entry = Math.random(); history.replaceState({ ...history.state, gatorqaEntry: entry, ...(from && { gatorqaFrom: from }) }, ""); };
markEntry();
window.addEventListener("hashchange", async (e) => {
  places.set(entry, scrollY);
  const key = pageKey(location.hash), gen = routeGen + 1, visited = history.state?.gatorqaEntry;
  let y = 0;
  if (visited !== undefined) { entry = visited; y = places.get(visited) || 0; }   // Back or Forward
  else { if (key === routedPage) y = scrollY; markEntry(new URL(e.oldURL).hash || "#/"); }
  routedPage = key;
  if (!y) topOnDraw = gen;
  await route();
  if (y && gen === routeGen) requestAnimationFrame(() => scrollTo(0, y));   // once its rows are sized; not if another page was opened meanwhile
});
api("GET", "/api/me").then((data) => {
  state.user = data.user;
  route();
}).catch(() => renderLogin());
