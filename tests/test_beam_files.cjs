// XRV-124 workbooks and Zebra CSVs on the proton monthly form (Brook, 2026-11-30: "we need to be able to load in the XRV
// excel files and Zebra csvs to import in"; "just tell us pass fail and then allow expansion, just like the daily").
// Synthetic files only, made here in the layout of the real exports (never a real export):
//  1. the readers (QABeamFiles in app.js): an XRV beam's value is its 3D distance from the target isocenter, an angle's the
//     largest of its beams' (beams within 3° are one angle, across 0° too), the workbook's largest over every beam; a
//     Zebra curve's R90 is where it falls to 90 % beyond its peak (a parabola through the highest channel and its
//     neighbours, linear between channels); each curve's energy is guessed in order, each energy once, from the
//     baselines, else the last results, else a rough range from the energy;
//  2. on the form (the browser build, GTR1's proton monthly list): the imports sit under their sections' titles; the XRV
//     workbook fills the six angles and the largest, the tables start closed with their verdict, and an angle the list
//     lacks is named; the Zebra files' energies are checked in a window before anything is filled (two files on one
//     energy are refused), then their R90s fill those energies.
// Serve docs locally (port 8791), then run with Playwright available in NODE_PATH: node tests/test_beam_files.cjs
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
global.XLSX = require('../portal/static/xlsx.full.min.js');
const source = fs.readFileSync(path.join(__dirname, '../portal/static/app.js'), 'utf8');
const from = source.indexOf('const QABeamFiles = (() => {'), to = source.indexOf('// end of QABeamFiles');
assert.ok(from > 0 && to > from, 'QABeamFiles in app.js');
const QABeamFiles = new Function(`${source.slice(from, to)}\nreturn QABeamFiles;`)();

// A synthetic BeamWorks Isocenter Macro workbook: the target under "Target Isocenter Location" on Summary (J5, X Y Z in
// J6:L6, the values in J7:L7) and a row per beam on All Beams, as the macro writes them.
function xrvWorkbook(target, beams) {
  const wb = XLSX.utils.book_new(), summary = [];
  summary[0] = ['XRV Beam Statistical Data'];
  summary[4] = [];
  summary[4][1] = 'Isofocus Beam Summary'; summary[4][9] = 'Target Isocenter Location';
  summary[5] = []; summary[5][9] = 'X'; summary[5][10] = 'Y'; summary[5][11] = 'Z';
  summary[6] = []; [summary[6][9], summary[6][10], summary[6][11]] = target;
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');
  const rows = [[1, 'XRV beam path unknown because 0 beam spots were detected.'],
    ...beams.map((b, i) => [i + 2, 'XRV Beam Data:', 'X1Y1Z1', 0, -69, 145, 'X2Y2Z2', 0, 69, 145, 'XYZTP', b.x, b.y, b.z, 90, 90,
      ' ZT', 167, ' Width', 11, ' Gray', 100, ' RWidth', 11, ' 2DWidth', 11, ' ExitGray', 90, ' EntryShift', 0, ' ExitShift', 0, ' GantryAngle', b.g])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'All Beams');
  return wb;
}
// A synthetic Zebra CSV: 180 channels 1.865 mm apart; a peak at channel k (equal neighbours, so the parabola's top is the
// channel's own value), falling through 90 % a fraction f of the way from channel k+1 to k+2. Its R90 is then exact.
function zebraCsv(n, k, f) {
  const depth = Array.from({ length: 180 }, (_, i) => 1.905 + 1.865 * i);
  const curve = depth.map((_, i) => (i < k - 1 ? 5000 + 20 * i : i === k - 1 || i === k + 1 ? 9500 : i === k ? 10000 : i === k + 2 ? 9500 - 500 / f : 40));
  const text = [`Measurement: #${n}`, `Date: 2026-11-12T19:15:${String(10 + n).padStart(2, '0')}.1234567-05:00`, 'MLIC serial number: SYNTHETIC', 'Comments: ',
    'Background compensation applied: yes', 'Uniformity calibration applied: yes', 'Channel count (active): 180', '', 'Curves: 1', 'Curve depth: [mm]',
    depth.map((d) => d.toFixed(3)).join(';'), 'Curve gains: [counts]', curve.map((v) => v.toFixed(3)).join(';'), '', 'Samples: 1', curve.map(() => '1.000').join(';')].join('\r\n');
  return { text, r90: depth[k + 1] + f * 1.865 };
}

// 1. The readers.
const target = [0, 0, 145.8], at = (g, d) => ({ g, x: d, y: 0, z: 145.8 });
const beams = [at(0.2, 0.5), at(359.7, 0.8), at(60, 0.3), at(120.1, 1.7), at(179.6, 0.9), at(180.4, 1.1), at(240, 0.2), at(300, 0.4), at(90, 0.6),
  { g: 0, x: 0.3, y: 0.4, z: 145.8 + 1.2 }];                                    // √(0.3² + 0.4² + 1.2²) = 1.3: all three axes count
const read = QABeamFiles.xrv(xrvWorkbook(target, beams));
assert.equal(read.beams, beams.length, 'every beam row, not the rows with no beam');
assert.deepEqual(read.angles.map((a) => [a.angle, a.beams, Math.round(a.max * 1000) / 1000]),
  [[0, 3, 1.3], [60, 1, 0.3], [90, 1, 0.6], [120, 1, 1.7], [180, 2, 1.1], [240, 1, 0.2], [300, 1, 0.4]], 'the largest per angle; 359.7° is 0°');
assert.equal(Math.round(read.max * 1000) / 1000, 1.7);
assert.throws(() => QABeamFiles.xrv(XLSX.utils.book_new()), /not an XRV Isocenter Macro workbook/);
const two = QABeamFiles.xrv([xrvWorkbook(target, [at(330, 0.4)]), xrvWorkbook([1, 0, 145.8], [at(0, 0)])]);   // one workbook per energy, each against its own target
assert.deepEqual(two.angles.map((a) => [a.angle, Math.round(a.max * 1000) / 1000]), [[0, 1], [330, 0.4]]);

const files = [zebraCsv(1, 136, 0.4), zebraCsv(2, 81, 0.7), zebraCsv(3, 38, 0.25)];
const curves = files.map((z, i) => QABeamFiles.zebra(z.text, `synthetic_${i + 1}.csv`));
curves.forEach((c, i) => assert.ok(Math.abs(c.r90 - files[i].r90) < 1e-4, `R90 ${c.r90} = ${files[i].r90}`));
assert.deepEqual(curves.map((c) => [c.measurement, c.date]), [['#1', '2026-11-12'], ['#2', '2026-11-12'], ['#3', '2026-11-12']]);
assert.throws(() => QABeamFiles.zebra('Measurement: #1\nDate: 2026-11-12', 'notes.csv'), /notes\.csv is not a Zebra CSV export/);
const energies = (values = {}) => [70, 100, 150, 200, 225].map((energy) => ({ energy, expected: values[energy]?.[0] ?? null, last: values[energy]?.[1] ?? null }));
const guess = (list) => QABeamFiles.zebraEnergies(curves, list).map((g) => g && `${g.energy}:${g.from}`);
assert.deepEqual(guess(energies()), ['200:estimate', '150:estimate', '100:estimate'], 'a rough range from the energy, deepest the highest');
assert.deepEqual(guess(energies({ 225: [files[0].r90, null], 150: [null, files[1].r90], 70: [files[2].r90, null] })), ['225:baseline', '150:last', '70:baseline'],
  'a baseline, else the last result, beats the estimate');
assert.deepEqual(guess(energies({ 225: [files[1].r90, null] })), ['200:estimate', '150:estimate', '100:estimate'],
  'in order: a shallower curve never takes a higher energy than a deeper one, whatever its nearest baseline');
assert.deepEqual(QABeamFiles.zebraEnergies(curves, energies().slice(0, 2)), [null, null, null], 'more curves than energies: the person chooses');

// 2. On the form.
const { chromium } = require('playwright');
const base = process.env.PORTAL_TEST_URL || 'http://127.0.0.1:8791/';
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gatorqa-beam-'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const xlsm = path.join(dir, 'XRV_synthetic.xlsx');
    fs.writeFileSync(xlsm, XLSX.write(xrvWorkbook(target, beams), { type: 'buffer', bookType: 'xlsx' }));
    const csvs = files.map((z, i) => { const f = path.join(dir, `synthetic_Zebra_${i + 1}.csv`); fs.writeFileSync(f, z.text); return f; });
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base);
    await p.locator('[name=username]').fill('Admin'); await p.locator('[name=password]').fill('Admin'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('.dashboard-count');
    const monthly = await p.evaluate(async () => { const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id;
      return (await api('GET', '/api/assignments')).find((x) => x.machine_id === gtr1 && /Monthly QA template – Proton/.test(x.queue_name)).id; });
    await p.evaluate((h) => { location.hash = h; }, `#/perform/${monthly}`); await p.waitForSelector('.measure-table'); await p.waitForTimeout(400);
    const field = (name) => p.getByLabel(name, { exact: true });
    const block = (title) => p.locator('.measure-block', { has: p.locator('.measure-title strong', { hasText: title }) });
    const xrvCard = p.locator('.qa-import', { has: p.locator('strong', { hasText: /^Import XRV Workbook$/ }) });
    const zebraCard = p.locator('.qa-import', { has: p.locator('strong', { hasText: /^Import Zebra Files$/ }) });

    // Each import under its section's title; the fields it fills are not typed.
    for (const [card, title] of [[xrvCard, 'XRV ISO difference [mm]'], [zebraCard, 'Range R90 (Zebra) [mm]']]) {
      assert.equal(await card.count(), 1);
      assert.equal(await card.evaluate((c) => c.previousElementSibling?.tagName), 'SUMMARY', 'first in its section');
      assert.equal(await card.evaluate((c, t) => [...c.closest('details.section').querySelectorAll('.measure-title strong')].some((s) => s.textContent === t), title), true);
      assert.equal(await block(title).evaluate((b) => b.classList.contains('measure-closed')), true, 'its table starts closed');
    }
    for (const name of ['XRV ISO difference — G240 [mm]', 'XRV — max over all angles [mm]', 'Range R90 (Zebra) – 150 MeV [mm]'])
      assert.equal(await field(name).getAttribute('readonly'), '', `${name} comes from its file`);

    // The XRV workbook: six angles and the largest; G090 is in the file but not on the list.
    await xrvCard.locator('input[type=file]').setInputFiles(xlsm);
    await p.waitForFunction(() => /XRV imported/.test(document.querySelector('.qa-import [role=status]')?.textContent || ''));
    const values = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('input.result-input[aria-label^="XRV"]')].map((i) => [i.getAttribute('aria-label'), i.value])));
    assert.deepEqual(values, { 'XRV ISO difference — G000 [mm]': '1.3', 'XRV ISO difference — G060 [mm]': '0.3', 'XRV ISO difference — G120 [mm]': '1.7',
      'XRV ISO difference — G180 [mm]': '1.1', 'XRV ISO difference — G240 [mm]': '0.2', 'XRV ISO difference — G300 [mm]': '0.4', 'XRV — max over all angles [mm]': '1.7' });
    assert.match(await xrvCard.textContent(), /XRV_synthetic\.xlsx.*10 beams · 7 angles · 7 values filled.*Not on this list: G090/);
    const xrv = block('XRV ISO difference [mm]');
    assert.equal(await xrv.evaluate((b) => b.classList.contains('measure-closed')), true, 'still closed: nothing opens by itself');
    assert.match(await xrv.locator('.measure-summary').textContent(), /WARNING/, 'its worst verdict without opening it (G120, 1.7 mm)');
    assert.equal(await field('XRV ISO difference — G120 [mm]').getAttribute('title'), 'One beam at G120');

    // The Zebra files: their energies are checked first; two on one energy are refused.
    await zebraCard.locator('input[type=file]').setInputFiles(csvs);
    const dialog = p.locator('dialog[open]');
    await dialog.waitFor();
    assert.equal(await dialog.locator('h2').textContent(), 'Check the Zebra Energies');
    assert.match(await dialog.textContent(), /Energies guessed from each curve's R90 \(a rough estimate\)\. Check each one\./);
    const pick = (i) => dialog.locator(`select[name=energy-${i}]`);
    assert.deepEqual([await pick(0).inputValue(), await pick(1).inputValue(), await pick(2).inputValue()], ['200', '150', '100']);
    assert.deepEqual(await dialog.locator('tbody td.num').allTextContents(), files.map((z) => `${z.r90.toFixed(2)} mm`));
    await pick(1).selectOption('200');
    await dialog.getByRole('button', { name: 'Fill' }).click();
    assert.equal(await dialog.locator('.error').textContent(), 'Two files are set to 200 MeV.');
    assert.equal(await field('Range R90 (Zebra) – 200 MeV [mm]').inputValue(), '', 'nothing filled yet');
    await pick(1).selectOption('150');
    await dialog.getByRole('button', { name: 'Fill' }).click();
    await dialog.waitFor({ state: 'detached' });
    for (const [energy, z] of [[200, files[0]], [150, files[1]], [100, files[2]]])
      assert.equal(await field(`Range R90 (Zebra) – ${energy} MeV [mm]`).inputValue(), String(Math.round(z.r90 * 100) / 100));
    assert.match(await zebraCard.textContent(), /Zebra imported.*synthetic_Zebra_1\.csv.*3 curves · 3 energies filled/);
    assert.equal(await field('Range R90 (Zebra) – 200 MeV [mm]').getAttribute('title'), 'R90 from synthetic_Zebra_1.csv (#1)');
    assert.equal(await block('Range R90 (Zebra) [mm]').evaluate((b) => b.classList.contains('measure-closed')), true);
    assert.deepEqual(errors, []);
    console.log('XRV and Zebra files: the readers (3D distance, largest per angle, R90 from the curve, energies guessed in order) and the monthly form\'s imports (under their sections, closed tables with their verdict, energies checked before filling).');
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
