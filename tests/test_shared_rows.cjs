// Synthetic checks of "Same row as the test above" ([row: with above] in a test's directions): Setup QA's box adds and
// removes the tag and leaves the rest of the field byte for byte; the tag never shows as directions; numbering
// (blockNumbers) gives a joined test the number of the test above it and the next row the next number, and ignores the
// tag on the first test of a list or section, across categories and after an X/Y/Z block, and Setup QA offers the box
// only where it can join; the PDF report numbers alike; a calculation whose inputs share a row number keeps its letters;
// a list without the tag numbers and prints as before; which seed lists carry the tag, and their rows of several tests;
// the shared cell (the one cell of an X / Y / Z or a matrix row, over the table's shared columns: QA_SHARED_COLUMNS, now
// with Warning ± and Action ±) lays out each field as a row of its own (name and unit with its details button, input,
// result, baseline and limits, note). Tests on one row are a line of the table (lineRow, lineRun), drawn in one cell
// over the same columns: the QA form and a saved run are checked in a browser by tests/test_shared_rows_page.cjs.
// Run with node tests/test_shared_rows.cjs from the repository root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('portal/static/app.js', 'utf8');
const between = (from, to) => { const a = source.indexOf(from), b = source.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `${from} … ${to}`); return source.slice(a, b); };

// A small stand-in for the page's el(): enough to read tags, attributes and text.
function el(tag, props, ...kids) {
  const node = { tag, props: props || {}, kids: [] };
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) node.kids.push(kid);
  Object.defineProperty(node, 'text', { get() { return this.kids.map((k) => (typeof k === 'object' ? k.text : String(k))).join(''); } });
  return node;
}
const context = { el, Blob, QADerived: { read: (d) => { const m = /\[derived: ([^\]]+)\]/.exec(d || ''); return m ? JSON.parse(decodeURIComponent(m[1])) : null; } } };
vm.createContext(context);
for (const part of [between('const REVIEW_LABEL', 'function reviewChip('), between('function capitalize(', 'function decimalsOf('),
  between('// Directions are shown with the test', 'function infoDisclosure('), between('const QA_SHARED_COLUMNS', '\n'), between('function helpText(', 'function fitTextarea('),
  between('function sectionNumber(', 'function checkNumber('), between('function checkNumber(', 'function wireCalculations('), between('const AXIS_NAME', '// Rotations of one thing'),
  between('function qaReportPdf(', 'function downloadWorkbookBlob(')])
  vm.runInContext(part, context);
const { withRowMark, helpText, directionsParts, joinDirections, blockNumbers, sharedRows, sharedCell, qaReportPdf, derivedExplanation } = context;
const TAG = '[row: with above]';
const J = (x) => JSON.parse(JSON.stringify(x));   // answers from node:vm, compared as plain values

// 1. The tag round trip in Setup QA (the box), for the kinds of directions the seed lists carry.
const seed = JSON.parse(fs.readFileSync('portal/seed.json', 'utf8'));
const hdr = seed.templates.find((t) => t.name === 'Daily QA – HDR Flexitron').checks;
// (Of the seed lists two carry the tag, each on four rows: the PBS daily list in its Sphinx section, and the proton
// monthly list on its chamber with the four factors it fills and on three rows of its Mechanical section. The HDR
// list, used here, has none.)
assert.ok(!JSON.stringify(hdr).includes('[row:'), 'the seeded HDR list carries no row tag');
assert.deepEqual(seed.templates.filter((t) => JSON.stringify(t).includes('[row:')).map((t) => t.name), ['PBS DailyQA Template - Sphinx', 'Monthly QA template – Proton gantry (TG-224)', 'Monthly QA – Big Bore CT (TG-66)']);
// Their rows of several tests, as numbered: every tagged test joins the test above it (none is ignored).
const isDirection = vm.runInContext('isDirection', context);
const seedRows = (name) => {
  const list = seed.templates.find((t) => t.name === name).checks.map((c, i) => ({ ...c, test_id: i + 1 })), n = blockNumbers(list);
  assert.equal(n.joined.size, list.filter((c) => (c.description || '').includes(TAG)).length, `${name}: every tag joins`);
  return J(sharedRows(list.filter((c) => !isDirection(c)), n).filter((r) => r.length > 1).map((r) => [n.get(r[0].test_id), ...r.map((c) => c.name)]));
};
// (Equipment is its own section, 3, before Sphinx Measurements, 4: Brook, 2026-11-30.)
assert.deepEqual(seedRows('PBS DailyQA Template - Sphinx'), [['3.01', 'Chamber', 'Chamber Cal. Factor(Proton), Gy/C', 'Electrometer', 'Electrometer Calibration Factor', 'Overall Calibration Factor [Gy/C]'],
  ['4.01', '[MU] Delivered MU (Record in IC2)', 'Beam Irradiation Time [min:s]'],
  ['4.02', 'Daily output: Charge [nC]', 'Daily output: Dose [cGy]'],
  ['4.16', 'Isocenter Coincidence [X-ray vs. Proton Beam]: X offset [mm]', 'Isocenter Coincidence [X-ray vs. Proton Beam]: Y offset [mm]']]);
assert.deepEqual(seedRows('Monthly QA template – Proton gantry (TG-224)'), [['0.05', 'Chamber (model / serial)', 'N_Dw [cGy/nC]', 'k_Q', 'k_s', 'k_pol'],
  ['2.01', 'Couch translational accuracy — X (lateral) [mm]', 'Couch translational accuracy — Y (longitudinal) [mm]', 'Couch translational accuracy — Z (vertical) [mm]'],
  ['2.03', 'Couch pitch accuracy [deg]', 'Couch roll accuracy [deg]', 'Couch yaw accuracy [deg]'],
  ['2.12', 'Couch isocentricity — range of ΔX (max − min) [mm]', 'Couch isocentricity — range of ΔY (max − min) [mm]', 'Couch isocentricity — range of ΔZ (max − min) [mm]', 'Couch isocentricity — max radial displacement [mm]']]);
const samples = [...new Set(hdr.map((c) => c.description)), '', 'Plain directions', 'Line one\nline two', 'Source: only a source line', '  spaced  '];
for (const d of samples) {
  const on = withRowMark(d, true);
  assert.equal(on.split(TAG).length, 2, `one tag: ${JSON.stringify(d)}`);
  assert.equal(withRowMark(on, true), on, 'ticking twice adds nothing');
  assert.equal(withRowMark(on, false), d, `unticking gives the field back byte for byte: ${JSON.stringify(d)}`);
  assert.equal(withRowMark(d, false), d, 'unticking an untagged field changes nothing');
  // Hidden wherever directions are shown or edited, and kept when the directions are edited.
  assert.equal(helpText(on)?.text ?? null, helpText(d)?.text ?? null);
  assert.equal(helpText(on, { inline: true })?.text ?? null, helpText(d, { inline: true })?.text ?? null);
  assert.equal(directionsParts(on).text, directionsParts(d).text);
  assert.ok(J(directionsParts(on).tags).includes(TAG));
  assert.ok(joinDirections(directionsParts(on), 'Edited directions').includes(TAG));
  assert.equal(withRowMark(joinDirections(directionsParts(on), 'Edited directions'), false).includes(TAG), false);
}
// The tag goes before the Source lines, which the directions drop whole.
assert.equal(withRowMark('Template 1.06. [Section: HDR treatment-day QA] \nSource: 10-20-2026.pdf, check 6.', true),
  'Template 1.06. [Section: HDR treatment-day QA]  [row: with above]\nSource: 10-20-2026.pdf, check 6.');

// 2. Numbering: the HDR list as seeded, then with the three sets joined (rows 1.09, 1.10, 1.13, 1.14, 1.23, 1.24).
const items = hdr.map((c, i) => ({ ...c, test_id: i + 1 }));
const plain = blockNumbers(items);
assert.deepEqual([...plain.values()], items.map((_, i) => `1.${String(i + 1).padStart(2, '0')}`), 'without the tag: 1.01 … 1.26');
const joinNames = ['Source air kerma strength — decay table Sk', 'Source air kerma strength — difference', 'Position verification — ruler reading',
  'Position verification — console minus ruler', 'Dwell time — measured time', 'Dwell time — difference'];
assert.deepEqual(joinNames.map((n) => plain.get(items.find((i) => i.name === n).test_id)), ['1.09', '1.10', '1.13', '1.14', '1.23', '1.24']);
const joined = items.map((i) => (joinNames.includes(i.name) ? { ...i, description: withRowMark(i.description, true) } : i));
const numbers = blockNumbers(joined);
const byName = (n) => numbers.get(joined.find((i) => i.name === n).test_id);
assert.deepEqual(['Source air kerma strength — TCS Sk', 'Source air kerma strength — decay table Sk', 'Source air kerma strength — difference'].map(byName), ['1.08', '1.08', '1.08']);
assert.equal(byName('Position verification'), '1.09');                    // the old 1.11 takes the next number
assert.deepEqual(['Position verification — console distance', 'Position verification — ruler reading', 'Position verification — console minus ruler'].map(byName), ['1.10', '1.10', '1.10']);
assert.equal(byName('Emergency stop test'), '1.11');
assert.deepEqual(['Dwell time — set time', 'Dwell time — measured time', 'Dwell time — difference'].map(byName), ['1.18', '1.18', '1.18']);
assert.equal(byName('Position indicator light test'), '1.20');
const rows = sharedRows(joined, numbers);
assert.equal(rows.length, 20);
assert.deepEqual(J(rows.filter((r) => r.length > 1).map((r) => r.map((t) => t.name.split(' — ')[1]))),
  [['TCS Sk', 'decay table Sk', 'difference'], ['console distance', 'ruler reading', 'console minus ruler'], ['set time', 'measured time', 'difference']]);
assert.deepEqual(J(rows.map((r) => numbers.get(r[0].test_id))), Array.from({ length: 20 }, (_, i) => `1.${String(i + 1).padStart(2, '0')}`), 'one number per row, in order');

// Where the tag is ignored: the first test of the list, the first of a section (numbered or named), the test after a
// different category, and after an X/Y/Z block (each keeps its own number); a measurement family keeps its number.
const t = (id, name, extra = {}) => ({ test_id: id, name, type: 'numeric', unit: 'mm', category: 'Mechanical', description: '', ...extra });
const tagged = (x) => ({ ...x, description: withRowMark(x.description, true) });
const edge = [tagged(t(1, 'First test')), t(2, 'Second'), tagged(t(3, 'Third')),
  tagged(t(4, 'Other category', { category: 'Imaging' })), tagged(t(5, 'Same category again', { category: 'Imaging' })),
  t(6, 'Couch X'), t(7, 'Couch Y'), t(8, 'Couch Z'), tagged(t(9, 'After the axes')),
  tagged(t(10, 'Next section', { description: 'Template 3.01.' })), tagged(t(11, 'In section 3', { description: 'Template 3.02.' })),
  t(12, 'Named A', { description: '[Section: Morning]', category: 'X' }), tagged(t(13, 'Named B', { description: '[Section: Evening]', category: 'X' }))];
const en = blockNumbers(edge);
assert.deepEqual(edge.map((x) => en.get(x.test_id)), ['2.01', '2.02', '2.02', '2.03', '2.03', '2.04', '2.04', '2.04', '2.05', '3.01', '3.01', '4.01', '4.02']);
assert.deepEqual(J(sharedRows(edge, en).map((r) => r.map((x) => x.test_id))),
  [[1], [2, 3], [4, 5], [6], [7], [8], [9], [10, 11], [12], [13]], 'X/Y/Z rows stay one per axis');
// Setup QA shows the box only where the tag can join (a single test right below another in the same section card).
assert.deepEqual(J([...en.joinable]), [2, 3, 5, 11]);
assert.deepEqual(J([...blockNumbers(items).joinable]), items.slice(1).map((i) => i.test_id), 'HDR: every test but the first');
const family = [t(1, 'Energy [100 MeV] – Distal Depth'), tagged(t(2, 'Energy [150 MeV] – Distal Depth')), tagged(t(3, 'Plain after'))];
assert.deepEqual([...blockNumbers(family).values()], ['2.01', '2.01', '2.02']);
assert.deepEqual(J(sharedRows(family, blockNumbers(family)).map((r) => r.length)), [1, 1, 1]);
assert.deepEqual(J([...blockNumbers(family).joinable]), []);

// A calculation's details: inputs on one row share its number, so the equation keeps its letters ("[1.08]-[1.08]" would
// not say which is which); with their own numbers, as before.
const equation = (list, nums) => derivedExplanation(list.find((i) => i.name === 'Source air kerma strength — difference'), list, nums).text;
assert.equal(equation(items, plain), 'Calculated: 100*([1.08]-[1.09])/[1.09]A = Test 1.08 · Source air kerma strength — TCS Sk; B = Test 1.09 · Source air kerma strength — decay table Sk');
assert.equal(equation(joined, numbers), 'Calculated: 100*(A-B)/BA = Test 1.08 · Source air kerma strength — TCS Sk; B = Test 1.08 · Source air kerma strength — decay table Sk');
// Without the tag nothing changes, even where inputs already share a number (an X/Y/Z set's 3D offset).
const offset = { test_id: 20, name: 'Couch offset', type: 'numeric', category: 'Mechanical', description: '[derived: ' + encodeURIComponent(JSON.stringify({ inputs: ['X', 'Y', 'Z'].map((a) => ({ name: `Couch ${a}`, category: 'Mechanical' })), formula: 'sqrt(A*A+B*B+C*C)' })) + ']' };
assert.match(derivedExplanation(offset, [...edge, offset], en).text, /^Calculated: sqrt\(\[2\.04\]\*\[2\.04\]\+\[2\.04\]\*\[2\.04\]\+\[2\.04\]\*\[2\.04\]\)A = Test 2\.04 · Couch X;/);

// 3. The PDF report numbers a shared row's tests alike; without the tag it is 1, 2, 3, … as before.
const titles = async (results) => [...(await qaReportPdf({ id: 9, queue_name: 'Synthetic HDR', machine_name: 'Synthetic', qa_date: '2026-11-04', overall: 'pass', review_status: 'pending', results }).text())
  .matchAll(/\((\d+)\. ([^)]*)\) Tj/g)].map((m) => `${m[1]}. ${m[2]}`);
const asResults = (list) => list.map((i) => ({ ...i, value_num: i.type === 'numeric' ? 1 : null, value_text: null, status: 'recorded' }));
(async () => {
  const before = await titles(asResults(items));
  assert.deepEqual(before.map((x) => Number(x.split('.')[0])), items.map((_, i) => i + 1));
  const after = await titles(asResults(joined));
  assert.deepEqual(after.slice(7, 11), ['8. Source air kerma strength - TCS Sk', '8. Source air kerma strength - decay table Sk', '8. Source air kerma strength - difference', '9. Position verification']);
  assert.equal(after.at(-1), '20. Position indicator light test');

  // 4. The shared cell: one cell over Test, Baseline, Measured, Unit, Warning ±, Action ± and Result (the table's shared
  // columns); each test as a row of its own, in list order: name and unit with its details button (named for it), its
  // input, then its result, baseline and limits, note.
  assert.deepEqual(J(vm.runInContext('QA_SHARED_COLUMNS', context)), ['test', 'baseline', 'measured', 'unit', 'warn', 'action', 'result']);
  const info = (title) => { const b = el('button', { title, 'aria-label': title }, 'ⓘ'); b.getAttribute = (k) => b.props[k]; b.setAttribute = (k, v) => { b.props[k] = v; }; return b; };
  const cell = sharedCell([
    [{ test_id: 1 }, 'TCS Sk', 'mGy·m²·h⁻¹', null, el('input'), el('div', { class: 'status-cell' }, '(Δ +0.20)'), el('span', { class: 'qa-limits' }, 'Baseline 12.000'), el('input', { class: 'note-input' })],
    [{ test_id: 2 }, 'Decay-table Sk', 'mGy·m²·h⁻¹', null, el('input'), null, null, el('input', { class: 'note-input' })],
    [{ test_id: 3 }, 'Source strength difference', '%', info('Calculation details'), el('input'), el('div', { class: 'status-cell' }, 'PASS'), el('span', { class: 'qa-limits' }, 'Baseline 0.000 · Action ±1 %'), el('input', { class: 'note-input' })]]);
  assert.equal(cell.tag, 'td'); assert.equal(cell.props.colspan, 7); assert.equal(cell.props.class, 'qa-measured qa-shared-cell');
  const fields = cell.kids[0].kids;
  assert.deepEqual(fields.map((f) => [f.props['data-test-id'], f.kids.map((k) => k.props.class || k.tag)]), [1, 2, 3].map((id) => [id, ['qa-shared-name', 'input', 'qa-shared-more']]));
  assert.deepEqual(fields.map((f) => f.kids[0].text), ['TCS Sk (mGy·m²·h⁻¹)', 'Decay-table Sk (mGy·m²·h⁻¹)', 'Source strength difference (%)ⓘ']);
  assert.deepEqual(fields.map((f) => f.kids[2].kids.map((k) => `${k.props.class || k.tag}:${k.text}`)),
    [['status-cell:(Δ +0.20)', 'qa-shared-info:Baseline 12.000', 'note-input:'], ['note-input:'], ['status-cell:PASS', 'qa-shared-info:Baseline 0.000 · Action ±1 %', 'note-input:']]);
  assert.deepEqual([fields[2].kids[0].kids[1].props.title, fields[2].kids[0].kids[1].props['aria-label']], Array(2).fill('Calculation details: Source strength difference'));
  assert.ok(!/null|undefined|\[object/.test(cell.text));
  console.log('Row tag: round trip, hidden in directions; the seed lists that carry it and their rows; numbering with joined rows and edge cases; where the box is offered; equation letters; PDF numbers; shared cell layout over the shared columns.');
})().catch((e) => { console.error(e); process.exit(1); });
