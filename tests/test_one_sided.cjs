// One-sided limits (Brook, 2026-11-30: "Add ≥ / ≤ limits"), on the browser build (docs/, a synthetic list made here
// through the app's own API, synthetic values only, a fresh isolated browser context):
//  - a test whose description says "[rule: at-least]" shows "≥ 2.5" under Action ± and nothing under Warning ±, and is
//    judged PASS when its result reaches the Action value, ACTION below it, with no Δ ("[rule: at-most]": "≤", above);
//  - the browser backend (local-backend.js) records the same verdicts when a run is saved;
//  - Setup QA's test form chooses the rule ("Limits are": At least / At most the Action value) and keeps it out of the
//    Instructions box.
// The Python rules: tests/test_one_sided.py. Serve docs locally (port 8791), then run with Playwright available in NODE_PATH:
// node tests/test_one_sided.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.PORTAL_TEST_URL || 'http://127.0.0.1:8791/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base);
    await p.locator('[name=username]').fill('Admin'); await p.locator('[name=password]').fill('Admin'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('.dashboard-count');
    const made = await p.evaluate(async () => {
      const name = 'Synthetic one-sided list', category = 'Synthetic imaging', list = (await api('POST', '/api/queues', { name, items: [] })).id, ids = {};
      for (const t of [{ name: 'Synthetic resolution [lp/mm]', unit: 'lp/mm', fail: 2.5, description: 'Synthetic phantom. [rule: at-least]' },
        { name: 'Synthetic contrast [%]', unit: '%', fail: 2.8, description: '[rule: at-most]' }])
        ids[t.name] = (await api('POST', '/api/tests', { category, type: 'numeric', expected: null, warn: null, tol_mode: 'absolute', ...t, owner_queue_id: list })).id;
      await api('PUT', `/api/queues/${list}`, { name, items: Object.values(ids).map((test_id) => ({ test_id })) });
      const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id;
      return { list, ids, schedule: (await api('POST', '/api/assignments', { machine_id: gtr1, queue_id: list, frequency: 'asneeded', weekdays: [0, 1, 2, 3, 4] })).id };
    });
    await p.evaluate((h) => { location.hash = h; }, `#/perform/${made.schedule}`); await p.waitForSelector('tr[data-qa-entry]'); await p.waitForTimeout(400);
    const row = (name) => p.locator('tr[data-qa-entry]', { has: p.getByLabel(name, { exact: true }) });
    const cells = (name) => row(name).evaluate((tr) => [tr.querySelector('td.qa-warn').textContent, tr.querySelector('td.qa-action').textContent]);
    assert.deepEqual(await cells('Synthetic resolution [lp/mm]'), ['', '≥ 2.5']);
    assert.deepEqual(await cells('Synthetic contrast [%]'), ['', '≤ 2.8']);
    const judge = async (name, value) => { const f = p.getByLabel(name, { exact: true }); await f.fill(value); await f.blur(); await p.waitForTimeout(150);
      return row(name).locator('td.qa-result').textContent(); };
    assert.equal(await judge('Synthetic resolution [lp/mm]', '2.4'), 'ACTION', 'under the Action value: ACTION, and no Δ');
    assert.equal(await judge('Synthetic resolution [lp/mm]', '2.5'), 'PASS', 'at the Action value: PASS');
    assert.equal(await judge('Synthetic resolution [lp/mm]', '3.4'), 'PASS');
    assert.equal(await judge('Synthetic contrast [%]', '2.9'), 'ACTION');
    assert.equal(await judge('Synthetic contrast [%]', '1.2'), 'PASS');

    // The backend records the same verdicts.
    const statuses = await p.evaluate(async (m) => {
      const run = await api('POST', `/api/assignments/${m.schedule}/runs`, { qa_date: today(),
        results: [{ test_id: m.ids['Synthetic resolution [lp/mm]'], value: '2.4' }, { test_id: m.ids['Synthetic contrast [%]'], value: '1.2' }] });
      return (await api('GET', `/api/runs/${run.id}`)).results.map((r) => [r.name, r.status]);
    }, made);
    assert.deepEqual(statuses, [['Synthetic resolution [lp/mm]', 'fail'], ['Synthetic contrast [%]', 'pass']]);

    // Setup QA's test form: the rule is a choice of "Limits are", not text in the Instructions box.
    await p.evaluate((list) => { location.hash = `#/queues/${list}`; }, made.list); await p.waitForSelector('.editor-row, tr'); await p.waitForTimeout(500);
    await p.getByRole('button', { name: 'Edit test: Synthetic resolution [lp/mm]', exact: true }).click();
    const dialog = p.locator('dialog[open]');
    await dialog.waitFor();
    assert.equal(await dialog.locator('select[name=tol_mode]').inputValue(), 'at-least');
    assert.equal(await dialog.locator('textarea[name=description]').inputValue(), 'Synthetic phantom.');
    await dialog.locator('select[name=tol_mode]').selectOption('at-most');
    await dialog.locator('button[type=submit]').click();
    await dialog.waitFor({ state: 'detached' });
    const saved = await p.evaluate((id) => api('GET', '/api/tests').then((all) => all.find((t) => t.id === id)), made.ids['Synthetic resolution [lp/mm]']);
    assert.deepEqual([saved.description, saved.tol_mode], ['Synthetic phantom. [rule: at-most]', 'absolute']);
    assert.deepEqual(errors, []);
    console.log('One-sided limits: "≥ 2.5" / "≤ 2.8" under Action ±, PASS or ACTION from the number alone on the form and in the saved run, chosen in Setup QA\'s test form.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
