// The Big Bore CT monthly list (Brook, 2026-12-01: "Heres the monthly ct excel which I HATE and we need to completely redo") on
// the browser build (docs/, a fresh isolated browser context: the built-in data only, synthetic readings only):
//  - it is scheduled monthly on Big Bore CT (7064) and its form draws without a page error or a stray "null" / "undefined";
//  - the form calculates the workbook's values as they are typed: tabletop roll (the largest size of the mean of readings (i)
//    and (ii) over H4, H1, F2), table travel (| |ruler travel| − |display travel| |) and slice thickness (shift × tan 23° / slices);
//  - the browser backend (local-backend.js, which floridaphysics.com runs) stores the same values and verdicts when a run is saved.
// The server's rules: tests/test_ct_monthly.py. Serve docs locally (port 8791), then run with Playwright available in NODE_PATH:
// node tests/test_ct_monthly.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.PORTAL_TEST_URL || 'http://127.0.0.1:8791/';
const typed = {
  'Level readings · H4 · Roll (i) [°]': 0.4, 'Level readings · H4 · Roll (ii) [°]': 0.6, 'Level readings · H1 · Roll (i) [°]': -1.1,
  'Level readings · H1 · Roll (ii) [°]': -1.3, 'Level readings · F2 · Roll (i) [°]': 0, 'Level readings · F2 · Roll (ii) [°]': 0.2,
  'Travel readings · Vertical · Ruler (i) [mm]': 50, 'Travel readings · Vertical · Ruler (ii) [mm]': 150,
  'Travel readings · Vertical · Display (i) [mm]': 20, 'Travel readings · Vertical · Display (ii) [mm]': 122.5,
  'Slice thickness: Slices with the ramp visible': 20, 'Slice thickness: Ramp marker shift [mm]': 47, 'High-contrast resolution': 3,
};
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base);
    await p.locator('[name=username]').fill('Admin'); await p.locator('[name=password]').fill('Admin'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('.dashboard-count');
    const schedule = await p.evaluate(async () => {
      const m = (await api('GET', '/api/machines')).find((x) => x.name === 'Big Bore CT (7064)');
      return (await api('GET', '/api/assignments')).find((a) => a.machine_id === m.id && a.queue_name === 'Monthly QA – Big Bore CT (TG-66)');
    });
    assert.equal(schedule.frequency, 'monthly');
    await p.evaluate((h) => { location.hash = h; }, `#/perform/${schedule.id}`); await p.waitForSelector('tr[data-qa-entry]'); await p.waitForTimeout(400);
    assert.equal((await p.locator('#app').innerText()).match(/\b(null|undefined|NaN|unitless)\b/), null);
    for (const [name, v] of Object.entries(typed)) { const f = p.getByLabel(name, { exact: true }); await f.fill(String(v)); await f.blur(); }
    await p.waitForTimeout(300);
    const shown = (name) => p.getByLabel(name, { exact: true }).inputValue();
    assert.equal(await shown('Tabletop level: Roll [°]'), '1.20', 'H1: the mean of −1.1 and −1.3, as a size');
    assert.equal(await shown('Table travel: Vertical [mm]'), '2.50');
    assert.equal(await shown('Slice thickness: Measured [mm]'), (47 * Math.tan(23 * Math.PI / 180) / 20).toPrecision(3));

    // The backend stores the same values and verdicts.
    const saved = await p.evaluate(async ({ id, typed }) => {
      const items = (await api('GET', `/api/assignments/${id}/template`)).items, byName = new Map(items.map((i) => [i.name, i.test_id]));
      const run = await api('POST', `/api/assignments/${id}/runs`, { qa_date: today(), results: Object.entries(typed).map(([n, v]) => ({ test_id: byName.get(n), value: String(v) })) });
      return Object.fromEntries((await api('GET', `/api/runs/${run.id}`)).results.map((r) => [r.name, [r.value_num ?? r.value, r.status]]));
    }, { id: schedule.id, typed });
    const near = (name, value, status) => { assert.ok(Math.abs(Number(saved[name][0]) - value) < 1e-9, `${name}: ${saved[name][0]}`); assert.equal(saved[name][1], status, name); };
    near('Tabletop level: Roll [°]', 1.2, 'fail');
    near('Table travel: Vertical [mm]', 2.5, 'pass');
    near('Slice thickness: Measured [mm]', 47 * Math.tan(23 * Math.PI / 180) / 20, 'pass');
    near('High-contrast resolution', 3, 'fail');
    assert.equal(saved['Level readings · H1 · Roll (i) [°]'][1], 'recorded', 'a reading is recorded, not judged');
    assert.deepEqual(errors, []);
    console.log('Big Bore CT monthly: scheduled monthly; roll, table travel and slice thickness calculated on the form and stored by the backend with their verdicts.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
