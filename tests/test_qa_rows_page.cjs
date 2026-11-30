// Browser regression for the QA form's lines of several tests and for a test's Reference, on the browser build (docs/,
// the seeded PBS daily list on GTR1, synthetic values only, a fresh isolated browser context):
//  - tests on one row ("Same row as the test above") are one row of the table (tr.qa-line-row): one number and one
//    cell over the columns a test on a row of its own has (Test to Result), each test a line of its own on the
//    table's columns (Brook, 2026-11-29: "Do a much better job on aligning these things"): its name under Test, its
//    baseline, box, unit and verdict under theirs, so its box stands under the boxes of the rows around it, at 1600 px
//    and at about 800 px; the words the names share are said once, in bold, at the left of the names ("Daily
//    output"); a device is chosen beside its name, and the one value it fills is on its line, under Measured;
//  - an X / Y pair is a titled block: its number and name, its baseline and limits under the name, "X: [ ] Y: [ ]" below;
//  - a test's Reference (the report its check comes from) is behind its ⓘ, and behind a block's for its tests; Setup
//    QA's test form reads and writes it in a box of its own;
//  - a saved run shows the same lines, what was recorded where the boxes were; an X / Y pair as rows of their own.
// Serve docs locally (port 8791), then run with Playwright available in NODE_PATH: node tests/test_qa_rows_page.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.PORTAL_TEST_URL || 'http://127.0.0.1:8791/';
const SHARED = ['test', 'baseline', 'measured', 'unit', 'warn', 'action', 'result'];   // the columns a line's one cell covers (QA_SHARED_COLUMNS)
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base);
    await p.locator('[name=username]').fill('Admin'); await p.locator('[name=password]').fill('Admin'); await p.locator('button[type=submit]').click();
    await p.waitForSelector('.dashboard-count');
    const { list, queue } = await p.evaluate(async () => { const gtr1 = (await api('GET', '/api/machines')).find((m) => m.name === 'GTR1').id; const a = (await api('GET', '/api/assignments')).find((x) => /PBS DailyQA/.test(x.queue_name) && x.machine_id === gtr1); return { list: a.id, queue: a.queue_id }; });
    const open = async (hash, ready = '.measure-table') => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForSelector(ready); await p.waitForTimeout(300); };
    const dialog = p.locator('dialog[open]');
    const closeDialog = async () => { await dialog.getByRole('button', { name: 'Close', exact: true }).click(); await dialog.waitFor({ state: 'detached' }); };
    await open(`#/perform/${list}`);

    // What a row of several tests shows, read from the page: its number, its title (when the names start alike), and
    // test by test its name, whose box it is and what it holds, its unit, baseline and verdict as they read, its ⓘ, the
    // line of the row it is on, and where its parts are: its box in the Measured column (a device's chooser beside its
    // name, in the Test column), its name, baseline, unit and verdict in the columns of those names.
    const lineOf = (row) => row.evaluate((tr) => {
      const table = tr.closest('table'), grid = tr.querySelector(':scope > td.qa-line-cell > .qa-line-grid');
      const column = (key) => { const th = table.querySelector(`:scope > thead > tr > th[data-col="${key}"]`); return th ? th.getBoundingClientRect() : null; };
      const inColumn = (n, key) => { const c = column(key), b = n && n.getBoundingClientRect(); return !!(c && b && b.width && b.left >= c.left - 1.5 && b.right <= c.right + 1.5); };
      const text = (n) => (n && n.textContent.trim() ? n.textContent.trim() : null), lines = [...grid.querySelectorAll(':scope > .qa-line-sub')];
      return { n: tr.querySelector('td.qa-n').textContent, cls: tr.className, title: text(grid.querySelector(':scope > .qa-line-head .qa-line-title')), lines: lines.length,
        fields: [...grid.querySelectorAll('.qa-line-field')].map((f) => {
          const cellOf = (key) => f.querySelector(`:scope > .qa-line-c-${key}`), name = f.querySelector(':scope > .qa-line-c-name .qa-line-name');
          const answer = f.querySelector(':scope > .qa-line-c-ctl > :is(select, .review-measured), :scope > .qa-line-c-measured > :is(input, select, textarea, .review-measured)');
          const result = cellOf('result'), chooser = !!answer.closest('.qa-line-c-ctl');
          return { name: text(name), title: cellOf('measured')?.getAttribute('title') ?? null, label: answer.getAttribute('aria-label'),
            box: answer.matches('.review-measured') ? (answer.textContent === 'Unanswered' ? 'unanswered' : 'value') : answer.tagName.toLowerCase(),
            value: 'value' in answer ? answer.value : answer.textContent, unit: text(cellOf('unit')), baseline: text(cellOf('baseline')),
            verdict: result && result.innerText.trim() ? result.innerText.replace(/\s+/g, ' ').trim() : null,
            info: [...f.querySelectorAll(':scope > .qa-line-c-name > button.qa-calculation-info')].map((b) => b.getAttribute('aria-label')),
            line: lines.indexOf(f.closest('.qa-line-sub')),
            place: chooser ? (inColumn(answer, 'test') && !!name && answer.getBoundingClientRect().left >= name.getBoundingClientRect().right ? 'beside its name' : 'chooser elsewhere') : inColumn(answer, 'measured') ? 'Measured' : 'elsewhere',
            columns: [name ? inColumn(name, 'test') : null, cellOf('baseline') ? inColumn(cellOf('baseline'), 'baseline') : null, cellOf('unit') ? inColumn(cellOf('unit'), 'unit') : null, result ? inColumn(result, 'result') : null] };
        }) };
    });
    // Brook (2026-11-29): "Do a much better job on aligning these things". Every test of the row is on the table's own
    // columns, as in a row of its own: its box under Measured (a device's chooser beside its name), its name under
    // Test, its baseline, unit and verdict under theirs.
    const onColumns = (line, what) => { for (const f of line.fields) {
      assert.ok(['Measured', 'beside its name'].includes(f.place), `${what}: ${f.label}: its box is in the Measured column, or beside its name for a device's chooser: ${JSON.stringify(f)}`);
      assert.ok(f.columns.every((x) => x !== false), `${what}: ${f.label}: its name, baseline, unit and verdict in their columns: ${JSON.stringify(f)}`);
    } };
    // A row of several tests is the row's number and one cell, from where a test's name starts to where its Result ends
    // in the rows around it: as many of those columns as the table shows. Its lines are parted by hairlines, and so are
    // its columns, as the table's own cells are.
    const oneCell = async (row, what) => {
      const c = await row.evaluate((tr, shared) => {
        const cell = tr.querySelector(':scope > td.qa-measured.qa-shared-cell.qa-line-cell'), table = tr.closest('table'), edge = (n, side) => Math.round(n.getBoundingClientRect()[side]);
        // (a test on a row of its own, in this table or, for a group that is a table of its own, in its section, whose tables share their columns)
        const own = [...(tr.closest('.card.section, .review-section') || table).querySelectorAll('tbody > tr')].find((r) => r.querySelector(':scope > td.qa-label') && r.querySelector(':scope > td.qa-result') && r.closest('table').querySelector(':scope > colgroup')?.dataset.cols === table.querySelector(':scope > colgroup')?.dataset.cols);
        const shown = [...table.querySelectorAll(':scope > colgroup > col')].map((col) => col.dataset.col).filter((key) => shared.includes(key));
        const lines = [...cell.querySelectorAll('.qa-line-sub')], values = [...cell.querySelectorAll('.qa-line-c-measured, .qa-line-c-result')];
        return { cells: ['td.qa-n', 'td.qa-measured', 'td.qa-label', 'td.qa-baseline', 'td.qa-unit', 'td.qa-warn', 'td.qa-action', 'td.qa-result'].map((s) => tr.querySelectorAll(`:scope > ${s}`).length), span: cell.colSpan, shown,
          // (a section of one such row, Equipment: the table's own headings say where Test starts and Result ends)
          edges: [edge(cell, 'left'), edge(cell, 'right')], columns: own ? [edge(own.querySelector(':scope > td.qa-label'), 'left'), edge(own.querySelector(':scope > td.qa-result'), 'right')]
            : [edge(table.querySelector('thead th[data-col="test"]'), 'left'), edge(table.querySelector('thead th[data-col="result"]'), 'right')],
          rules: [lines.slice(1).every((l) => getComputedStyle(l).borderTopWidth === '1px'), values.every((v) => getComputedStyle(v).borderLeftWidth === '1px')] };
      }, SHARED);
      assert.deepEqual(c.cells, [1, 1, 0, 0, 0, 0, 0, 0], `${what}: its number and one cell; no cell of its own for a name, a baseline, a unit, a limit or a result`);
      assert.equal(c.span, c.shown.length, `${what}: the cell covers the shared columns the table shows (${c.shown})`);
      assert.deepEqual(c.edges, c.columns, `${what}: from where a test's name starts to where its Result ends`);
      assert.deepEqual(c.rules, [true, true], `${what}: a hairline between its lines and between its columns`);
      return c;
    };

    // 1. A row of several tests: one row of the table, one number, one cell, a line for each test. The chamber's row has
    // five tests and no title (their names share no first word): the chamber and the electrometer are chosen beside
    // their names, the value each one sets is on its line, under Measured, with no name of its own (its box still
    // carries the test's name, and its cell says it on hover), then the overall factor on a line of its own.
    const rowOf = (label) => p.locator('tr[data-qa-entry]', { has: p.getByLabel(label, { exact: true }) });
    const chamber = rowOf('Chamber');
    assert.equal(await chamber.count(), 1);
    assert.equal(await chamber.getAttribute('class'), 'qa-line-row');
    assert.equal(await chamber.locator('td.qa-n').textContent(), '3.01', 'the Equipment section, 3 (Brook, 2026-11-30: "Equipment should be its own section")');
    assert.deepEqual((await oneCell(chamber, 'the chamber\'s row')).shown, SHARED, 'at this width the cell covers Test, Baseline, Measured, Unit, Warning ±, Action ± and Result');
    assert.equal(await p.locator('[class*="qa-inline"]').count(), 0, 'no row is drawn the old way');
    let line = await lineOf(chamber);
    assert.deepEqual([line.title, line.lines], [null, 3], 'no words in common: no title; three lines (a device and its value share one)');
    assert.deepEqual(line.fields.map((f) => [f.name, f.label, f.box, f.title, f.unit, f.info, f.line, f.place]), [['Chamber', 'Chamber', 'select', null, null, [], 0, 'beside its name'],
      [null, 'Chamber Cal. Factor(Proton), Gy/C', 'input', 'Chamber Cal. Factor(Proton), Gy/C', 'Gy/C', [], 0, 'Measured'], ['Electrometer', 'Electrometer', 'select', null, null, [], 1, 'beside its name'],
      [null, 'Electrometer Calibration Factor', 'input', 'Electrometer Calibration Factor', null, [], 1, 'Measured'],
      ['Overall Calibration Factor [Gy/C]', 'Overall Calibration Factor [Gy/C]', 'input', null, 'Gy/C', ['Calculation details: Overall Calibration Factor [Gy/C]'], 2, 'Measured']],
      'each device chosen beside its name, the value it sets on its line under Measured (no name, no ⓘ); the unit in the Unit column, as in a row of its own');
    onColumns(line, 'the chamber\'s row');
    assert.ok(await chamber.getByLabel('Chamber', { exact: true }).evaluate((s) => s.getBoundingClientRect().width >= 160), 'a chooser has room for a device\'s name');
    // The charge with its dose (one row, one number): the words their names share are the row's title, in bold, at the
    // left of their names; then "Charge [nC]" and "Dose [cGy]", each on a line of its own, its box under Measured.
    const output = rowOf('Daily output: Charge [nC]');
    assert.deepEqual([await output.getAttribute('class'), await output.locator('td.qa-n').textContent()], ['qa-line-row', '4.02']);
    await oneCell(output, 'the daily output row');
    line = await lineOf(output);
    assert.deepEqual([line.title, line.lines], ['Daily output', 2]);
    assert.deepEqual(line.fields.map((f) => [f.name, f.label, f.box, f.title, f.unit, f.info, f.line, f.place]), [['Charge [nC]', 'Daily output: Charge [nC]', 'input', null, 'nC', [], 0, 'Measured'],
      ['Dose [cGy]', 'Daily output: Dose [cGy]', 'input', null, 'cGy', ['Calculation details: Dose [cGy]'], 1, 'Measured']], 'the box keeps the test\'s full name');
    assert.match(line.fields[1].baseline, /^150(\.0+)?$/, 'the dose\'s baseline in the Baseline column, a number alone');
    assert.equal(line.fields[0].baseline, '—', 'the charge has none');
    onColumns(line, 'the daily output row');
    const [title, charge, dosed] = [await output.locator('.qa-line-head .qa-line-title').boundingBox(), await output.locator('.qa-line-name').first().boundingBox(), await output.locator('.qa-line-name').nth(1).boundingBox()];
    assert.ok(charge.x >= title.x + title.width && Math.abs(charge.x - dosed.x) <= 1, 'the names at the right of the title, one under the other');
    assert.equal(await output.locator('.qa-line-head .qa-line-title').evaluate((s) => Number(getComputedStyle(s).fontWeight) >= 600), true, 'the title in bold');
    // The delivered MU with the beam's irradiation time: no words in common, so no title; the MU's baseline in the
    // Baseline column, and only the time has something behind an ⓘ.
    const mu = rowOf('[MU] Delivered MU (Record in IC2)');
    assert.deepEqual([await mu.getAttribute('class'), await mu.locator('td.qa-n').textContent()], ['qa-line-row', '4.01']);
    await oneCell(mu, 'the delivered MU row');
    line = await lineOf(mu);
    assert.deepEqual([line.title, line.lines], [null, 2]);
    assert.deepEqual(line.fields.map((f) => [f.name, f.label, f.box, f.title, f.unit, f.info, f.line, f.place]), [['[MU] Delivered MU (Record in IC2)', '[MU] Delivered MU (Record in IC2)', 'input', null, 'MU', [], 0, 'Measured'],
      ['Beam Irradiation Time [min:s]', 'Beam Irradiation Time [min:s]', 'input', null, null, ['Test details: Beam Irradiation Time [min:s]'], 1, 'Measured']]);
    assert.match(line.fields[0].baseline, /^587\.20*$/, 'its own baseline, in the Baseline column');
    onColumns(line, 'the delivered MU row');
    // Lined up with the rows around them: every name starts where a test's name starts (the next test, on a row of its
    // own), and every box stands under the box of that row.
    const left = async (locator) => Math.round((await locator.boundingBox()).x);
    const starts = [await left(mu.locator('.qa-line-name').first()), await left(chamber.locator('.qa-line-name').first()), await left(output.locator('.qa-line-title')), await left(rowOf('Sphinx acquisition date and time').locator('td.qa-label strong'))];
    assert.ok(Math.max(...starts) - Math.min(...starts) <= 1, `where the names start: ${starts}`);
    const boxEdges = async (locator) => { const b = await locator.boundingBox(); return [Math.round(b.x), Math.round(b.x + b.width)]; };
    const own = await boxEdges(rowOf('Sphinx acquisition date and time').locator('td.qa-measured'));
    for (const label of ['[MU] Delivered MU (Record in IC2)', 'Beam Irradiation Time [min:s]', 'Daily output: Charge [nC]', 'Daily output: Dose [cGy]']) {
      const b = await boxEdges(p.getByLabel(label, { exact: true }));
      assert.ok(Math.abs(b[0] - own[0]) <= 1 && Math.abs(b[1] - own[1]) <= 1, `${label}: its box stands under the box of a row of its own (${b} / ${own})`);
    }
    // The chamber's row is the Equipment section alone (Brook, 2026-11-30), whose Test column is fitted to its own names:
    // its boxes stand in its own table's Measured column.
    const measuredCol = await boxEdges(chamber.locator('xpath=ancestor::table[1]').locator('thead th[data-col="measured"]'));
    for (const label of ['Chamber Cal. Factor(Proton), Gy/C', 'Overall Calibration Factor [Gy/C]']) {
      const b = await boxEdges(p.getByLabel(label, { exact: true }));
      assert.ok(b[0] >= measuredCol[0] - 1 && b[1] <= measuredCol[1] + 1, `${label}: its box is in its table's Measured column (${b} / ${measuredCol})`);
    }
    // It works as before: a choice sets its factor; the charge gives the dose, judged in the Result column.
    await p.getByLabel('Chamber Temperature, °C', { exact: true }).fill('22');
    await p.getByLabel('Air Pressure [kPa]', { exact: true }).fill('101.3');
    await chamber.getByLabel('Chamber', { exact: true }).selectOption({ index: 1 });
    await chamber.getByLabel('Electrometer', { exact: true }).selectOption({ index: 1 });
    const devices = [await chamber.getByLabel('Chamber', { exact: true }).inputValue(), await chamber.getByLabel('Electrometer', { exact: true }).inputValue()];
    assert.notEqual(await p.getByLabel('Chamber Cal. Factor(Proton), Gy/C', { exact: true }).inputValue(), '');
    assert.notEqual(await p.getByLabel('Overall Calibration Factor [Gy/C]', { exact: true }).inputValue(), '');
    await p.getByLabel('Daily output: Charge [nC]', { exact: true }).fill('15');
    const dose = Number(await p.getByLabel('Daily output: Dose [cGy]', { exact: true }).inputValue());
    assert.ok(dose > 0, `a dose from the charge: ${dose}`);
    await p.waitForTimeout(300);   // (the Test column is fitted to its section a frame after a change: measure once it has settled)
    line = await lineOf(output);
    assert.match(line.fields[1].verdict, /Δ/, 'its deviation from the baseline, in the Result column');
    assert.match(await output.locator('.qa-line-field').nth(1).locator('.status-cell .chip').getAttribute('title'), /Δ/, 'the deviation is on the chip too');
    assert.equal(line.fields[0].verdict, null, 'the charge is not judged');
    onColumns(line, 'the daily output row, answered');
    onColumns(await lineOf(chamber), 'the chamber\'s row, answered');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'nothing scrolls sideways');
    // "Next unanswered" reaches a test answered in such a row.
    await chamber.getByLabel('Electrometer', { exact: true }).selectOption({ index: 0 });
    assert.equal(await chamber.evaluate((row) => !!row.querySelector('.qa-line-field select[aria-label="Electrometer"]')), true);
    // In the narrowest window that still shows the table (here 1240 px; the site shows it down to 768 px, and Brook's
    // screenshot of 2026-11-29 was about 800 px wide) every box still stands under the box of a row of its own, and the
    // acquisition date and time is shown whole.
    await p.setViewportSize({ width: 1240, height: 900 }); await p.waitForTimeout(600);
    for (const row of [mu, chamber, output]) onColumns(await lineOf(row), 'a narrow window');
    const acquisition = p.getByLabel('Sphinx acquisition date and time', { exact: true });
    await acquisition.evaluate((t) => { t.value = '2025-07-28 10:31:05'; t.dispatchEvent(new Event('input')); }); await p.waitForTimeout(300);
    assert.ok(await acquisition.evaluate((t) => t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1), 'the acquisition date and time is shown whole');
    await acquisition.evaluate((t) => { t.value = ''; t.dispatchEvent(new Event('input')); });
    await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(600);

    // 2. An X / Y pair and an X / Y / Z group: one row of the table laid out like tests on one row (Brook, 2026-11-29: "X Y
    // and Z should still look tabular"): the number, the name with its ⓘ at the left, then a line for each axis on the
    // table's columns, its own baseline under Baseline and its box under Measured.
    const groupRow = (name) => p.locator('tr.qa-axis-lines[data-qa-entry]', { has: p.locator('.qa-line-title', { hasText: name }) }).first();
    const pair = groupRow(/^Isocenter Coincidence \[X-ray vs\. Proton Beam\]$/);
    assert.equal(await pair.count(), 1);
    assert.equal(await pair.locator('td.qa-n').textContent(), '4.16');
    assert.equal(await p.locator('.measure-block', { has: pair }).locator('.measure-title').count(), 0, 'no title band above it');
    const pairLine = await lineOf(pair);
    assert.deepEqual([pairLine.title, pairLine.lines, pairLine.fields.map((f) => [f.name, f.place])], ['Isocenter Coincidence [X-ray vs. Proton Beam]', 2, [['X', 'Measured'], ['Y', 'Measured']]]);
    assert.ok(pairLine.fields.every((f) => /^0(\.0+)?$/.test(f.baseline)), 'each axis its baseline, in the Baseline column');
    onColumns(pairLine, 'the X / Y pair');
    await oneCell(pair, 'the X / Y pair');
    const xyz = groupRow('Mechanical-to-kV/kV Isocenter'), cbct = groupRow('Mechanical-to-CBCT Correction Vector');
    for (const [row, what] of [[xyz, 'an X / Y / Z group'], [cbct, 'a group whose axes have baselines of their own']]) {
      const l = await lineOf(row);
      assert.deepEqual([l.lines, l.fields.map((f) => f.name)], [4, ['X', 'Y', 'Z', '3D']], `${what}: a line for each axis and the 3D`);
      onColumns(l, what);
      await oneCell(row, what);
    }
    assert.deepEqual((await lineOf(cbct)).fields.map((f) => Number(f.baseline)), [-5, -1, 4.5, 0], 'X −5, Y −1, Z +4.5 cm, each in the Baseline column');
    // (A group's name starts where every test's name starts.)
    const nameStart = await left(rowOf('Sphinx acquisition date and time').locator('td.qa-label strong'));
    for (const row of [pair, xyz]) assert.ok(Math.abs(await left(row.locator('.qa-line-title')) - nameStart) <= 1, 'an X / Y / Z group\'s name starts where names start');

    // 3. The report a check comes from, behind its ⓘ: a block's (said once for its tests), a calculated value's, and
    // nothing where a test has neither directions nor a reference.
    const reference = async (button, text) => {
      await button.click();
      assert.equal(await dialog.locator('.qa-reference').count(), 1);
      assert.equal(await dialog.locator('.qa-reference .directions-label').textContent(), 'Reference');
      assert.equal((await dialog.locator('.qa-reference').textContent()).replace(/^Reference/, ''), text);
      await closeDialog();
    };
    await reference(xyz.locator('.qa-line-head').getByRole('button', { name: 'Test details', exact: true }), 'TG-224, Mechanical: laser position accuracy 0.2 cm');
    await reference(pair.locator('.qa-line-head').getByRole('button', { name: 'Test details', exact: true }), 'TG-224, Imaging: X-ray and proton beam isocenter coincidence < 1 mm');
    const distal = p.locator('.measure-block', { has: p.locator('.measure-title strong', { hasText: /^Distal Depth \[mm\]$/ }) });
    await reference(distal.locator('.measure-title').getByRole('button', { name: 'Test details', exact: true }), 'TG-224, Dosimetry: distal depth 1 mm at the distal 90 % depth dose');
    await reference(output.getByRole('button', { name: 'Calculation details: Dose [cGy]', exact: true }), 'TG-224, Dosimetry: output < 3 % for different energies on different days with one consistent field');
    assert.equal(await mu.locator('.qa-line-field').first().locator('button.qa-calculation-info').count(), 0, 'nothing to say: no ⓘ');

    // 4. Setup QA: a test's Reference is a box of its own in the test form; Instructions does not repeat it. Saved, it is
    // the last line of the test's field, and the QA form shows it (behind the ⓘ of the test's own field, named for it);
    // cleared, the field is as it was.
    const stored = () => p.evaluate(async () => (await api('GET', '/api/tests')).find((t) => t.name === '[MU] Delivered MU (Record in IC2)').description);
    const was = await stored();
    assert.doesNotMatch(was, /Reference:/);
    const edit = async (fill) => {
      await open(`#/queues/${queue}`, 'table.list-editor tr.compact');
      await p.getByRole('button', { name: 'Edit test: [MU] Delivered MU (Record in IC2)', exact: true }).click();
      await dialog.waitFor();
      const shown = { reference: await dialog.locator('input[name=reference]').inputValue(), instructions: await dialog.locator('textarea[name=description]').inputValue() };
      await dialog.locator('input[name=reference]').fill(fill);
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await dialog.waitFor({ state: 'detached' }); await p.waitForTimeout(800);
      return shown;
    };
    assert.deepEqual(await edit('Synthetic report, section 1'), { reference: '', instructions: was });
    assert.equal(await stored(), `${was}\nReference: Synthetic report, section 1`);
    await open(`#/perform/${list}`);
    await reference(rowOf('[MU] Delivered MU (Record in IC2)').locator('.qa-line-field').first().getByRole('button', { name: 'Test details: [MU] Delivered MU (Record in IC2)', exact: true }), 'Synthetic report, section 1');
    assert.deepEqual(await edit(''), { reference: 'Synthetic report, section 1', instructions: was }, 'its own box; Instructions as before');
    assert.equal(await stored(), was, 'cleared: the field as it was');

    // 5. A saved run: the same rows in its table, each test on a line of its own on the table's columns, what was
    // recorded where the boxes were. First an empty synthetic run: every test says "Unanswered" under Measured (a
    // device beside its name), with no verdict. An X / Y pair's tests are rows of their own there, like the axes of
    // X / Y / Z, under the one number.
    const savedLine = (name) => p.locator('.review-measure-table tr[data-test-id]', { has: p.locator('.qa-line-title, .qa-line-name', { hasText: new RegExp(`^${name}$`) }) });
    const empty = await p.evaluate(async (id) => (await api('POST', `/api/assignments/${id}/runs`, { results: [] })).id, list);
    await open(`#/runs/${empty}`, '.review-measure-table');
    assert.equal(await p.locator('[class*="qa-inline"]').count(), 0, 'no row is drawn the old way on a saved run');
    line = await lineOf(savedLine('Chamber'));
    assert.deepEqual([line.n, line.cls, line.title, line.lines, line.fields.map((f) => [f.name, f.title, f.box, f.verdict, f.line, f.place])], ['3.01', 'qa-line-row', null, 3,
      [['Chamber', null, 'unanswered', null, 0, 'beside its name'], [null, 'Chamber Cal. Factor(Proton), Gy/C', 'unanswered', null, 0, 'Measured'], ['Electrometer', null, 'unanswered', null, 1, 'beside its name'],
        [null, 'Electrometer Calibration Factor', 'unanswered', null, 1, 'Measured'], ['Overall Calibration Factor [Gy/C]', null, 'unanswered', null, 2, 'Measured']]]);
    assert.ok(line.fields.every((f) => f.value === 'Unanswered'));
    onColumns(line, 'an empty run, the chamber\'s row');
    line = await lineOf(savedLine('Daily output'));
    assert.deepEqual([line.n, line.cls, line.title, line.fields.map((f) => [f.name, f.title, f.box, f.value, f.unit, f.verdict, f.line])], ['4.02', 'qa-line-row', 'Daily output',
      [['Charge [nC]', null, 'unanswered', 'Unanswered', 'nC', null, 0], ['Dose [cGy]', null, 'unanswered', 'Unanswered', 'cGy', null, 1]]]);
    assert.match(line.fields[1].baseline, /^150(\.0+)?$/);
    onColumns(line, 'an empty run, the daily output row');
    for (const [row, what] of [[savedLine('Chamber'), 'an empty run, the chamber\'s row'], [savedLine('Daily output'), 'an empty run, the daily output row']]) await oneCell(row, what);
    const pairRows = p.locator('.review-measure-table tr[data-test-id]', { has: p.locator('td.qa-label strong', { hasText: /^Isocenter Coincidence \[X-ray vs\. Proton Beam\]: [XY] offset \[mm\]$/ }) });
    assert.deepEqual(await pairRows.evaluateAll((rows) => rows.map((r) => [r.querySelector('td.qa-n').textContent, r.querySelector('td.qa-label strong').textContent.replace(/^.*: /, ''), r.className])),
      [['4.16', 'X offset [mm]', ''], ['4.16', 'Y offset [mm]', '']], 'X and Y each a row of its own, under the one number');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'nothing scrolls sideways');
    // Then a run with the synthetic values typed above: each recorded value under Measured on its test's line (the
    // devices chosen beside their names), the dose with its deviation in the Result column.
    const ids = await p.evaluate(async (id) => Object.fromEntries((await api('GET', `/api/assignments/${id}/template`)).items.map((i) => [i.name, i.test_id])), list);
    const answers = [['Chamber Temperature, °C', 22], ['Air Pressure [kPa]', 101.3], ['Chamber', devices[0]], ['Electrometer', devices[1]], ['Daily output: Charge [nC]', 15]].map(([name, value]) => ({ test_id: ids[name], value }));
    assert.ok(answers.every((a) => Number.isInteger(a.test_id)), 'the tests answered are in the list');
    const run = await p.evaluate(async ([id, results]) => (await api('POST', `/api/assignments/${id}/runs`, { results })).id, [list, answers]);
    await open(`#/runs/${run}`, '.review-measure-table');
    line = await lineOf(savedLine('Chamber'));
    assert.deepEqual([line.n, line.cls, line.title, line.lines], ['3.01', 'qa-line-row', null, 3]);
    assert.deepEqual(line.fields.map((f) => [f.name, f.title, f.box, f.unit, f.info, f.line, f.place]), [['Chamber', null, 'value', null, [], 0, 'beside its name'], [null, 'Chamber Cal. Factor(Proton), Gy/C', 'value', 'Gy/C', [], 0, 'Measured'],
      ['Electrometer', null, 'value', null, [], 1, 'beside its name'], [null, 'Electrometer Calibration Factor', 'value', null, [], 1, 'Measured'],
      ['Overall Calibration Factor [Gy/C]', null, 'value', 'Gy/C', ['Calculation details: Overall Calibration Factor [Gy/C]'], 2, 'Measured']], 'the same rows, what was recorded where the boxes were');
    assert.deepEqual([line.fields[0].value, line.fields[2].value], devices, 'the devices chosen');
    assert.ok(line.fields.every((f) => f.value.trim() !== '' && f.value !== 'Unanswered'), 'each factor is recorded');
    onColumns(line, 'a saved run, the chamber\'s row');
    line = await lineOf(savedLine('Daily output'));
    assert.deepEqual([line.n, line.cls, line.title], ['4.02', 'qa-line-row', 'Daily output']);
    assert.deepEqual(line.fields.map((f) => [f.name, f.title, f.box, f.unit, f.info, f.line]), [['Charge [nC]', null, 'value', 'nC', [], 0], ['Dose [cGy]', null, 'value', 'cGy', ['Calculation details: Dose [cGy]'], 1]]);
    assert.equal(line.fields[0].value, '15');
    assert.ok(Math.abs(Number(line.fields[1].value) - dose) < 0.5, `the dose the form showed (${dose}): ${line.fields[1].value}`);
    assert.match(line.fields[1].verdict, /Δ/, 'the dose\'s deviation in the Result column');
    onColumns(line, 'a saved run, the daily output row');
    for (const [row, what] of [[savedLine('Chamber'), 'a saved run, the chamber\'s row'], [savedLine('Daily output'), 'a saved run, the daily output row']]) {
      await oneCell(row, what);
      assert.equal((await row.locator('td.qa-comment').textContent()).trim(), '—', `${what}: no note`);
    }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'nothing scrolls sideways');

    assert.deepEqual(errors, []);
    console.log('QA rows on the page: tests on one row are one row of the table (one number, one cell from Test to Result, each test a line of its own on the table\'s columns, its box under Measured at any width, the shared words once at the left of the names, a device chosen beside its name with its value on its line); an X / Y pair is a titled block; a Reference behind a test\'s and a block\'s ⓘ, read and written in Setup QA\'s test form; a saved run shows the same rows.');
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exit(1); });
