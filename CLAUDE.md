# Physics QA Portal — project notes for Claude Code

A RadMachine-style machine QA tool for the UF Health Proton Therapy Institute physics group. Draft for
physicist review: nothing here is validated or commissioned for clinical use. Never invent tolerances or
beam data; a limit that is not confirmed stays blank, which the portal records without judging.

## Where things are

- Repo: github.com/Florida-Med-Physics/proton-qa-portal, branch `main`, public. Keep real export files,
  credentials and anything patient-related out of it.
- Live browser-only demo (GitHub Pages, data stays in the browser): https://florida-med-physics.github.io/proton-qa-portal/
- Sphinx exports: Google Drive `Protons/ProtonDaily/G1 Sphinx` and `G5 Sphinx/2026/<month>`.

## Deployment decision

The **server build** is the real deployment: one host PC, Python 3.11+, one SQLite file `data/portal.db`,
accounts with passwords, other workstations use it in the browser at `http://<host>:8790`.
The Pages build is only for trying it out.

Windows setup: clone, `python -m venv .venv`, `.venv\Scripts\python -m pip install -r requirements.txt`,
then `Start Portal.bat` (first run: `create-admin`, `seed-defaults --user admin`, then `serve --open`).
Share with `--host 0.0.0.0`.

## Working on it

- Tests: `.venv\Scripts\python -m unittest discover -s . -p "test_*.py" -t .` (synthetic data only).
- `build_pages.py` regenerates `docs/` (the Pages build) from `portal/static` and `portal/seed.json`.
  Edit the seed JSON, never `docs/seed-data.js`.
- Code layout: `portal/db.py` schema and migrations, `portal/qa.py` evaluation and scheduling,
  `portal/service.py` operations, `portal/server.py` HTTP, `portal/sphinx.py` Sphinx reader,
  `portal/static/` interface shared by both builds, `docs/local-backend.js` browser-only backend
  (keep its rules in step with `qa.py` / `service.py`).
- `.claude/launch.json` attaches the app's browser pane to a server you start yourself
  (`run_portal.py serve --port 8790`); the app's own runner may not be able to launch Python.

## Machines and lists (portal/seed.json)

- GTR1, GTR2, GTR5 — Proton gantry. Daily list = `PBS DailyQA Template - Sphinx` (six spots with the myQA TG-224
  references and Warning/Action limits; Sphinx `.xls` auto-fill); monthly list = `Monthly QA template – Proton
  gantry (TG-224)` from the boss's GTR5 monthly worksheet (floridaphysics repo). The TG-224 daily template is kept
  but not scheduled. In the seed (Brook, 2026-11-20) the instruction-only steps of the daily list are directions
  (the seven setup steps of Setup and Safety; seventeen in Mechanical and Imaging for the block below them; "Retract panels A
  and B.", "Go to MyQA…" and "Deliver the beam." for the Sphinx Measurements section), tests share rows (2026-11-26:
  delivered MU with beam time; chamber, electrometer, their factors and the overall factor on one line; before that: chamber and
  electrometer with their factors, Charge [nC] with Dose [cGy], the coincidence X offset with Y), block 2.02
  is "Mechanical-to-kV/kV Isocenter [cm]" (X, Y, Z, 3D), 2.03 "Mechanical-to-CBCT Correction Vector [cm]" (baselines
  X −5, Y −1, Z +4.5 cm, Warning ±0.15, Action ±0.2, from Brook; fifth step "DO NOT APPLY Correction") and 2.04
  "Mechanical-to-kV/kV Correction Vector [cm]" (X, Y, Z and a 3D like 2.03's; the same baselines and limits as 2.03,
  on Brook's word; its steps end with recording the vector and then applying the correction), and nothing
  outside the Sphinx measurements reads in mm (Brook: "if there are mm anywhere in that queue, it shouldnt be there";
  the Sphinx values stay in mm until Brook says otherwise: export, baselines, limits and history are in mm). An
  existing install renames and switches them in Setup QA. GTR5's exports carry nine spots; only six are on the list (open question).
- Eyeline GTR4 — Proton eyeline. One `Eyeline Daily QA` list (PDD / Output (partial) / Imaging / Safety).
- TrueBeam — Linac (daily per Penn list + `SRS QA – TrueBeam` as needed). Linac 1 (Elekta Synergy), Ethos.
- Big Bore CT (7064) — CT simulator: `Bigbore CT Daily template – Big Bore CT` and `Monthly QA – Big Bore CT (TG-66)` (Brook,
  2026-12-01: "Heres the monthly ct excel which I HATE and we need to completely redo"; from `CT Monthly QA_November 2026.xlsx`,
  sheets P1–P3BB). Sections Lasers (LAP: Console / MIM / Rotation per slice), Table (level readings (i)/(ii) at H4, H1, F2 → the
  largest |mean| roll and pitch; tabletop on CT; travel readings → | |ruler| − |display| |, Action ±1 mm longitudinal, ±3 mm
  vertical, the workbook's working value and its note, though its cover sheet says 1 mm), Catphan (spatial integrity, CT number per
  insert with the 2019-10-07 Big Bore baselines, high-contrast resolution ≥ 4, slice thickness = shift × tan 23° / slices against
  1 mm), Philips QA phantom (Quick IQ check; the workbook's min–max ranges as centre ± half-width, the centres those of the
  RadMachine daily list; its units too) and Safety. Only Action limits (the workbook has one tolerance per test). Never copy
  the workbook's login cell (P2 Geometry). The PET CT #40082 parts of the workbook were broken (#REF!) and are not carried.
  Brook's answers (2026-12-02): vertical travel "±3 mm, as judged"; "Keep both" Console and MIM; Quick IQ "Average only"
  (its direction says average); "Yes, add it live".
  MRI Sim — MRI simulator (placeholder).

## Brook's preferences — how it must look and behave

These were stated directly (2026-10-22) and override older notes. Check every change against them.

- **Wording:** PASS / WARNING / ACTION; limits "Warning ±" / "Action ±" (never Tolerance/Action or Warn/Fail).
  "Δ", never "delta". Title case in chart text; statistics "Mean … ± … · 95% CI … · N … · Range … · Biggest
  Outlier … on <date>". A list is "Schedule"d on machines; "Duplicate" makes a separate list under a new name.
- **Look:** calm — no vertical rules, no zebra, no orange direction blocks, no boxes or colour on axis letters
  (X/Y/Z, Pitch/Roll/Rotation are plain text; only chart lines are coloured). Directions are one quiet line under
  the test (full text on hover). Large fonts (base 16 px). Nothing scrolls sideways. Never show "null",
  "undefined", "[object …]" or "unitless". Keep words to a minimum (the boss called an earlier layout "too busy").
- **Tables** (Perform QA and Machine Trends share the layout): `# · Test/Energy/Axis · Unit · Baseline ·
  Measured/Latest · Result · Comment · History · (30 days) · Trends`. Per-energy/spot measurements are
  one titled table with one row per energy ("Spot 1 · 226.4 MeV" on one line); X/Y/Z (+3D) likewise, no lines
  between its rows. One sequential number per block, centred in the # column, identical on both pages
  (`blockNumbers()`). One decimal count per table. History = dates in a header row, values in equal slots under
  them, only as many as fit one line. A numeric result's deviation follows its verdict chip in plain brackets,
  "PASS (Δ +0.30 mm)" (Brook, 2026-11-04: no Deviation column); hidden on phones. Comments behind a
  pencil icon. Yes before No.
- **QA form (Brook, 2026-11-19; overrides the notes above where they differ):** columns in the order `# · Test · Baseline ·
  Measured · Unit · Result · History · Note · Trend` (`QA_COLUMNS` in `app.js`, one list for headings, rows, widths and
  the Columns box). The QA form starts without History; a saved run keeps it. **Columns** lets each person show, hide
  and reorder (kept in the browser per person and page; #, Test, Measured and Result always show). Process and
  procedure instructions are in info bubbles, not on the page: Protocol button, ⓘ beside a test or group title, the
  import ⓘ; PBS daily steps show a short label (`QA_STEP_LABELS`, draft wording) with the instruction in the ⓘ. One
  names row per section; a group's title is a band with its limits. An X / Y / Z group (and its 3D) is ONE row, the
  axes side by side (Brook, 2026-11-19: "put all in one row"; per-energy groups stay one row per energy). Finish Gantry 1 (GTR1) before expanding to other
  machines. floridaphysics.com sizes these columns by `col[data-col]` in its `site-overrides.css`: keep the keys.
- **QA form, round 3 (Brook, 2026-11-20):** setup steps that are only instructions are **Directions**, not Yes / No
  rows: a popout list behind the ⓘ beside the section's title ("instead of things to select yes or no on"), or
  behind the ⓘ of the test or group below them ("2.01 should be the instructions for Room lasers, and 2.03 and 2.04
  … for Mechanical-to-kV/kV Imaging Isocenter"). A list item becomes one in Setup QA (Result Type "Direction:
  section" / "Direction: test below": a Text item carrying `[direction: section]` / `[direction: next]`, no number,
  nothing recorded; `directionKind`, `sectionDirections`, `item.steps`). A test's ⓘ cites its report (TG-224, TG-142,
  TG-198, MPPG 8.a/8.b) from its Reference (below): never guess a citation; Brook or the reviewing physicist supplies
  it. (The Columns popout of this round became the Column Chooser, below.) A heading can be dragged left or right in the table. A group's
  Warning / Action (and baseline) sit under its black name at the left of the title band, never at the far right.
  Energy labels sit at the left under the group's name (no wide blank under the name). A titled block reads as ONE
  test ("all of this is 2.02 … it should look like a block not two rows broken up"): its number beside its name
  (`.measure-n`), no band behind the name and no line between the name, its limits and its fields; axes with their own
  baselines are named on the limits line. A test's ⓘ is one combined list (the directions above it, then its own
  direction as the last step), never steps plus a separate Directions box. On an X / Y / Z row each field reads
  "X: [ ]" (letter beside its box; "I want X: [] Y: [], and Z:[] on each of these rows"), and the whole block is
  marked on hover, its name line too.
- **QA form, round 4 (Brook, 2026-11-20 evening):** tests on one row ("Same row as the test above") are a row of the
  table, "lined up as if they were aligned in an Excel table": the last test is the row's value (Baseline, Measured,
  Unit, Result in their columns), the ones before it are answered beside their names in the Test column, name and box
  on the same line ("Chamber should be on the same line as the Chamber drop down"); shared words are said once in bold
  (`inlineRow`, `joinedNames`). "Whenever theres nC and cGy, keep it on the same row." An X / Y pair is a titled block
  like 2.02: "3.20 Isocenter Coincidence [X-ray vs. Proton Beam] and then … X: [] and a Y: [] on the row below". The
  Sphinx import is the first row of the Sphinx Measurements section and reads "Import Sphinx Measurements"; what Sphinx
  measures (homogeneity and the coincidence offsets too) is filled from the file. The **Column Chooser** is "like there
  is in Mosaiq and in Aria": a small window over the page (its button, or a right-click on a heading), names dragged to
  reorder or onto a heading, a heading dragged in to hide (`openQaColumnChooser`). A test's **Reference** is a
  `Reference:` line of its field, edited in Setup QA's test form and shown last behind the ⓘ (`referenceOf`,
  `withReference`); the seed's are the department's own TG-224 notes, unverified against the report. Setup QA: ＋ Test
  and ＋ Block on each section's title. A saved run draws tests on one row the same way (`inlineRun`; Brook, 2026-11-25),
  and an X / Y pair as rows of their own like its X / Y / Z rows (`runRows`). Brook does not like cm and mm mixed in one
  list: open, see "Waiting on Brook".
- **Monthly form (Brook's meeting notes, 2026-11-25; the proton monthly list, from the GTR5 monthly worksheet):** "Compress",
  "Make it tabular", "Range / Output / XRV / Sphinx", "Go back to look at the excel sheet". A list's own repeated
  measurements are one table: names "<what> – <energy> MeV[ – <which>] [unit]" or "<what> — G<angle> [unit]"
  (`listMeasureParts`, `tableParts`); several values per row are a matrix, a column per value with a head row saying the
  baseline and limits its tests share (`matrix` in `measureTable`; output charge and dose on one row, spot QA's four
  values). Never widen `measureParts` for this: it also decides which fields a Sphinx import fills and locks. Brook
  (2026-11-26, of the spot QA matrix): "this looks good, I like things like this". The seed's list (2026-11-26) has
  sections of its own, in Brook's order: 3 Isocentricity / XRV ("in dosimetry, not mechanical"), 4 Range / Zebra,
  5 Spot Characteristics / Sphinx, 6 Output, then 7 Imaging; couch translation X / Y / Z is one line, couch pitch /
  roll / yaw one line, the couch isocentricity ranges and the maximum radial displacement one line (the maximum last);
  the chamber and N_Dw, k_Q, k_s, k_pol are one line, from Equipment. Still open: a Sphinx file that fills the spot
  table ("upload a sphinx file and read in all these numbers automatically") and an XRV file reader ("there's a file
  that gets uploaded and read in for that as well"): each needs a sample export and how its numbers map to the tests,
  never guessed; the spot tests' directions still say Lynx (from the worksheet) under a section named Sphinx;
  "Take default off" (Brook had no preference which); "Add in TG 224" (the tests carry a "TG-224: …" line; no column
  yet); the same tables on a saved run and in Machine Trends.
- **Equipment (Brook, 2026-11-25: "Put in equipment inventory", "Chamber selection", "Ndw … aren't editable"):** Setup QA,
  More, Equipment (`renderEquipment`, `equipmentModel`, `equipmentSaves`, `equipmentConnection`). Nothing new is stored: a
  list chooses a device with a multiple-choice test tagged `[device: chamber]` / `[device: electrometer]`, and a test a
  device fills carries a `QADerived` lookup with a value per device; the page edits those tests of every list through
  `/api/tests`. One inventory per kind for all lists. Brook chose that a chamber carries all four of N_Dw, k_Q, k_s,
  k_pol. Never put a value in for a device: a connected test is blank until a Physicist types it. A device's value
  shows on the form as typed (`setDerived`), a calculated one to three figures. The seed's monthly list is connected
  (Brook, 2026-11-26: "all of these from monthly should be setup in the equipment spot, not in the monthly input"):
  its chamber is a choice of the sample devices and its four constants are blank look-ups; a list already edited is
  connected from the page. Open: the 22 °C / 1013.25 hPa baselines ("Take default off": Brook had no preference which
  default); serial, calibration date and other equipment (Zebra, XRV-124) are not held.
  A column per quantity, not per test (Brook, 2026-12-03: "for equipment inventory, the Ndw is the same thing as the
  calibration factor"; `DEVICE_QUANTITIES`, `unitScale`): a chamber's N_Dw is typed once in cGy/nC and written to the
  monthly's "N_Dw [cGy/nC]" and to the PBS daily and Eyeline lists' "Chamber Cal. Factor … Gy/C" in Gy/C (× 10⁷); tests of
  several lists with the same name (less the unit) share a column (the electrometer's calibration factor); a device whose
  lists hold different values shows "differs" (each list's value on hover) and keeps them until one value is typed. The
  lists' tests keep their names; the daily lists' dose has no k_Q, the monthly's has (the formulas are as they were).
- **QA form, round 5 (Brook, 2026-11-26; overrides the notes above where they differ):** "Make this look a lot more
  tabular", "make each row have much less height", "reduce row height all throughout the application", "really we are
  just looking for a much more simplified look", and of the GTR5 monthly worksheet "take inspiration on how tabular
  that is". A test is ONE line: columns `# · Test · Baseline · Measured · Unit · Warning ± · Action ± · Result ·
  History · Note · Trend` (`QA_COLUMNS`; keys `warn`, `action`), the Baseline a number alone; the limits go back under
  the name (`.qa-limits-under`, `.qa-no-limit-cols`) only when both limit columns are hidden or the window has no room
  for them (`fitQaTable.tight`). Tests on one row are one line, every test beside its own name ("the dose [cGy] needs
  to be closer to the actual line item its measuring"; `lineRow`, `lineRun`, `lineLayout`): shared first and last
  words once in bold with the shared baseline and limits under them; the one value a device on the line fills has no
  label of its own. A passing test on a line, or an axis of an X / Y / Z row, shows PASS alone (its Δ on the chip); a
  test on a row of its own still says "PASS (Δ +0.30 mm)". A table of several energies or spots that a file fills
  starts closed, one line with its verdict and the worst row named ("make all the spot characteristics pass fail, with
  the ability to expand the results"; "Anytime there's multiple energies and something is coming directly from an
  excel sheet, I don't want you to show all the energies automatically, allow the user to expand it out, but don't
  automatically show it, I'm trying to reduce the amount of scrolling required"): never open one by itself, not even
  for an ACTION ("Next unanswered" may open the one it lands in). Typed tables stay open. Rows are short everywhere:
  padding and control heights in `app.css` (last block) and in the site's `site-overrides.css` (7b); a phone's cards
  keep their sizes. An X / Y / Z block and an X / Y pair keep their title, limits line and row of axes.
- **QA form, round 6 (Brook, 2026-11-27; overrides the notes above where they differ):** "Make this more cell
  like/tabular … For all QA tests": on a computer a QA table is a grid of cells, a hairline on every side of every
  cell (this overrides "no vertical rules" for QA tables only), and a box a person fills is its whole cell, lightly
  tinted; one filled for them is grey. "Theres way too much white space after the test name label": the Test column
  is only as wide as its longest name, section by section (`qaFitTestColumns`), so the table is as wide as its columns
  and sits at the left of its card; a row of several tests asks for the width that keeps it on one line. "Column
  chooser should be transposed": the columns side by side in the table's order, each name over its tick and its ← →.
  "Each QA list to run should have much smaller row heights": on the Perform QA list a list is one short line, its
  schedule after its name, the pass-rate ring 22 px with its number beside it (not inside: too small to read there).
  A matrix table does not repeat the general headings above its own head row, and its verdicts follow their boxes.
- **QA form, round 7 (Brook, 2026-11-27, later the same day; overrides the notes above where they differ):** "Put the
  X Y Z part on the right side and think about column alignment": a row of several values with a name of its own (an
  X / Y / Z group with its 3D, an X / Y pair, tests on one line under shared words) is ONE row of the table: its number,
  its name in the Test column with its ⓘ and, under the name at the left, the baseline and limits the values share
  (`td.qa-axis-label`, `td.qa-line-label`, `.qa-line-head`); its values in one cell from the Baseline column on
  (`.qa-values-cell`, `axisOwnRow`, `covers` in `layoutQaTable`). No title band above it. The Test column is fitted
  to names: a long line of baselines and limits wraps under its name (`qaFitTestColumns`). On a phone's card the
  row's name is over its values. Then, of the live page in a window about 800 px wide, where X's box had dropped
  under its letter: "do better! on the alignment". An X / Y / Z row is ONE grid, the same for every group (app.css,
  `.qa-values-cell .qa-shared`): a letter's column and a box's column, four times; the letters' columns are as wide
  as "X:" and "3D:", the boxes share the rest equally, so the four boxes are the same size, evenly spaced, and stand
  under one another on every group, with or without a 3D, at any width. A letter and its box are always on one line;
  under them, in the same slot, the verdict (a PASS too) and its Δ, then a baseline of its own; the 3D's ⓘ is under
  its letter (`.qa-has-info`). In a narrow slot a Δ leaves its unit to the block's name (`.dev-unit`, a container
  query) and these boxes have no stepping arrows (they cut a value short in a small box). **Brook's screenshot
  of that day was of a window about 800 px wide (it looks like the app's side pane; Claude's reading, not Brook's
  words): check every layout change at that width first, then wide.** Column Chooser: "Make this look just like the columns that we use,
  and ditch the arrows.": the window is the table's own headings row (`table.qa-columns-table`), a tick under each
  column that can be hidden, no arrow buttons; a heading is dragged left or right, or onto a heading of the table,
  and ← → move the heading that has the keyboard. "I want anything you can/should put numbers in to be light blue":
  every box a person fills in a QA table is light blue (`--qa-entry`), in a cell of its own or beside its name; one
  filled for the person (calculated, from a file, a device's value) stays grey; Yes / No buttons are not tinted.
- **QA form, round 8 (Brook, 2026-11-29; overrides the notes above where they differ):** "Do a much better job on aligning
  these things", of rows 3.01–3.03 of the PBS daily form in a window about 800 px wide, where each test's box sat wherever
  its name ended. Tests on one row ("Same row as the test above") are one row of the table (one number, one Note, one
  History, one Trend) whose one cell (Test to Result) lays each test out as a line of its own on the table's columns
  (`lineGrid`; `qaLineColumns` reads the column widths from the headings into `--qa-line-cols`): name under Test, baseline,
  box, unit, Warning ± / Action ± and verdict under theirs, hairlines as between cells, the box filling the Measured cell
  as in a row of its own. This replaces "tests on one row are one line" (round 5) and the titled line's label cell and
  values cell (round 7); X / Y / Z rows and X / Y pairs are unchanged. Words the names share are a title at the left of
  the names (`.qa-line-head`), on a line of its own above them when there is no room beside them (`qa-line-stacked`,
  decided in `qaFitTestColumns`). A device's chooser is a cell beside its name; the one value it fills is on its line
  under Measured. The Sphinx acquisition date and time is a textarea that takes a second line in a narrow column.
  Asked whether a wide window should put such a row back on one line, Brook chose (2026-11-29) "Yes, keep it": one
  line per test at every width.
  A closed table's toggle is a plus sign, a minus when open (Brook, 2026-11-29: "Instead of show, just use a plus
  sign"); its name for a screen reader and on hover is still "Show the results" / "Hide the results".
  X / Y / Z groups (with their 3D) and X / Y pairs are drawn the same way (Brook, 2026-11-29: "X Y and Z should still
  look tabular"; `axisLines`): the group's name with its ⓘ at the left, then a line per axis with its baseline, box,
  unit, limits and verdict in the table's columns; limits the axes share once under the name. This replaces round 7's
  X / Y / Z grid and its label cell (`td.qa-axis-label`, `.qa-values-cell`), whose styles are removed.
- **Round 9 (Brook, 2026-11-30; overrides the notes above where they differ):** "much more simplified of a minimalist
  design", "it looks too busy", "I don't know what these buttons do". A saved run's head: "← Review QA" above the title, one
  line of date · time · who (· imported file), one line of result chip, review chip and "N of M unanswered", then any
  notes; buttons Download PDF and More (Column Chooser, Download Excel, Move to Trash, in words; `actionMenu`,
  `qaTrashAction`). No Protocol button on the QA form ("Get rid of this protocol button"; a PDF per test, when Brook gives
  one, goes on the test's own line). A test's ⓘ window is headed by its number and name ("this should say the test
  number") and shows its directions as plain lines, no Directions box. A section's number is plain text (site
  `site-overrides.css` 6). The proton monthly list's directions are only the worksheet's "Setup / condition" line ("take
  out any of the parts that you imagined"; Door interlock: "Open treatment room during room delivery- verify beam
  terminates."); the live list was changed the same day on Brook's yes (103 tests, text only; backup
  `~/Documents/gatorqa-backups/2026-11-30-live-before-monthly-directions.ddb-items.json`). Perform QA list: every row one line
  (`compactDate`), in few words ("too messy with too many words": `shortListName`, `statusWords`; the machine's row is its
  name; no schedule after a list's name; "—" for a list never run; full wording on hover; sort arrows only on hover). A closed table's line shows its worst verdict alone; the rows out of limits are on hover. Machine Trends:
  Warning ± / Action ± columns in each summary table ("shown in the same way they are shown for perform QA"), Export CSV
  on each values table, one quiet line for a value left off the plot. A Directions column (`directions`, `QA_COLUMNS_NEW`),
  off by default even for people with a kept column choice. The PBS daily list has Equipment as section 3 (the chamber
  row), Sphinx Measurements 4, Final safety checks 5, built in and on the live site (2026-11-30, on Brook's yes: 75 tests'
  text and the list's order only; backup `~/Documents/gatorqa-backups/2026-11-30-live-before-equipment-section.ddb-items.json`). Asked for, not built
  yet: images dropped into directions; a PDF per test (both need file storage behind the API); a CT monthly list
  (Brook is sending an Excel sheet for it; the CT 1&2 procedure and Brent's CT3 notes are in Brook's Downloads folder). Equipment is
  a button at the bottom of Setup QA beside Manage machines, opening its own page (Brook, 2026-11-30, after a day as
  Setup QA's first section, open and then folded: "I liked the equipment button being at the bottom next to manage
  machiens"). The proton monthly's spot
  characteristics are the daily's 42 Sphinx readings ("For the sphinx, just assume its the same as the daily"; "Yes, same
  as daily"), one Sphinx file per run, replacing the worksheet's 24 G0 / G90 spot cells.
- **XRV and Zebra files (Brook, 2026-11-30: "we need to be able to load in the XRV excel files and Zebra csvs to import
  in"; "just tell us pass fail and then allow expansion, just like the daily"):** read in the browser (`QABeamFiles`,
  `beamFileRole`, `beamFileCard` in app.js; no API change), each import under its section's title on the proton monthly
  form; the fields they fill are "from file" and their tables start closed. XRV: the BeamWorks Isocenter Macro workbook
  (.xlsm; several, one per energy, as GTR5 makes them); a beam's value is its 3D distance from the target isocenter
  (BeamWorks' Target Distance), an angle's the largest of its beams' (Brook: "Yes, 3D max per angle"; the worksheet: "Max
  |ISO difference| over the full energy sweep at this gantry angle"), the max over all angles the largest beam in the
  file(s), no longer calculated from the rows; G240 and G300 added (Brook: "Add G240 and G300"); angles a list lacks are
  named. Zebra: the MLIC CSV export (one per energy, no energy in it); R90 is GatorQA's own reading of the "Curve gains"
  curve (90 % of a parabola peak, linear between channels), to be compared with the Zebra software's; each curve's
  energy is guessed (baseline, else last result, else Bragg–Kleeman 0.0022·E^1.77 cm, in order, each energy once) and
  checked in a window before anything is filled (Brook: "Make assumptions and then let me verify on import"). Brook's
  sample exports (GTR2, 2026-11-12) stay out of the repo; tests use synthetic files (`tests/test_beam_files.cjs`). The live
  list has G240 / G300 (tests 766, 767) and the max from the file, on Brook's yes (backup
  `~/Documents/gatorqa-backups/2026-11-30-live-before-xrv-angles.ddb-items.json`). Chart keys name their bands with numbers
  when the series share them ("This should have numbers?").
- **≥ / ≤ limits and the monthly Imaging section (Brook, 2026-11-30: "Add ≥ / ≤ limits", "Rebuild imaging like it", CBCT
  "All five" protocols, its limits "Leave blank for now", the low-contrast unit "Yes, %"):** a one-sided limit is a rule
  in the test's description, `[rule: at-least]` / `[rule: at-most]` (chosen in Setup QA's test form, "Limits are");
  the Action value is the threshold, no Warning, no baseline needed, no Δ; shown "≥ 2.5" under Action ±, judged PASS /
  ACTION in `portal/qa.py` (`ONE_SIDED`), `docs/local-backend.js` and app.js (`criterionOf`, `limitCellText`,
  `withCriterion`); a chart draws the threshold and shades the side beyond it. List tables may be named
  "<table> · <row>[ · <column>] [unit]" (`LIST_ROWS`; rows in the list's order). Section 7 Imaging is the G5 imaging
  monthly sheet: 7.01 Low contrast (OB1 / OB2 / Nozzle: visible disks, last visible disk contrast [%] Action ≤ 2.8),
  7.02 High contrast resolution [lp/mm] Action ≥ 2.5, 7.03 CBCT (22 rows × Default, Head ND, Thorax ND, Ped ND, Pelvis ND,
  the sheet's baselines, no limits: blank for now, recorded, not judged; Brook, 2026-11-30: "Leave the CBCT limits blank
  for now"); a matrix cell's own baseline is greyed in its empty box. Units are the sheet's or
  confirmed (HU inserts; mm slice thickness and D1–D7; Brook, 2026-11-30: "Keep HU and mm"); high / low contrast and the
  uniformity rows have none, and stay
  blank for now; the sheet's unlabelled "center", "12 oclock"… rows are the uniformity module's ROIs, named "Uniformity,
  centre" and so on (Brook, 2026-11-30: "Uniformity rows are ROIs, leave units blank for now"). GTR1 and GTR2 use the
  same imaging rows as GTR5 (Brook, 2026-11-30); the list's baselines are the G5 sheet's, a machine's own go under
  "Values for". The live
  list was rebuilt the same way on Brook's yes (tests 768–886; the 11 old imaging rows left the list, their tests and
  GTR5's 11 recorded values untouched; backup `~/Documents/gatorqa-backups/2026-11-30-live-before-imaging.ddb-items.json`),
  after the API deploy that judges the rule.
- **Overnight polish (Brook, 2026-11-30: "keep working on cleaning it up through the night to make it as professional
  and sleak as you can"; display only):** list tables say dates "Nov 27" (`tableDate`, `compactDate`; the whole on hover)
  and review chips "Awaiting therapy" (`reviewChip(run, true)`), so a row is one line; chips in `.fixed-table` do not
  wrap, so keep their text short; "Due in 1 hour" (`dueIn`); empty lists are one quiet line (`.empty`); an overdue row's
  mark is an inset shadow; History chips show the number alone (the unit is in its column and on hover); a pass-rate
  ring's % is a small span (`.trend-pass-pct`); a chart's date ticks print each date once; a device's box says "from
  device"; the Dashboard's frequently used lists are one line each; import file choosers are styled buttons; page lines
  in few words (Setup QA, the list editor, Equipment, Tests, Data Administration); Machine Trends keeps the chosen list's
  name for a screen reader only. The site: "NOTE" / "TREND" headings fit (site-overrides.css), roles said once on Data
  Administration (site-backend.js).
- **Machine Trends (Brook, 2026-11-04):** one QA list at a time (the one with the most runs in the period unless a
  link names one); numbers to 2 decimal places; distal depth and spot position first under "Key checks"; spot
  position as X and Y panels in Δ from each result's baseline. Machine Trends and its CSV export load the period in
  parts (machineHistory); never ask for a machine's whole history in one reply.
- **Charts:** views "Absolute <unit>" and "Δ from Reference", unit unchanged between them; several series in
  Absolute = stacked subplots. Lines join dots; green band inside warning, orange strips warning→action; the axis
  spans twice the Action limit on each side of the reference (twice Warning where there is no Action), stretched only by
  a result beyond it (Brook, 2026-11-30: "if the action level is +/- 1 mm, the y axis default should be +/- 2 mm"; it was
  out to Action with the same margin, 2026-11-25); calendar x-axis with a line per month; HTML key under the chart; biggest outlier ringed; click a
  dot to show date, value, Δ. Pass-rate rings: thick, green/red only, small number inside; per test ("30 days"
  column) and beside each machine's last result on the Dashboard; never a row of rings at the top. (On the Perform QA
  list the ring is small with its number beside it: round 6.)
- **One QA list object (Brook, 2026-10-22, emphatic):** Setup QA, Perform QA and Machine Trends all read the same
  list row; a list is scheduled on machines directly (never copied per machine). Default baseline / Warning / Action
  live on the list; a machine's own values are overrides on its schedule, edited with "Values for" in the list
  editor. Never reintroduce per-machine copies, templates-vs-instances, or auto-sync. Numbering is `blockNumbers`
  everywhere (editor, Perform, Trends).
- **Lists and actions:** Setup QA has a QA Lists table (✎ left of the name; ＋ schedule on machines, 🗑 delete,
  ⋯ Duplicate / Re-evaluate / Archive; Scheduled On chips) and a Machine Schedules table grouped by machine
  (Machine Values count; ⋯ Set Active/Inactive, Values for this machine, Schedule and import folder).
  Perform QA: green ▶ before every list (no Start column), due lists first, Mark in Progress button (saves the draft; Brook renamed it 2026-11-04), frozen title row;
  no runs-waiting-for-review list there (Brook: "I just want to perform QA"; they live on Review QA).
  Tabs: ⌂ (Dashboard, icon only) · Perform QA · Review QA · Setup QA · Machine Trends · Data Administration — no
  Machines tab (machine pages open from Setup QA names).
- **Data rules:** "QA Performed By" starts as the signed-in user; other text fields carry forward the last recorded
  value (no fixed defaults). Monthly lists are due on the last day of the month; daily at 6:00 AM on weekdays.
  Sphinx-measured fields are read-only and filled from the export (acquisition date/time too). Records store inputs
  and derived values (kTP, dose, 3D, Δ, verdicts) plus the template version; Re-evaluate is an explicit, logged
  admin action. Keep localhost and the GitHub page in sync and verify the live files after every push; one-line
  CHANGELOG entry per commit.

## Waiting on Brook

DQA3 sample export and MPC results format (TrueBeam importers), the Dose Pro procedure, the TG-66
daily table (CT Sim tolerances), and the MRI daily items. PBS daily list: whether the Sphinx values (export,
baselines, limits, history in mm) should be shown in cm like the imaging checks, or the imaging checks in mm (never
converted silently); the sign of the 2.03 / 2.04 baselines (Brook gave X −5, Y −1, Z +4.5 cm; the department's TG-224
daily list expects +5, +1, −4.5 cm); the 2.03 / 2.04 limits (±0.15 / ±0.2 cm) against that list's "couch translational
motion < 1 mm"; references for the checks that have none; and checking the seeded references against TG-224 itself.
Proton monthly list: whether the spot tests' directions should say Sphinx (they say Lynx, from the worksheet); the real
chambers and their N_Dw, k_Q, k_s, k_pol (typed under Equipment by a Physicist); a check of GatorQA's Zebra R90 against
the Zebra software's; the R90 baselines per energy and machine.

## Portal updates agreed with Brook (2026-10-22)

- Automatically publish requested portal edits to GitHub and Pages after checks; verify live files.
- Favor therapist ease and low cognitive load: one shared template, simple machine selection, explicit exception labels.
- A machine may exclude shared tests or add machine-only tests without copying the list. Selection is stored on the assignment; template changes remain live. Do not rewrite historical results.
- Setup uses QA Template Lists; row controls are pencil, vertical three-dot menu, name. No Actions column. Activation is per machine; display Active/Inactive beside the name, not repeated beside the toggle.
- HDR Flexitron has Daily QA and Source Exchange QA on demand. The seed lists are empty until approved departmental checks are supplied; do not invent clinical tests or limits.
- Additional regression checks: `node tests/test_autosave.cjs` and `node tests/test_report.cjs`.

## Machine Schedules controls (2026-10-23)

Machine schedule rows have a three-dot menu before a plain list name; no left pencil or shared-test Edit link. The schedule description has its own pencil on the right for frequency/import-folder editing. Menu actions are Active/Inactive, Set tolerances for this machine, Duplicate, Re-evaluate, Archive, Delete. All actions affect only that assignment. Duplicate snapshots the effective machine list and starts inactive; deleting a schedule with recorded results is refused. Archive is reversible and preserves prior activity, membership, values, and history. Shared tests are edited only from QA Template Lists.

## Dashboard and template creation (2026-10-23)

- Show one machine at a time in Machine Trends, defaulting to GTR1. Use organized expandable measurement rows, omit spot numbers in display labels, group same-energy X/Y on one graph, and link insights to their graphs. Keep locally calculated, explained pattern insights. Do not label these as external AI or clinical conclusions.
- Keep file settings behind a gear; reuse existing per-list import folders and remember per-machine export folders on this browser/computer. Multi-machine mode labels the machine used for file operations.
- New QA Template List is the creation label. Offer existing departmental starters, blank lists and reviewed Excel/MyQA checklist exports. Native PLD parsing awaits a representative file; do not claim it is implemented. Never infer clinical limits from ambiguous text.

## Responsive home and machines (2026-10-23)

- Home is a 2×2 Proton/Photon/Brachy/Simulation card layout on desktop, stacked on phones. Show each machine's active Daily/Monthly/on-demand QA, not only its daily list.
- Use fluid screen width on Setup and Review and larger readable fonts. Verify desktop, tablet and phone widths without horizontal overflow.
- Linac 1 is removed from active defaults. Machines without runs may be deleted; machines with history must be retired. Preserve shared templates and history. Never re-add a deleted seeded machine automatically.
