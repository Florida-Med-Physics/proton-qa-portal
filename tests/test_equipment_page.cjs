// Browser regression for Setup QA's Equipment page (Brook, 2026-11-25: "Put in equipment inventory", "Chamber
// selection", "Ndw … aren't editable"), on the browser build (docs/, the seeded lists, synthetic devices and values
// only, a fresh isolated browser context):
//  - the page lists the chambers and electrometers the QA lists choose from, a row per device and a column per quantity
//    a device fills, read from the lists' own tests (to begin with the sample placeholders of the PBS daily, Eyeline
//    daily and proton monthly lists: the monthly list's N_Dw, k_Q, k_s, k_pol are connected in the seed, with no value);
//  - a chamber's N_Dw is the daily lists' chamber calibration factor (Brook, 2026-12-03: "the Ndw is the same thing as
//    the calibration factor"): one column, typed once in cGy/nC, written to the daily lists in Gy/C (× 10⁷); the
//    electrometer's calibration factor of both daily lists is one column too; lists that hold different values for a
//    device show "differs" and keep their own until one value is typed;
//  - Connect a QA List makes a list's test that names the chamber a choice from the page and fills the ticked tests
//    from the chamber chosen (a synthetic list made here: the seeded lists that name a chamber are connected already);
//  - a device added, renamed or removed, and a value typed, are saved to every list of that kind; names must be unique;
//  - on the QA form the chamber is chosen, never pre-filled, and its values are filled and cannot be typed over; the
//    dose follows them.
// Serve docs locally (port 8791), then run with Playwright available in NODE_PATH: node tests/test_equipment_page.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.PORTAL_TEST_URL || 'http://127.0.0.1:8791/';
const shots = process.env.EQUIPMENT_SHOTS || '';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base);
    await p.locator('[name=username]').fill('Admin'); await p.locator('[name=password]').fill('Admin'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('.dashboard-count');
    const open = async (hash, ready) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForSelector(ready); await p.waitForTimeout(400); };
    const card = (name) => p.locator(`section.equipment-card[aria-label="${name}"]`);
    const names = (c) => c.locator('tbody tr td:first-child input').evaluateAll((list) => list.map((i) => i.value));
    const heads = (c) => c.locator('thead tr:last-child th').allTextContents();
    const fills = (c, head) => c.locator('thead th', { hasText: head }).first().getAttribute('title');
    // What each list's test holds for a device (the lookups saved in the lists themselves).
    const held = (device) => p.evaluate(async (device) => Object.fromEntries((await api('GET', '/api/tests'))
      .filter((t) => /Chamber Cal\. Factor|^N_Dw/.test(t.name)).map((t) => [t.name, (JSON.parse(decodeURIComponent(/\[derived: ([^\]]+)\]/.exec(t.description)[1])).values.find((v) => v.choice === device) || {}).value ?? null])), device);
    const saved = async (c) => { await c.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForSelector('.equipment-card'); await p.waitForTimeout(500); };
    // A synthetic list to connect from the page (step 2), made through the app's own API and scheduled on GTR1: a
    // chamber it still types, a typed number before it and two after it, a calculated one, and one in another category.
    const synthetic = await p.evaluate(async () => {
      const name = 'Synthetic equipment list', category = 'Synthetic conditions', list = (await api('POST', '/api/queues', { name, items: [] })).id, items = [];
      for (const t of [{ name: 'Synthetic temperature [°C]', type: 'numeric', unit: '°C' }, { name: 'Synthetic chamber used', type: 'text' },
        { name: 'Synthetic coefficient [cGy/nC]', type: 'numeric', unit: 'cGy/nC' }, { name: 'Synthetic factor', type: 'numeric' },
        { name: 'Synthetic product [cGy/nC]', type: 'derived', unit: 'cGy/nC', derived: { inputs: [{ name: 'Synthetic coefficient [cGy/nC]', category }, { name: 'Synthetic factor', category }], formula: 'A*B' } },
        { name: 'Synthetic reading [nC]', type: 'numeric', unit: 'nC', category: 'Synthetic output' }])
        items.push({ test_id: (await api('POST', '/api/tests', { category, ...t, owner_queue_id: list })).id });
      await api('PUT', `/api/queues/${list}`, { name, items });
      const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id;
      return { name, schedule: (await api('POST', '/api/assignments', { machine_id: gtr1, queue_id: list, frequency: 'asneeded', weekdays: [0, 1, 2, 3, 4] })).id };
    });

    // 1. Setup QA links to it; it shows what the lists already hold: the sample chambers and electrometers of the three
    // seeded lists that choose one (PBS daily, Eyeline daily, proton monthly), a column per quantity: the daily lists'
    // chamber calibration factor is the monthly list's N_Dw. The monthly list's four constants are there from the
    // start, connected in the seed with no value.
    // (A list that still types its chamber, as the synthetic one does, is not on the page.)
    // (Equipment is a button at the bottom of Setup QA, beside Manage machines: Brook, 2026-11-30, "I liked the equipment
    // button being at the bottom next to manage machiens".)
    await open('#/setup', '.section-head');
    assert.equal(await p.locator('details.setup-equipment').count(), 0, 'no Equipment section on Setup QA');
    const more = p.locator('p.row', { has: p.getByRole('link', { name: 'Manage machines', exact: true }) });
    assert.deepEqual((await more.locator('a').allTextContents()).slice(0, 2), ['Equipment', 'Manage machines'], 'beside Manage machines');
    await more.getByRole('link', { name: 'Equipment', exact: true }).click();
    await p.waitForSelector('.equipment-card'); await p.waitForTimeout(400);
    assert.equal(await p.locator('h1').textContent(), 'Equipment');
    const chambers = card('Chambers'), electrometers = card('Electrometers');
    assert.deepEqual(await names(chambers), ['SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder']);
    const before = await heads(chambers);
    assert.deepEqual(before, ['Chamber', 'N_Dw [cGy/nC]', 'k_Q', 'k_s', 'k_pol', ''], 'one column per quantity: N_Dw is the daily lists\' calibration factor too');
    assert.equal(await fills(chambers, 'N_Dw'), 'PBS DailyQA Template - Sphinx: Chamber Cal. Factor(Proton), Gy/C (× 10⁷)\nEyeline Daily QA template: Chamber Cal. Factor [Gy/C] (× 10⁷)\nMonthly QA template – Proton gantry (TG-224): N_Dw [cGy/nC]', 'the lists it fills, on hover');
    assert.match(await chambers.textContent(), /Sample devices and placeholder values\. Replace them with your own\./);
    assert.match(await chambers.textContent(), /Chosen on: .*PBS DailyQA Template - Sphinx: Chamber/);
    assert.match(await chambers.textContent(), /Chosen on: .*Eyeline Daily QA template: Chamber/);
    assert.match(await chambers.textContent(), /Chosen on: .*Monthly QA template – Proton gantry \(TG-224\): Chamber \(model \/ serial\)/);
    const cell = (c, device, test) => c.getByLabel(`${device}: ${test}`, { exact: true });
    for (const device of ['SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder']) for (const test of ['k_Q', 'k_s', 'k_pol'])
      assert.equal(await cell(chambers, device, test).inputValue(), '', `no value is made up in the seed (${device}: ${test})`);
    // The daily lists' sample factors (10⁸ and 2 × 10⁸ Gy/C) in cGy/nC; the monthly list holds none yet, so Save is ready
    // to bring it level, as it is for lists that do not offer the same devices.
    assert.deepEqual([await cell(chambers, 'SAMPLE chamber A — placeholder', 'N_Dw [cGy/nC]').inputValue(), await cell(chambers, 'SAMPLE chamber B — placeholder', 'N_Dw [cGy/nC]').inputValue()], ['10', '20']);
    assert.equal(await chambers.getByRole('button', { name: 'Save', exact: true }).isDisabled(), false, 'the monthly list\'s N_Dw is not level yet');
    assert.deepEqual(await names(electrometers), ['SAMPLE electrometer A — placeholder', 'SAMPLE electrometer B — placeholder']);
    assert.deepEqual(await heads(electrometers), ['Electrometer', 'Electrometer Calibration Factor', ''], 'the calibration factor of both daily lists is one column');
    assert.equal(await electrometers.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true, 'both daily lists hold the same: nothing to save');

    // 2. Connect a QA list: its test that names the chamber becomes the choice, the ticked tests are filled from it.
    // (The seeded lists that name a chamber are connected in the seed, the proton monthly list too: the synthetic one.)
    await chambers.getByRole('button', { name: 'Connect a QA List…' }).click();
    const dialog = p.locator('dialog[open]');
    await dialog.getByLabel('QA list').selectOption({ label: synthetic.name });
    await p.waitForFunction(() => !document.querySelector('dialog[open] select[name=selection]').disabled);
    await dialog.getByLabel('Test that names the chamber').selectOption({ label: 'Synthetic chamber used' });
    assert.deepEqual(await dialog.locator('.equipment-filled label').allTextContents(), ['Synthetic coefficient [cGy/nC]', 'Synthetic factor'], 'the typed numbers after it in its category: not the one before it, the calculated one, or another category\'s');
    for (const name of ['Synthetic coefficient [cGy/nC]', 'Synthetic factor']) await dialog.getByLabel(name, { exact: true }).check();
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
    await dialog.waitFor({ state: 'detached' }); await p.waitForSelector('.equipment-card'); await p.waitForTimeout(500);
    assert.deepEqual(await heads(chambers), [...before.slice(0, -1), 'Synthetic coefficient [cGy/nC]', 'Synthetic factor', '']);
    assert.equal(await fills(chambers, 'Synthetic coefficient'), 'Synthetic equipment list: Synthetic coefficient [cGy/nC]', 'a test of another name keeps a column of its own');
    assert.match(await chambers.textContent(), /Chosen on: .*Synthetic equipment list: Synthetic chamber used/);
    assert.equal(await cell(chambers, 'SAMPLE chamber A — placeholder', 'Synthetic coefficient [cGy/nC]').inputValue(), '', 'no value is made up for a connected test');
    assert.equal(await cell(chambers, 'SAMPLE chamber A — placeholder', 'N_Dw [cGy/nC]').inputValue(), '10');

    // 3. A chamber is added once, for every list; its values are typed here. Names must be given and unique.
    await chambers.getByRole('button', { name: '＋ Chamber' }).click();
    assert.equal(await chambers.locator('tbody tr').count(), 3);
    await chambers.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal(await chambers.locator('[role=status]').textContent(), 'Give every device a name.');
    await chambers.getByLabel('Chamber 3: name').fill('SAMPLE chamber A — placeholder');
    await chambers.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal(await chambers.locator('[role=status]').textContent(), 'Two devices have the same name.');
    await chambers.getByLabel('Chamber 3: name').fill('SYNTHETIC chamber C');
    for (const [test, value] of [['N_Dw [cGy/nC]', '5'], ['k_Q', '1.02'], ['k_s', '1.003'], ['k_pol', '0.999'], ['Synthetic coefficient [cGy/nC]', '7'], ['Synthetic factor', '1.01']])
      await chambers.locator('tbody tr').nth(2).locator(`input[aria-label$=": ${test}"]`).fill(value);
    if (shots) await p.screenshot({ path: `${shots}/equipment-1600.png` });
    await saved(chambers);
    assert.deepEqual(await names(chambers), ['SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder', 'SYNTHETIC chamber C']);
    assert.equal(await cell(chambers, 'SYNTHETIC chamber C', 'k_Q').inputValue(), '1.02');
    assert.equal(await cell(chambers, 'SAMPLE chamber A — placeholder', 'k_Q').inputValue(), '', 'a value not given stays blank');
    // N_Dw typed once is every list's: in Gy/C on the daily lists. The monthly list now holds the samples' value too.
    assert.deepEqual(await held('SYNTHETIC chamber C'), { 'Chamber Cal. Factor(Proton), Gy/C': 50000000, 'Chamber Cal. Factor [Gy/C]': 50000000, 'N_Dw [cGy/nC]': 5 });
    assert.deepEqual(await held('SAMPLE chamber A — placeholder'), { 'Chamber Cal. Factor(Proton), Gy/C': 100000000, 'Chamber Cal. Factor [Gy/C]': 100000000, 'N_Dw [cGy/nC]': 10 });
    const offered = () => p.evaluate(async () => (await api('GET', '/api/tests')).filter((t) => /\[device: chamber\]/.test(t.description)).map((t) => [t.name, JSON.parse(decodeURIComponent(/\[choices: ([^\]]+)\]/.exec(t.description)[1]))]));
    const choices = await offered();
    assert.deepEqual(choices.map(([name]) => name).sort(), ['Chamber', 'Chamber', 'Chamber (model / serial)', 'Synthetic chamber used'], 'four lists choose a chamber now');
    for (const [name, list] of choices) assert.deepEqual(list, ['SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder', 'SYNTHETIC chamber C'], `${name} offers it`);

    // 4. On the monthly form the chamber is chosen (nothing pre-filled) and fills its four constants, which cannot be typed.
    const monthly = await p.evaluate(async () => { const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id; return (await api('GET', '/api/assignments')).find((x) => x.machine_id === gtr1 && /Monthly QA template – Proton/.test(x.queue_name)).id; });
    await open(`#/perform/${monthly}`, '.measure-table');
    const field = (name) => p.getByLabel(name, { exact: true });
    const chamber = field('Chamber (model / serial)');
    assert.equal(await chamber.evaluate((n) => n.tagName), 'SELECT');
    assert.equal(await chamber.inputValue(), '', 'no chamber is chosen for you');
    assert.deepEqual(await chamber.locator('option').allTextContents(), ['Choose…', 'SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder', 'SYNTHETIC chamber C']);
    for (const name of ['N_Dw [cGy/nC]', 'k_Q', 'k_s', 'k_pol']) { assert.equal(await field(name).getAttribute('readonly'), '', `${name} is not typed`); assert.equal(await field(name).inputValue(), ''); }
    await chamber.selectOption('SYNTHETIC chamber C'); await p.waitForTimeout(300);
    assert.deepEqual(await Promise.all(['N_Dw [cGy/nC]', 'k_Q', 'k_s', 'k_pol'].map((name) => field(name).evaluate((n) => Number(n.dataset.derivedValue)))), [5, 1.02, 1.003, 0.999]);
    assert.deepEqual(await Promise.all(['N_Dw [cGy/nC]', 'k_Q', 'k_s', 'k_pol'].map((name) => field(name).inputValue())), ['5', '1.02', '1.003', '0.999'], 'a device\'s value reads as it was typed, not rounded to three figures');
    const box = await chamber.boundingBox();
    assert.ok(box.width >= 200, `the chamber's name has room (${Math.round(box.width)} px)`);
    for (const [name, value] of [['Chamber temperature [°C]', '22'], ['Air pressure [hPa]', '1013.25'], ['Output G0 – 70 MeV – charge [nC]', '30']]) { await field(name).fill(value); await field(name).blur(); }
    await p.waitForTimeout(300);
    assert.equal(await field('Temp. & Press. Correction kTP').inputValue(), '1.00', 'a calculated value keeps three figures');
    const dose = Number(await field('Output G0 – 70 MeV – dose [cGy]').evaluate((n) => n.dataset.derivedValue));
    assert.ok(Math.abs(dose - 30 * 5 * 1.02 * 1.003 * 0.999) < 1e-9, `dose ${dose}`);
    await chamber.selectOption('SAMPLE chamber A — placeholder'); await p.waitForTimeout(300);
    assert.equal(await field('N_Dw [cGy/nC]').inputValue(), '10', 'its N_Dw: the daily lists\' sample factor, now the monthly list\'s too');
    assert.equal(await field('k_Q').inputValue(), '', 'a chamber with no value leaves its tests blank');
    assert.equal(await field('Output G0 – 70 MeV – dose [cGy]').inputValue(), '', 'and the dose with them');
    if (shots) { await chamber.selectOption('SYNTHETIC chamber C'); await p.waitForTimeout(300); await p.locator('details.section').first().screenshot({ path: `${shots}/monthly-chamber-1600.png` }); }
    // The list connected from the page chooses its chamber the same way: the ticked tests are filled, never typed, and
    // what is calculated from them follows.
    await open(`#/perform/${synthetic.schedule}`, '.measure-table');
    const used = field('Synthetic chamber used');
    assert.equal(await used.evaluate((n) => n.tagName), 'SELECT');
    assert.equal(await used.inputValue(), '', 'no chamber is chosen for you');
    assert.deepEqual(await used.locator('option').allTextContents(), ['Choose…', 'SAMPLE chamber A — placeholder', 'SAMPLE chamber B — placeholder', 'SYNTHETIC chamber C']);
    for (const name of ['Synthetic coefficient [cGy/nC]', 'Synthetic factor']) { assert.equal(await field(name).getAttribute('readonly'), '', `${name} is not typed`); assert.equal(await field(name).inputValue(), ''); }
    assert.equal(await field('Synthetic temperature [°C]').getAttribute('readonly'), null, 'a test that was not ticked is still typed');
    await used.selectOption('SYNTHETIC chamber C'); await p.waitForTimeout(300);
    assert.deepEqual(await Promise.all(['Synthetic coefficient [cGy/nC]', 'Synthetic factor'].map((name) => field(name).inputValue())), ['7', '1.01']);
    const product = Number(await field('Synthetic product [cGy/nC]').evaluate((n) => n.dataset.derivedValue));
    assert.ok(Math.abs(product - 7 * 1.01) < 1e-9, `product ${product}`);
    await p.getByRole('button', { name: 'Discard', exact: true }).click().catch(() => {});
    const leave = p.locator('dialog[open]'); if (await leave.count()) await leave.getByRole('button', { name: /Discard|Leave|Yes/ }).first().click().catch(() => {});

    // 5. Renamed or removed here, a device is renamed or removed in every list.
    await open('#/equipment', '.equipment-card');
    await chambers.getByLabel('Chamber 3: name').fill('SYNTHETIC chamber C2');
    await saved(chambers);
    await chambers.getByRole('button', { name: 'Remove SAMPLE chamber B — placeholder' }).click();
    await saved(chambers);
    assert.deepEqual(await names(chambers), ['SAMPLE chamber A — placeholder', 'SYNTHETIC chamber C2']);
    assert.equal(await cell(chambers, 'SYNTHETIC chamber C2', 'N_Dw [cGy/nC]').inputValue(), '5', 'a renamed device keeps its values');
    for (const [name, list] of await offered()) assert.deepEqual(list, ['SAMPLE chamber A — placeholder', 'SYNTHETIC chamber C2'], `${name} follows`);
    assert.deepEqual(await names(electrometers), ['SAMPLE electrometer A — placeholder', 'SAMPLE electrometer B — placeholder'], 'the other kind is untouched');

    // 6. The PBS daily form still chooses its chamber and takes its factor from it.
    const daily = await p.evaluate(async () => { const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id; return (await api('GET', '/api/assignments')).find((x) => x.machine_id === gtr1 && /PBS DailyQA/.test(x.queue_name)).id; });
    await open(`#/perform/${daily}`, '.measure-table');
    assert.deepEqual(await field('Chamber').locator('option').allTextContents(), ['Choose…', 'SAMPLE chamber A — placeholder', 'SYNTHETIC chamber C2']);
    await field('Chamber').selectOption('SAMPLE chamber A — placeholder'); await p.waitForTimeout(300);
    assert.equal(Number(await field('Chamber Cal. Factor(Proton), Gy/C').evaluate((n) => n.dataset.derivedValue)), 100000000);
    await field('Chamber').selectOption('SYNTHETIC chamber C2'); await p.waitForTimeout(300);
    assert.equal(Number(await field('Chamber Cal. Factor(Proton), Gy/C').evaluate((n) => n.dataset.derivedValue)), 50000000, 'the N_Dw typed on the Equipment page, in Gy/C');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    // 7. Lists that hold different values for a device (the Eyeline list's factor changed by itself): its N_Dw box is
    // empty, says "differs" and names each list's value on hover; saving something else leaves each list's own; a value
    // typed there is every list's.
    await p.evaluate(async () => {
      const t = (await api('GET', '/api/tests')).find((x) => x.name === 'Chamber Cal. Factor [Gy/C]'), rule = JSON.parse(decodeURIComponent(/\[derived: ([^\]]+)\]/.exec(t.description)[1]));
      await api('PUT', `/api/tests/${t.id}`, { ...testAsSaved(t), type: 'derived', derived: { kind: 'lookup', inputs: rule.inputs, values: rule.values.map((v) => (v.choice === 'SAMPLE chamber A — placeholder' ? { ...v, value: 300000000 } : v)) } });
    });
    await open('#/equipment', '.equipment-card');
    const ndwA = cell(chambers, 'SAMPLE chamber A — placeholder', 'N_Dw [cGy/nC]');
    assert.deepEqual([await ndwA.inputValue(), await ndwA.getAttribute('placeholder')], ['', 'differs']);
    assert.match(await ndwA.getAttribute('title'), /PBS DailyQA Template - Sphinx: 100000000 Gy\/C · Eyeline Daily QA template: 300000000 Gy\/C · Monthly QA template – Proton gantry \(TG-224\): 10 cGy\/nC/);
    await cell(chambers, 'SAMPLE chamber A — placeholder', 'k_Q').fill('1.01');
    await saved(chambers);
    assert.deepEqual(await held('SAMPLE chamber A — placeholder'), { 'Chamber Cal. Factor(Proton), Gy/C': 100000000, 'Chamber Cal. Factor [Gy/C]': 300000000, 'N_Dw [cGy/nC]': 10 }, 'each list keeps its own');
    await cell(chambers, 'SAMPLE chamber A — placeholder', 'N_Dw [cGy/nC]').fill('12');
    await saved(chambers);
    assert.deepEqual(await held('SAMPLE chamber A — placeholder'), { 'Chamber Cal. Factor(Proton), Gy/C': 120000000, 'Chamber Cal. Factor [Gy/C]': 120000000, 'N_Dw [cGy/nC]': 12 });
    assert.equal(await cell(chambers, 'SAMPLE chamber A — placeholder', 'N_Dw [cGy/nC]').inputValue(), '12');

    // The Equipment page fits a computer's and a tablet's window; a phone scrolls its table inside its own frame.
    await open('#/equipment', '.equipment-card');
    for (const width of [1600, 1280, 1000, 390]) {
      await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(300);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `the page does not scroll sideways at ${width}`);
    }
    await p.setViewportSize({ width: 1600, height: 900 });
    // A nine-digit factor and a long device name show whole in their boxes at a laptop's width (no stepper arrows in the way).
    await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(300);
    const clipped = await chambers.locator('tbody input').evaluateAll((list) => list.filter((i) => i.value && i.scrollWidth > i.clientWidth + 1).map((i) => `${i.getAttribute('aria-label')} = ${i.value}`));
    assert.deepEqual(clipped, [], 'no value is cut off');
    assert.equal(await chambers.getByLabel('SAMPLE chamber A — placeholder: N_Dw [cGy/nC]', { exact: true }).inputValue(), '12');
    await p.setViewportSize({ width: 1600, height: 900 });
    assert.deepEqual(errors, []);
    console.log('Equipment: one list of chambers and electrometers read from the QA lists, a column per quantity (N_Dw typed once fills the daily lists\' calibration factor in Gy/C); lists that differ keep their own until a value is typed; a list is connected from the page; a device is added, renamed and removed for every list; the forms choose their chamber and are filled from it, never typed.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
