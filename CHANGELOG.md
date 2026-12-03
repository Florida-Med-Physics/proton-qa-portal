# Changelog — Physics QA Portal (proton-qa-portal)

All notable changes to this project are recorded here, newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). No version has been tagged yet. The suggested first tag is `v0.1.0`, once the host-PC deployment has been tried.

**How to keep this file up to date:** with every commit, add a one-line, plain-language entry under **Unreleased**. When you cut a release, rename **Unreleased** to the new version number and date, and start a new empty **Unreleased** section above it.

Entries marked **[Physics review]** change QA tests, tolerances, templates, or how results are judged, so a qualified medical physicist should review them before relying on the change. This software is not validated for clinical use.

## [Unreleased]

- **[Physics review]** Equipment: a chamber's N_Dw is the daily lists' chamber calibration factor (Brook, 2026-12-03: "the Ndw is the same thing as the calibration factor"): one column, typed once in cGy/nC and written to the PBS daily and Eyeline lists in Gy/C (× 10⁷); the electrometer's calibration factor of both daily lists is one column too. Lists that hold different values for a device show "differs" and keep their own until one value is typed.
- Big Bore CT monthly list: the Quick IQ check asks for the average values (Brook, 2026-12-02: "Average only").
- **[Physics review]** Big Bore CT monthly list (2026-12-01), redone from the department's CT Monthly QA workbook: lasers, table, Catphan, Philips QA phantom and safety in 70 tests; the workbook's level, table-travel and slice-thickness calculations are done on the form; its limits as written (the Philips phantom's ranges as centre ± half-width), scheduled monthly on Big Bore CT (7064).
- Polish, third round (2026-11-30): an import's file chooser is a button like the app's others (Sphinx, XRV, Zebra); Equipment, Tests and Data Administration say what they are in a few words.
- Polish, second round (2026-11-30): a chart of a day or two dates each tick once; a pass-rate ring's "100%" fits inside it (a small %); a device's value box says "from device", not "calculated"; the list editor's Name box has its width and its Import blocks card its spacing; the Machines page says a list's status in a word or two (the whole on hover) and never breaks a count across lines; the Tests page's groups are in plain words, close together.
- Polish (overnight, 2026-11-30): "Due in 1 hour" (not "1 Hours"); Review QA and Past results rows are one line ("Nov 27", "Awaiting therapy", the whole on hover); empty lists are one quiet line; an overdue row's red mark no longer moves its contents; Setup QA and the list editor in fewer words; Machine Trends does not repeat the chosen list's name; the Dashboard's frequently used lists are one line each; History chips show the number alone (the unit is in its column and on hover).
- Notes: the monthly CBCT limits stay blank for now, values recorded and not judged (Brook, 2026-11-30: "Leave the CBCT limits blank for now"); no list change.
- Notes: GTR1 and GTR2 use the same monthly imaging rows as GTR5 (Brook, 2026-11-30); no list change.
- Notes: the monthly CBCT table's units are confirmed, HU for the inserts and mm for slice thickness and D1–D7 (Brook, 2026-11-30: "Keep HU and mm").
- Notes: the monthly CBCT table's uniformity rows are the uniformity module's ROIs, and its rows without a unit stay blank for now (Brook, 2026-11-30: "Uniformity rows are ROIs, leave units blank for now").
- The live proton monthly list's Imaging section is the G5 sheet's (Brook's yes, 2026-11-30): 119 tests added, the 11 old rows off the list with their results kept; backup `2026-11-30-live-before-imaging`.
- **[Physics review]** One-sided limits (Brook, 2026-11-30: "Add ≥ / ≤ limits"): a test can pass when its result is at least, or at most, its Action value (`[rule: at-least]` / `[rule: at-most]`, chosen in Setup QA's test form); shown "≥ 2.5" under Action ±, judged PASS / ACTION with no baseline or Δ, the threshold drawn on its trend chart.
- **[Physics review]** The proton monthly list's Imaging section is the G5 imaging monthly sheet ("Rebuild imaging like it"): low contrast and high-contrast resolution per flat panel (OB1, OB2, Nozzle; ≤ 2.8 % and ≥ 2.5 lp/mm) and a CBCT table of 22 rows for five protocols with the sheet's baselines, no limits yet ("Leave blank for now"). Tables may be named "<table> · <row> · <column>".
- Equipment is a button at the bottom of Setup QA again, beside Manage machines (Brook, 2026-11-30: "I liked the equipment button being at the bottom next to manage machiens"); the section at the top is gone.
- Machine Trends: the chart key names its bands with their numbers when the series share them, "Within Warning ±2.5 %", "Warning to Action ±2.5 to ±3 %" (Brook, 2026-11-30: "This should have numbers?").
- The live proton monthly list has XRV G240 and G300 (tests 766, 767) and its max over all angles comes from the XRV file (Brook's yes, 2026-11-30; backup `2026-11-30-live-before-xrv-angles`).
- **[Physics review]** The proton monthly form reads XRV and Zebra files (Brook, 2026-11-30: "load in the XRV excel files and Zebra csvs to import in"): an XRV Isocenter Macro workbook fills each gantry angle with the largest 3D beam-to-target distance and the max over all angles with the largest beam; Zebra CSVs fill R90 per energy (GatorQA's own reading of the curve), each curve's energy guessed and checked before filling; their tables start closed with their verdict. XRV G240 and G300 added to the list ("Add G240 and G300").
- Setup QA's Equipment starts folded shut (Brook, 2026-11-30: "Fold it shut at top"): one line, "Equipment" with how many chambers and electrometers and a +; a click opens the cards in place (−), they stay open while the page is redrawn after a save, and are shut on the next visit.
- Equipment is Setup QA's first section (Brook, 2026-11-30: "Equipment still isn't its own section in Setup QA, it should be its own section and pretty high up"): the chamber and electrometer cards, above the QA Template Lists; no Equipment button under More (its page stays, for links).
- **[Physics review]** The proton monthly list's spot characteristics are the daily's (Brook, 2026-11-30: "For the sphinx, just assume its the same as the daily"; "Yes, same as daily"): the six spots' Position X / Y, Sigma X / Y, Skewness X / Y and Intensity, with the daily's baselines, limits and references, filled from one Sphinx file; their section has the Sphinx import and its tables start closed, each line a verdict. They replace the worksheet's 24 spot cells (position deviation, σx, σy, skewness at G0 and G90 for 100 / 160 / 220 MeV). The Sphinx import goes into any section named Sphinx; a list with such a section leaves the file's other measurements out quietly, as the daily does.
- Project notes: the live PBS daily list has Equipment as its own section too (Brook's yes, 2026-11-30).
- A Directions column (Brook, 2026-11-30: "allow the directions to be a column, but default to not choosing it"): in the Column Chooser, off until a person ticks it, on the QA form and a saved run; it shows a test's directions (the steps above it, then its own) in a quiet, smaller text, at most three lines, the whole of it on hover. A person whose column choice was kept before it existed also starts without it.
- **[Physics review]** Equipment is its own section of the built-in PBS daily list (Brook, 2026-11-30: "Equipment should be its own section"): the chamber, its factor, the electrometer, its factor and the overall factor, one row, are section 3 "Equipment", before Sphinx Measurements (now 4; Final safety checks 5). Only their order, section name and template numbers change; nothing about how they are judged. A line row alone in its section takes its cell spacing from a test cell elsewhere on the page, so its names start where the others do.
- The Perform QA list in few words (Brook, 2026-11-30: "This just looks too messy with too many words"): a machine's row is its name alone; a list's name drops "template" and a last part that repeats the machine or its kind ("Monthly QA (TG-224)"), with no schedule after it; its status is a word or two ("Overdue", "Due now", "In 17 hours", "As needed"); a list never run shows "—"; the full name, schedule, status and date are on hover. A table's sort arrows show only on the heading under the pointer or the column it is sorted by.
- A calmer, plainer look (Brook, 2026-11-30: "much more simplified of a minimalist design", "it looks too busy"): a saved run's head is a ← link back, its title, one line of date, time and who, one line of result and review, and two buttons, Download PDF and More (Column Chooser, Download Excel, Move to Trash, each in words); a section's number is plain text; a test's ⓘ window is headed by its number and name and shows its directions as plain lines; the QA form has no Protocol button; each row of the Perform QA list stays on one line (short dates, the full date on hover); a closed table's line shows its worst verdict alone, the rows out of their limits on hover; Machine Trends' summary tables gain Warning ± and Action ± columns, each values table gets its own Export CSV, a value left off the plot is one quiet line, and a chart's axis spans twice the Action limit each side of the reference (stretched only by a result beyond it).
- **[Physics review]** The built-in proton monthly list's directions are only the worksheet's own "Setup / condition" line for each test (Brook, 2026-11-30: "take out any of the parts that you imagined"): the group notes, comment-column notes, "TG-224: …" lines and added sentences are gone; Door interlock reads "Open treatment room during room delivery- verify beam terminates."; its Protocol text is the worksheet's heading. No value, limit or calculation changes.
- X / Y / Z groups (with their 3D) and X / Y pairs look tabular too (Brook, 2026-11-29: "X Y and Z should still look tabular"): the group's name at the left, then a line for each axis with its baseline under Baseline, its box under Measured, and its unit, limits and verdict in their columns, so each axis's own baseline (such as X −5, Y −1, Z +4.5 cm) is in the Baseline column. No test, baseline, limit or judging rule changes.
- A closed table (the Sphinx measurements) opens with a plus sign instead of "Show", and closes with a minus (Brook, 2026-11-29: "Instead of show, just use a plus sign"). Its name for a screen reader and on hover is still "Show the results" / "Hide the results".
- Project notes: Brook confirmed (2026-11-29) that tests on one row keep one line per test in a wide window too.
- A row of several tests lines up with the table (Brook, 2026-11-29: "Do a much better job on aligning these things", of rows 3.01–3.03 of the PBS daily form in a window about 800 px wide). Each test of the row is a line of its own on the table's columns: its name under Test, its baseline, box, unit, limits and verdict under theirs, with hairlines between them as between cells, so every box stands in the Measured column under the boxes around it, at any width and in any column order. Words the names share are said once, at the left of the names (on a line of their own above them when a narrow window leaves no room beside them); a device is chosen beside its name, and the value it fills is on its line. The Sphinx acquisition date and time takes a second line in a narrow column instead of being cut short. No test, baseline, limit or judging rule changes.
- X / Y / Z rows keep their alignment in a narrow window (Brook, 2026-11-27: "do better! on the alignment", of a window about 800 px wide where one box had dropped under its letter). Every such row is one grid: a letter and its box are always on one line, and the four boxes are the same size, evenly spaced, and stand under one another on every group, with or without a 3D. An axis's verdict and its Δ are under its own letter and box (a PASS too), then a baseline of its own; the 3D's ⓘ is under its letter. In a narrow slot a Δ leaves its unit to the block's name. These boxes have no stepping arrows, which had cut a value short in a small box. No test, limit or judging rule changes.
- A row of several values is one row of the QA table (Brook, 2026-11-27): an X / Y / Z group, an X / Y pair and tests on one line under shared words have their number and name in the Test column, with the baseline and limits they share under the name, and their values at the right, from the Baseline column on. Each axis has a slot of its own, so every group's X, Y, Z and 3D line up; a WARNING or ACTION and its Δ go under their own box. The **Column Chooser** is the table's own headings row with a tick under each column and no arrows: drag a heading left or right, or move it with ← → from the keyboard. Every box a person fills in a QA table is light blue; one filled for them stays grey. On a phone's card the row's name is over its values. No test, limit or judging rule changes.
- **[Physics review]** A tabular, shorter QA form (Brook, 2026-11-26). A test is one line: its limits have columns of their own, **Warning ±** and **Action ±**, and the Baseline is a number alone; the limits go back under the name when both columns are hidden or a narrow window has no room for them. Tests on one row are one line with each test beside its own name (the dose beside its box), the words their names share said once with the baseline and limits they share. A table of several energies or spots that a file fills starts closed, as one line with its verdict and the worst row named; a click opens it and nothing opens by itself. Rows are shorter in every table of the application. On an X / Y / Z row a verdict follows its box. Built-in lists: on the PBS daily list, delivered MU and beam time share a line, and chamber, electrometer and the overall factor share a line; the proton monthly list has sections of its own for Isocentricity / XRV, Range / Zebra, Spot Characteristics / Sphinx and Output, couch translation X / Y / Z on one line, couch pitch / roll / yaw on one line, the couch isocentricity ranges and the maximum radial displacement on one line, and its chamber is chosen from Equipment, which fills N_Dw, k_Q, k_s and k_pol (blank until typed there). No baseline, limit, name or judging rule changes; a list already edited in Setup QA keeps its own arrangement. Not built: reading a Sphinx file into the monthly spot table, and an XRV file reader (each needs a sample export).
- QA tables are a grid of cells on a computer (Brook, 2026-11-27): a hairline around every cell, and a box a person fills is its whole cell, lightly tinted (grey when it is filled for them). The Test column is only as wide as its longest name, section by section, so the value cells sit beside the names and the table is as wide as its columns. The **Column Chooser** is transposed: the columns side by side in the table's order, each name over its tick and its arrows. On the **Perform QA** list each list is one short line (schedule after the name, a small pass-rate ring with its number beside it). A matrix table no longer repeats the general headings above its own, and its verdicts follow their boxes. Display only.
- **[Physics review]** Setup QA has an **Equipment** page (More, Equipment): one list of chambers and one of electrometers for every QA list, a row per device and a column per test a device fills, read from the lists' own tests. A device is added, renamed or removed once for every list, and its values are typed there by a Physicist or Admin. **Connect a QA List…** makes a list's test that names the chamber a choice from the page and fills the tests you tick from the chamber chosen, so they are no longer typed on the QA form (the proton monthly list's N_Dw, k_Q, k_s, k_pol). A value a device fills shows on the form as it was typed, not rounded to three figures; a chamber's name has room in the Measured column. Nothing new is stored and no value is made up: a connected test is blank until its value is typed.
- QA form: a list's own repeated measurements are one table. On the proton monthly list, Range R90 (Zebra) and XRV ISO difference are a row per energy or gantry angle with their limits once in the title; Output and Spot QA are a row per gantry angle and energy with a column per value (charge and dose; position deviation, σx, σy, skewness), named once in a head row with the baseline and limits they share. A row of a table has an ⓘ of its own only when it says something the table's ⓘ does not. Nothing recorded or judged changes; a saved run and Machine Trends still list these tests one by one.
- Charts: the vertical axis always takes in the limits that are drawn, out to Action on both sides (Warning where there is no Action limit), with the same margin beyond, so the green band and the orange strips are whole and sit at the same height on every chart; a result beyond the limits still stretches it. It used to stop just past Warning.
- Saved run: tests on one row ("Same row as the test above") are a row of its table, as on the QA form: the last test in the table's own columns (Baseline, Measured, Unit, Result, its note behind the pencil, history and trend), the tests before it beside their names with their value, deviation, baseline, limits and note; shared words said once in bold. They were one merged cell. Tests named for the X and Y of one thing are rows of their own there, like the axes of X / Y / Z, under the one number. Nothing recorded changes; the PDF report is as before. Not validated for clinical use.
- QA form: tests on one row ("Same row as the test above") are a row of the table, lined up with the rows around them (Brook, 2026-11-20: names on the same line as their boxes, "lined up as if they were aligned in an Excel table"). The last test of the row is the row's value, under Measured with its baseline, unit and result in their columns; the tests before it are answered beside their names in the Test column. Words the names share are said once, in bold ("Chamber", "Daily output"), and a unit already in a name is not repeated. They were one merged cell with each name over its box. Tests named for the axes of one thing ("…: X offset", "…: Y offset") are a titled block like X / Y / Z: number and name, baseline and limits under the name, "X: [ ] Y: [ ]" on the row below. Each test is still its own result; nothing about saving or judging a run changes. A saved run's page still shows such tests in one cell. Not validated for clinical use.
- QA form and saved run: **Column Chooser** (Brook, 2026-11-20: "a column chooser like there is in Mosaiq and in Aria") in place of the Columns box: a small window over the page, opened from its button or by a right-click on a heading, that stays open while the form is used and is moved by its title. Tick to show or hide; drag a name up or down to move its column, onto a heading to put it there, or a heading into the window to hide it; ← → still move a column from the keyboard. The choice is kept as before.
- A test's **Reference** (the report its check comes from): a box in Setup QA's test form, kept as a `Reference:` line of the test's directions field, and shown last behind the test's ⓘ on the QA form (a block's ⓘ says its tests' references once). No server or database change.
- Setup QA's list editor: every section's title has **＋ Test** and **＋ Block** (Brook: "create blocks and tests per block"). What is added goes to the end of that section with the section's number and name already in its field, and the list is saved. A block is one numeric test per field under one name (X, Y, Z by default; a limit left blank stays blank). A direction's row says where it shows (ⓘ of the section, or of the test below).
- **[Physics review]** PBS daily list in the starting data: 26 of its checks carry a Reference (Brook, 2026-11-20: "the TG 224 recommendations as they tie to it"), each one of the department's own TG-224 notes in its earlier TG-224 daily list (also in the starting data): laser position accuracy, couch translational motion, X-ray and proton isocenter coincidence, output, distal depth, spot position. Outside the Sphinx measurements they are written in cm, as that list reads. None was checked against the report here: to be verified by the reviewing physicist before it is relied on. New installs and new demo data only.
- QA form, a list with Sphinx measurements: the import is a row of the Sphinx Measurements section, under the section's title and above its tables, named "Import Sphinx Measurements" (Brook, 2026-11-20: "Sphinx Measurement block should come before Import Sphinx Measurements"); it was a card of its own above the section, "Import measurements". Field Homogeneity and the Isocenter Coincidence X and Y offsets read "from file" like the other Sphinx results ("This should come from the sphinx results"): the Sphinx reader already filled them, the form let them be typed too. Lists without a Sphinx section are unchanged. Not validated for clinical use.
- **[Physics review]** PBS daily list in the starting data (Brook, 2026-11-20): "Retract panels A and B.", "Go to MyQA, open your machine QA, connect Sphinx, and measure the background." and "Deliver the beam." are directions behind the Sphinx Measurements ⓘ, no longer Yes / No or Pass / Fail rows, so nothing is recorded for them; Chamber with its calibration factor, Electrometer with its calibration factor, Charge [nC] with Dose [cGy], and the Isocenter Coincidence X offset with Y each share one row and one number. No baseline, limit or calculation changed. New installs and new demo data only; an existing list is edited in Setup QA.
- **[Physics review]** PBS daily list in the starting data, check 2.05 (verify BB alignment): three directions above it, behind its ⓘ, from Brook on 2026-11-20: "Apply the correction vector.", "Reacquire kV/kV.", "Align to the central BB for Sphinx output measurements." (draft wording). The check's own instruction follows them as before. New installs and new demo data only.

- **[Physics review]** PBS daily list in the starting data, block 2.04 Mechanical-to-kV/kV Correction Vector: a calculated 3D beside its X, Y, Z, set up as block 2.03's is (the same formula over its own axes; baseline 0; recorded, not judged), as asked by Brook on 2026-11-20. New installs and new demo data only.

- **[Physics review]** PBS daily list in the starting data, block 2.04 Mechanical-to-kV/kV Correction Vector (Brook, 2026-11-20): the same baselines and limits as 2.03 (X = −5 cm, Y = −1 cm, Z = +4.5 cm; Warning ±0.15 cm; Action ±0.2 cm), and its steps end with "Record the correction vector from the isocenter before moving the couch." and then "Apply the recorded correction vector and move the couch." (that step was below the block, with the check after it; the first was the block's own direction). New installs and new demo data only.

- **[Physics review]** PBS daily list in the starting data, Mechanical and Imaging (Brook, 2026-11-20): block 2.03's fifth step is "DO NOT APPLY Correction", in place of its direction "Record the correction vector only. Do not move the couch."; the four steps before the gantry-90 kV/kV block (select the Daily QA field, move the gantry to 90°, insert panel A, acquire kV/kV) are that block's directions and the step after it (apply the correction vector) is the direction of the check below it; the block is **Mechanical-to-kV/kV Correction Vector [cm]** (2.04; X, Y, Z; was "[kV/kV - Gantry 90°] Correction vector"). It has no baselines or limits yet, so its values are recorded, not judged. New installs and new demo data only.

- QA form (display only): on an X / Y / Z row each field reads "X: [ ]", its letter beside its box; the unit is in the block's name. The whole of a titled block is marked while the pointer is on any part of it.

- **[Physics review]** PBS daily list in the starting data, block 2.03 Mechanical-to-CBCT Correction Vector: baselines X = −5 cm, Y = −1 cm, Z = +4.5 cm, Warning ±0.15 cm, Action ±0.2 cm, as given by Brook on 2026-11-20 (the axes were recorded without limits before). The block's 3D is unchanged (baseline 0, recorded, not judged). New installs and new demo data only.

- QA form (display only): a titled block (X / Y / Z, per energy) reads as one test. Its number is beside its name, where the # column's numbers are; the name line has no band and no line under it; its limits are under the name. Axes with baselines of their own are named on that line ("Baseline X = −5.0 cm, Y = −1.0 cm, Z = +4.5 cm · Warning ±0.15 cm · Action ±0.2 cm"). A test's ⓘ is one list: the directions above it, then what the test itself says as the last step, with no separate Directions box.

- **[Physics review]** PBS daily list in the starting data (`PBS DailyQA Template - Sphinx`), Mechanical and Imaging: the kV/kV block is **Mechanical-to-kV/kV Isocenter [cm]** (2.02; X, Y, Z and their 3D; was "[Ortho - kV/kV] PPS 2 XRAY Offset") and the CBCT block is **Mechanical-to-CBCT Correction Vector [cm]** (2.03; was "[CBCT - Pelvis SFOV ND] Required Correction Vector"). The four steps between them (move the couch at TCS, retract panel A, acquire the CBCT, get the correction vector with Auto) are the CBCT block's directions, behind its ⓘ, and are no longer answered or recorded. The room lasers check reads "less than 0.2 cm" (was "2 mm"; the same distance). Baselines and limits are unchanged; the default limits table knows the kV/kV axes by both names. The Sphinx measurements stay in mm, as their export, baselines and limits are. New installs and new demo data only: a list that already exists is not changed.

- Setup QA: a test renamed, or moved to another category, stays the input of the calculations that used it (a block's 3D, a correction factor). Their rules name their inputs, so they are re-pointed in the same save, from the list's own Save and from a test's Edit box. Before, the calculation lost its input and a run could not be saved until the rule was set again.

- **[Physics review]** PBS daily list in the starting data (`PBS DailyQA Template - Sphinx`): ten steps that are only instructions are directions and are no longer answered or recorded. The seven setup steps of Setup and Safety (connect the electrometer, launch myQA, place the H-index bar, set up Sphinx, remove the range shifter, connect the chamber cable, send the QA chart to TCS) are the section's, behind its ⓘ; its fields are 1.01 to 1.07. In Mechanical and Imaging, "Use the hand pendant → Set-up…" is behind the ⓘ of the room lasers check (now 2.01), and "Insert panels A and B." and "Capture kV/kV images…" behind the ⓘ of the PPS 2 XRAY Offset group (now 2.02); the tests after them are renumbered. New installs and new demo data only: a list that already exists is not changed (its steps are switched in Setup QA, Result Type).

- **[Physics review]** QA lists: a direction can belong to the test below it (Setup QA, Result Type **Direction: test below**; the earlier kind reads **Direction: section**). The QA form shows it behind the ⓘ of that test, or of its group (X / Y / Z, per energy); several in a row above one test are its steps, in order. One with no test below it in its section is listed with the section's. Stored as a Text item carrying `[direction: next]`; no number, nothing recorded. No list is changed by this entry.

- **[Physics review]** QA lists: a list item can be a **Direction** (Setup QA, Result Type). The QA form lists a section's directions, in order, behind an ⓘ beside the section's title instead of drawing a row for each; a direction has no number and nothing is entered or recorded for it. It is stored as a Text item carrying `[direction: section]`, so saving and judging a run are unchanged, and switching the Result Type back makes it a test again. No list is changed by this entry. QA form (display only): the **Columns** box is a small box under its button with ← → to move a column, and a column's heading can be dragged left or right in the table; a group's limits sit under its name at the left.

- QA form (display only): an X / Y / Z group, with its 3D, is one row. The axes sit side by side, each with its own answer, verdict and note; the group's title carries the baseline and limits they share; the row's Trend shows every axis, and History (when shown) a line per axis. A group's quick trend no longer squeezes the table (its cell spanned one column too many). Phone cards and a saved run are as before.

- QA form and saved run (display only): the columns read # · Test · Baseline · Measured · Unit · Result · History · Note · Trend, and a **Columns** box lets each person show, hide and reorder them (kept in the browser, per person and per page; #, Test, Measured and Result always show). The QA form starts without History. Each section names its columns once, X / Y / Z and per-energy groups sit under a title band with their limits, and instructions moved off the page behind a click: the protocol (a **Protocol** button), a group's directions and the import notes (ⓘ), and the PBS daily steps, which show a short label with the instruction word for word in the ⓘ, on hover and on a click. Phone cards are unchanged. **[Physics review]**: the short step labels (`QA_STEP_LABELS` in `app.js`) are draft wording.

- Sphinx import takes `review: false` (both builds): the run is judged by the list's limits like any new import but is recorded without a review step (Historical import), so the scheduled folder import can fill in trending without anyone approving every daily file. Manual imports are unchanged. **[Physics review]**: auto-imported runs no longer pass through therapy or physics review.

- Server build: a `style` given to the element helper is applied through the CSSOM, which the server's Content Security Policy allows; the pass-rate donut on the Dashboard and Machine Trends was being blocked and logging an error for each one. Display only.

- Tests: tests/test_gui_nav_3.cjs reads app.js the same way on a Windows checkout (Windows line endings), as the other checks already do.

- View As on People (#/users, GatorQA's own builds): choosing Physicist opens the Dashboard, as before round 3, instead of keeping the page and showing only "You do not have permission to do that."; People needs the Manage users right, more than its Data Administration tab. Navigation only.

- Back buttons go Back only to the GatorQA page they were opened from: each page in the tab's history notes the page before it. "Back to Machine Trends" on a run, Back and Save limits on Values for this machine, and "← All tests" no longer leave GatorQA after a bookmark or a link from another page, land on Review QA, a run or a QA form, or (browser-only build) lose a Save; otherwise they follow their link (a run's own machine and list, Setup QA, the overview). Navigation only.

- Machine Trends with nothing recorded in the period: Import Folder stays (GatorQA's own builds, a role that performs QA, a list to import into) and only Export CSV goes; the card says "Import reports" only when that button is there. Round 3 had removed both while the card still said to import. Display only.

- Data Administration, Import folders: the Machine column is 18% wide (from 14%; Folder 46%), so "TrueBeam" no longer breaks mid-word at 768-785 px (an iPad held upright, on floridaphysics.com). Display only.

- Data Administration: "Record past imports as history…" is a normal button again (37 px tall, as on Review QA and as Save backup below it); as a small button it was 29 px on a phone. Display only.

- Machine page on a phone: the ⋮ menus (the machine's Edit, Retire and Delete, and each list's actions) are 44 px, the size of the ▶ beside them; they were 32 px, smaller than the buttons they replaced. Display only.

- Review QA: "Record past imports as history…", a one-off clean-up, is no longer a permanent button at the top (the first queue starts about 45 px higher on a phone for a physicist or admin); it is a quiet button on Data Administration under Import folders, with the same dialog. README and quick guide updated. Navigation only.

- Search for a therapist or MPA: a QA list opens where it is performed (its QA form when it is on one machine, otherwise Perform QA) instead of the read-only list editor, unscheduled lists are left out, and a therapist sees no monthly list, as on the Dashboard. Navigation only: physicists and admins keep the list editor.

- List editor opened read-only (a therapist or MPA following a link): no "Import blocks" card, which offered them nothing to do; the tests start about 170 px higher on a phone. Display only.

- QA form: the Protocol box starts closed at every width (one click opens it), so the first test starts 50-90 px higher; on floridaphysics.com it opened on every computer screen. Display only.

- Values for this machine (Setup QA ⋮): Back and Save limits go back to the page it was opened from (Setup QA, at the place you left, the machine page or the list editor) instead of the old machine page, and its column is headed "Baseline" as everywhere else (it said "Expected"). Navigation and wording only: the same save.

- Machine page (from a machine's name): its lists are in the Dashboard's order (daily first) with a green ▶ before each active list, as on Perform QA (a Start button showed only on due lists); a therapist sees no monthly list there, as on the Dashboard; "Add a QA list" is "Schedule a QA list", and Edit, Retire and Delete machine are in one ⋮ menu after it, with ⋮ (not "More") on each list; on a phone the status is its own width and the menus open on screen. Display only: the same actions.

- Machine Trends links: a run opened from Machine Trends (a chart dot, a value or an insight) says "Back to Machine Trends" and goes back to the place you left, with a long values table you opened open again (it said "Back to Review QA"); a pass-rate ring with no result yet (HDR Source Exchange) is a plain "—", not a link to an empty page, and the Dashboard shows no trends icon for a machine with no QA list (Ethos). Navigation only.

- Machine Trends: a test you opened stays open, with its chart, when you come back to the overview (Back after "View values and details" or a run, or another period), and "← All tests" on that test page goes Back to the same place instead of the top; the QA list menu is in the Dashboard's order (daily first), so with no runs yet the daily list opens, not the monthly one; a machine with nothing to show (no QA list, a list with no measured tests, or no QA in the period) shows one card saying which, without Export CSV or an empty trend summary. Display and navigation only: the most-runs rule, the period and the CSV are unchanged.

- View As: choosing a role keeps the page you are on when that role may open its tab (Review QA, a saved run, Machine Trends, Perform QA), and opens the Dashboard only when it may not (Setup QA, Data Administration for a therapist or MPA); the "Active" word beside the menu is gone and the banner reads "Viewing as Therapist · saved as <name> (Admin)". Navigation and wording only: requests still carry the chosen role as before.

- List editor on a phone: the column names row no longer sits 131-168 px down inside the table over the first tests (1.01-1.03); it scrolls away with the table. A computer keeps it pinned. Display only.

- Perform QA: an as-needed list (TrueBeam SRS, HDR daily and source exchange) says "As needed" once, in Status, with no schedule line under its name and no date in the chip (its last run stays under Last result). On a phone each card is shorter: the name beside its ▶, "Status" on one line, the History ring left to the Dashboard and Machine Trends (admin 3,306 px at 390 instead of 4,657; therapist 2,636 instead of 3,634). Display only.

- Data Administration: what each role may do is one table that every role sees, and an admin's people table is Username · Name · Role · Status with active accounts first (the five rights columns repeated the role); Import folders shows its example path once and a quiet Save only after a folder is changed. On a phone both become cards: nothing scrolls sideways and no word breaks mid-word (admin page 4,339 px at 390 instead of 5,457 with two sideways tables; therapist 2,323 instead of 4,211). Display only: the same saves.

- Review QA and Past results on a phone: each run is a compact card with no column names (date and machine, then the QA list on its own line, then who, result and review), 88-120 px tall instead of 213-303; Review QA is about 5,900 px long instead of 13,900 and Past results about 20,300 instead of 46,100 at 390 px. Display only.

- Every record the browser build keeps now has its own id, as on the server: the PBS daily list's checks re-added at start-up (after the shared list was renamed, or on an older list) and a machine's own values kept when an old per-machine copy is folded back were added without one, and a host that stores records by id (floridaphysics.com) kept only one of them. Start-up and Restore give any such record already saved the next free id and log it once ("upgrade ids"); nothing else in a record changes (`tests/test_row_ids.cjs`).

- Tests: the regression checks tests/test_report.cjs and tests/test_autosave.cjs run again (they loaded only part of app.js and had missed helpers added in October: reviewStatusText and QADerived); the report check expects the review label "Awaiting Physics Review".

- Machine Trends: in the statistics table under a chart, a long series name may also wrap after an underscore and before a bracket ("Field1_Exp_" / "IsoDepth", "Factor" / "(Proton)"), so a narrow phone table fits without breaking a word; short symbols such as k_Q stay whole and the names read the same. Display only.

- QA form on a phone: Mark in Progress and Submit for review are the same size and each fits on one line down to a 360 px phone (17 px labels with less side padding; the 17 px set before never applied, the form's own size overrode it, so both labels took two lines). Display only.

- Saved run: a note with a long unbroken path or file name wraps inside its box instead of scrolling sideways. Display only.

- QA form: a table under one with the same columns keeps its column names for screen readers (the repeated row is collapsed on screen, no longer removed), so Measured, Unit and Result are read out in every table; the screen looks the same. Display only.

- QA form on a phone: Mark in Progress sits beside Submit for review in the bar at the end of the form (the same button: it saves and goes back to Perform QA), no longer inside "Date & draft options"; that drawer keeps the QA date, the draft note and Cancel. Display only.

- Saved run: a test's note sits behind a pencil (✎), as on the QA form: the note shows on hover and in full in a box on a click (no note: "—"), so the Note column stays narrow. Display only.

- Limits read as Brook asked: "Warning ±0.5 mm · Action ±1 mm" under a test (QA form and saved run) instead of "WARNING ±0.5 mm · ACTION ±1 mm", Winston-Lutz "Pass < 1 mm · Action ≥ 1 mm" instead of "PASS < 1 mm · FAIL ≥ 1 mm", and a Sphinx file's differing limits "Warning ±… · Action ±…"; the verdict chips stay PASS / WARNING / ACTION. Display only (the PDF report already says Warning / Action).

- QA form: a table under one with the same columns (the per-energy tables of a PBS daily list, for example) shows only its History dates, not the column names again; GTR1's PBS daily form is about 330 px shorter. "Show unfinished only" brings the names back on the first table it shows. Display only.

- A page hosting the browser rules may set `window.QA_HOST.saveState`: each save then hands it the live state instead of copying the state into the browser's storage (floridaphysics.com uses it to store only what a save changed, without copying every record first). The host must copy what it keeps and must never throw. Nothing changes in the browser or the server build (`tests/test_host_save.cjs`).

- Navigation fixes after review: browser Back returns to where you were on a page (Review QA, Past results…); a new page moves to its top only once it has loaded; Approve opens the next run below the one approved (not the newest) and is sent once; Approve and Mark in Progress no longer pull you back if you opened another page meanwhile; a run opened from Perform QA (after Submit) goes back there, from anywhere else back to Review QA, for every role; the run's bottom bar no longer repeats its review status; another machine or list on Machine Trends opens at its top; the list editor's Save template dialog closes when the editor link had a query; old #/queues links become #/setup; Machine Trends shows no ring for a measurement with no limits; Past results filters full width on phones; Review QA headings as wide as their tables. Both builds.

- Setup QA list editor opened read-only (a therapist or MPA following a link): the Import blocks card no longer shows the word "null".

- README and the quick user guide describe the new Review QA order, Approve opening the next run, Trash on the run page and Mark in Progress returning to Perform QA.

- QA form: Mark in Progress saves your entries and takes you back to Perform QA ("Saved for later"); open the list again to carry on. If the save fails you stay on the form, as before. Data Administration: Save backup now shows why when a backup is refused (for example, too large for the site) instead of doing nothing.

- Setup: the list editor's Back returns to Setup QA, and the old "QA lists" page (templates and per-machine copies, which contradicted the one-list rule) is gone (#/queues opens Setup QA); "Values for this machine" replaces "Set tolerances" / "Adjust limits for this machine", and that page is titled "Values for <machine> · <list>"; machine menus on Machine Trends, Past results and Record past imports list machines in the Dashboard's order (GTR1 first).

- Machine Trends: fewer words (no paragraphs about saved baselines, how the page is organized, or what the ring colours mean; the charts and "View values and details" stay); a ring for a measurement with no limits (air pressure, temperature, kTP…) shows a grey "—" instead of "0% passed"; category headings read "AI PBS Daily Imaging", not "AI_PBS_Daily_Imaging" (display only).

- Calmer tables and QA form: no zebra stripes or vertical lines between columns (the row under the pointer still lights up); no grey "Recorded" chip in a result cell (PASS / WARNING / ACTION and the Δ stay; a run's overall Result is unchanged); choice menus read "Choose…"; the trend button only on measured values (none on Pass / Fail or Yes / No rows, and no empty Trends field on phones).

- Past results: the date shows its year once ("Mon, Nov 2, 2026"); the page says when it stops at its limit ("Newest 200 shown.") with a Show more link (up to 1,000 runs, which both builds already allow); the three filters sit on one line; phones show each run as a card, nothing sideways.

- Review QA: your own queue comes first (Awaiting Physics Review for physicists and admins, Awaiting Therapy Review for others), then Recently reviewed, then Trash last; both queues have the same heading and count and say "Nothing is waiting for review." when empty; rows have no Open / Review / trash buttons (a row or its date opens the run; moving a run to trash is on the run page; Trash rows keep Restore), and the waiting tables have no Review column.

- Saved run: Approve opens the next run waiting for your approval, in Review QA's order (never your own run or one still waiting for a therapist's sign-off); after the last one, Review QA. Reject stays on the run, as before.

- Saved run: the title names the machine ("GTR1 · PBS DailyQA Template - Sphinx"), the Trend column is no longer cut off, the line under each test reads as on the QA form ("WARNING ±0.5 mm · ACTION ±1 mm", nothing when there are no limits, no repeated baseline), a therapist signs the review test in one click (the form's own Yes no longer shows as already signed), and the way back fits the role (an MPA goes back to Perform QA; a run that needs no therapist sign-off says Awaiting Physics Review). Display only.

- Every page opens at its top (before, a page opened at the scroll position of the page you left, e.g. a QA form opened half-way down); changing Machine Trends or Past results filters keeps your place once the page is drawn again, and one test's trend opens at its top. Saving the list in Setup QA's list editor keeps your place in the list.

- QA form and saved run: History shows the answer of a Pass / Fail or Yes / No test (Pass, Yes, No…) instead of "1.000 Pass/Fail", and a saved run's History uses one decimal count per table, as on the form (101.818 kPa, not 101.8183 kPa). Display only.

- Opening another page while one is still loading (as on a slow connection) no longer leaves the first page's late sections on the new one, such as Review QA's "Awaiting Physics Review" and "Recently reviewed" tables under Setup QA, or a page's tables under the sign-in form when a session ends. A page you leave stops loading, and a save you started still finishes, including the list editor's New test for one machine and a Machine Trends Import Folder (which no longer redraws the page you went to). "Add them" on a QA form applies the Sphinx file again only to that list's form, never to another list's form opened meanwhile. Both builds.

- **[Physics review]** Past Sphinx imports that wait for review can be recorded as history: on Review QA a Physicist or Admin chooses **Record past imports as history…**, picks a machine, QA list and last QA date, sees how many runs will change, and confirms (`POST /api/runs/record-history`, with a dry run). Only runs made by a Sphinx file import that still wait for review change (known by the note the import writes), never runs performed on the Perform page with a note of their own, or trashed, approved or rejected runs; their values, limits, verdicts, comments and therapist sign-offs stay (a sign-off still shows on the run page and in the PDF report), and each gets an audit entry. A Sphinx import also takes `history_before` (a date): files dated before it come in as history, files on or after it wait for review. Both builds; see the README.

- Opening a run (and the review shown after **Submit for review**) asks for the list's template and its tests' history in one request instead of two side by side; Machine Trends asks for the lists' templates and then the period's history, one request at a time, and for a group of tests' trends in one request. No page now sends two requests at once. On a site that runs the backend once per request (floridaphysics.com on AWS), a second request sent at the same time goes to a second server, which may first have to start or catch up with the latest records; that cost more than the round trip it saved. Nothing shown, saved or exported changes.

- Pages load with fewer requests and fewer one after another; nothing shown, saved or exported changes. Data Administration asks once for every machine's QA lists instead of once per machine in turn (11 requests, 10 in a row, became 1); Setup QA and Machines 11 became 1; Machine Trends no longer asks for the machine's lists and the chosen list's template a second time, and asks for the lists' templates in one request (5 steps became 2); the Dashboard and Review QA ask in one request instead of two in a row; **Submit for review** records the run and clears the form's draft in one save instead of two. New in both builds: `GET /api/assignments`, `GET /api/batch` and `clear_draft` when submitting a run (README, "Fewer requests per page"). This matters most on a site that runs the backend once per request: for floridaphysics.com on AWS (one 1024 MB function, three years of synthetic records), the estimated wait for a warm page went from about 23 s to 2 s for Data Administration, 13 s to 5 s for Machine Trends (90 days) and 19 s to 12 s for submitting a run and opening it if every server instance is already up to date (in practice the submit leaves the others behind, so less: see the entry above). Those are estimates from local measurements and a model of the AWS function, not measured on AWS. The QA form still asks for its draft after the form is drawn (floridaphysics.com screens that reply).

- Both builds answer three new requests, for pages that make fewer of them (the entry above): `GET /api/assignments` (every machine's QA lists in one reply, each machine's exactly as `GET /api/machines/<id>/assignments` gives them), `GET /api/batch?paths=<JSON list of GET paths>` (several GETs in one reply, each with the answer or error it would have had on its own; at most 20; not `/api/me`, drafts, folders, the database answers, backup or another batch) and `clear_draft: true` when submitting a run (the run and clearing that person's draft of the list in one save; the reply says `draft_cleared: true`). Nothing else changes.

- Show several tests on one row: each test in Setup QA's list editor has a **Same row as the test above** box (Physicist or Admin), kept as `[row: with above]` in the test's directions, so no database or server change. On the QA form and a saved run those tests share one numbered row (for example 1.08 holds TCS Sk, decay-table Sk and their difference, and the old 1.11 becomes 1.09), each shown as in a row of its own: name and unit with its details button, input, result and deviation, baseline and limits, and its comment; one + opens every test's comment, and History and the quick trend follow the test with limits, named. Setup QA offers the box only where a test can join the one above, and a calculation whose inputs share a row number keeps its letters in its details (100*(A-B)/B). Setup QA, the PDF report and Machine Trends number alike. Display only: values, verdicts, limits, history, Machine Trends and the CSV export are unchanged, and each test is still its own result.

- Machine Trends and Export CSV on the server build load long periods much faster: the server now works out the chosen period once and keeps it while the parts arrive (and for the next person who asks), instead of working the whole history out again for every part. Any change to the database, by the portal or by another program using the same file, makes it start afresh. Nothing shown, exported or sent changes. On three years of synthetic records for one gantry, all history went from about 6.3 s to about 0.9 s.

- Machine Trends and Export CSV now download only the chosen period, in parts, so machines with long histories load instead of failing on the shared site; nothing shown or exported changes (chart order still follows the newest Sphinx import, even when it is older than the period). The trends endpoint takes `from=` and `page=` in both builds; see the README's Trends API paragraph.

- Add `window.QA_HOST = { browserFolders: false }` for a site that hosts these pages (floridaphysics.com): no page then opens, lists or reads a folder. Each list's import folder is typed once the list is saved (schedule editor; Data Administration for a Physicist or Admin; not when adding a list or scheduling it on several machines at once) and read by the scheduled import on a UFHPTI computer; Machine Trends exports by browser download only; Data Administration does not scan. Without it both builds are unchanged. Removed the unused Perform folder card and the Machine Trends folder-settings dialog (unreachable since the toolbar became Import Folder and Export CSV).

- QA form: the Save draft button is now Mark in Progress (it still saves what you have entered without submitting). QA form and saved runs: no Deviation column; the Result shows the difference after PASS / WARNING / ACTION in plain brackets, e.g. PASS (Δ +0.30 mm), or the percent for a percent limit, PASS (Δ +1.20 %), and on the form it follows the value as you type. The Result column is wider so this fits on one line at the form's reading size; phones still show only the test, answer and result. The PDF report is unchanged. Machine Trends shows one QA list at a time (no All QA lists): it opens the machine's list with the most recorded runs in the chosen period unless a link names a list, keeps that list when the period changes, and Export CSV exports that list. Import Folder still uses the Default import QA list chosen in Folder settings unless a link names a list.

- Make Machine Trends easier to read and Perform QA just for doing QA: Machine Trends shows numbers to two decimal places (77.68, 0.14) in chart summaries, axis labels (set on whole hundredths), point details, the trend summary and the values tables; under each chart a small table replaces the run-on statistics line, one row per energy with Baseline, Mean, SD, the result farthest from the mean and its date, the unit shown once; distal depth and spot position come first in each QA list under "Key checks", already open; spot position is now one group with one pass ring for X and Y together, shown as X and Y side by side with every energy on one scale as the change from each result's saved baseline (no absolute view there; the values page keeps the measured values, in one table for X and one for Y, as for skewness and sigma), and two spots at one energy keep their spot number. Every chart of several series shown as the change from baseline (spot position always; distal depth, skewness, sigma and others in the Δ view) draws Warning/Action bands only when every result on each date carries the same limits, and otherwise says so; before, the first series' limits were drawn for all. Dots are smaller when more than three series share a chart, and long periods draw faster. Perform QA no longer lists runs waiting for review (Review QA still does). Display only: saved values, verdicts, pass rates, limits and the CSV export are unchanged.

- Speed up history-wide work without changing any answer: the runs list, physicist worklist, Dashboard and a PBS run no longer scan every result per run to check the therapist sign-off; form templates, Dashboard counts, Re-evaluate and startup use one pass per call; the Perform form and a saved run's review ask the trends endpoint only for their own tests and the points they show (`tests`, `last`, `until`; without them the full history is returned, as Machine Trends and the CSV export used). A saved run's quick trend fetches its test's newest 60 points when clicked, as before. The trends options accept plain digits only, the same in both builds. The server build gets the same trends options and an index on results by run.

- **[Physics review]** Judge new Sphinx imports that await review (the automatic folder scan in Data Administration, `import-sphinx --pending`) by the list's own baseline and tolerances, not the file's; the result's comment notes when Sphinx's verdict differs. Historical imports still keep their file's limits and verdict.

- Show a Pass / Fail answer once: no PASS chip under the selected button, and no "Pass / Fail" unit or "Pass" baseline on those tests (or their empty labels on tablet-width cards), on the QA form and on a saved run.

- Let Perform QA columns size to their contents so enlarged numbers, headers and controls cannot overlap; keep horizontal overflow inside each table on narrow screens.

- Use plus icons for comments, reserve space for test numbers and headers, show Pass as the boolean baseline, and fill missing matched Ortho axis defaults from the supplied workbook (cm conversion); preserve existing values and machine overrides.

- Allow blank or partial QA lists to be submitted for review; preserve unanswered tests in review/PDF and never count them as passes.

- Refresh the browser backend cache fingerprint so the four demo accounts load into Users and rights.

- Add the temporary MPA / MPA demo login without resetting existing account passwords.

- Replace browser role selection with temporary password accounts (Physicist, Therapy, Admin), reject incorrect passwords, and support Admin-created accounts and password resets.

- Add MPA role with provisional QA-entry access; record therapist sign-off before required Physicist final approval.
- Prepare shared-server deployment, HTTPS proxy configuration and verified shared-drive snapshots; the UFHPTI host installation remains pending.
- Make Add user prominent in Data Administration with an explicit Admin sign-in explanation for other roles.

- Show the most recently edited template first within each modality, including test edits and same-second changes.

- Edit test names, categories and result types directly in template rows; Save template commits definitions and defaults together with rollback on validation errors.

- Use Select Import Folder in Machine Trends with recursive CSV/XLS discovery and visible subfolder paths.
- Generalize PBS template labels, apply matching workbook warning/action bands without changing baselines/overrides, unify Perform typography, and prevent scroll-wheel changes to numbers.

- Move machine-schedule editing beside the left menu and permit zero-test QA lists to be completed as recorded, pending review, with normal PDF generation.

- Place pass-percentage circles beside their measurement/energy labels instead of at the far edge.

- Show Skewness as two side-by-side axis subplots, all energies in X and all energies in Y, with matching energy colors.

- Restrict trend statistics to marker, energy, reference, trend average ± SD, and maximum outlier/date.

- Replace latest-status chart badges with selected-period pass-percentage rings and per-energy breakdowns on expansion; include warning/action segments and all measurements, including plot-excluded extremes.

- Remove duplicate energy entries from the chart legend and prevent absent exclusion notices from rendering as “null”.

- Group isocenter coincidence axis measurements into one side-by-side subplot panel.

- Separate spot Position X/Y energy families; exclude >5-SD extreme values from plotting, scaling and least-squares fits using each point’s other-series results (minimum five), with a visible exclusion note and raw values preserved.

- Default charts to Absolute with prediction off; restrict statistics to colored marker, energy, average ± standard deviation, and maximum outlier/date.

- Limit displayed trend measurements, statistics, fits, insights, and axis values to two significant figures; preserve saved/exported precision and exact energy/date labels.

- Preserve template/CSV measurement and energy order in Machine Trends instead of sorting graphs alphabetically or energies numerically.

- Preserve energy colors in absolute subplots, add a four-week prediction toggle, and remove outlier rings around measured points.

- Show absolute energy plots in a compact responsive 3×2 grid with a shared legend and explicit date ticks on every chart.

- Explicitly label chart trend lines as least-squares fits; each series uses its own measurements from the selected period.

- Group every measurement repeated across energies on one trend chart, including fall off, proximal depth, width, and shared X/Y series.

- Group all Distal Depth energies together on one machine trend chart, including the linked values/detail view.

- Simplify Machine Trends to one machine, grouped expandable measurements, clickable insights, energy-only spot labels, and shared X/Y graphs.

- Scan all default-folder Sphinx XLS/CSV exports, automatically import new files for review, skip duplicates, and explain unreadable files. Recheck every minute while Data Administration is open.

- Home dashboard: responsive 2×2 Proton/Photon/Brachy/Simulation cards, including active daily/monthly/on-demand lists with individual due/start controls.
- Remove Linac 1 from active defaults; expose machine deletion for unused machines and retirement for machines with history.
- Increase typography and use fluid lateral scaling; Setup/Review adapt into labeled rows on small screens.

- Machine Trends dashboard: default GTR1/GTR2/GTR5 comparisons, multi-machine picker, summary metrics, chart cards, and explainable local pattern insights.
- New QA Template List: add departmental starters, blank templates, and worksheet/column-reviewed Excel or MyQA checklist import with atomic creation; bundle the spreadsheet reader for offline use.

- Machine Trends: add compact Import, Export CSV and folder settings; remember import list and per-machine export folders, reuse existing import folders, and export only the selected list/period/tests with recorded and current limits.

- Simplify Machine Schedules: edit only the schedule with a pencil beside its description; shared tests are edited in QA Template Lists.
- Scope inactive/tolerances/duplicate/re-evaluate/archive/delete actions to the selected machine schedule, preserve history, and add archived schedule restoration.

- Setup QA: expose Add machine at the top and Manage machines below; new machines open directly to QA list scheduling.

- Add Archive to template menus and a restorable Archived templates section; keep results and per-machine settings and prevent performing archived templates.

- Setup QA: group QA Template Lists into Proton, Photon, Brachytherapy and Simulation, with search across all groups.

- Keep one shared template with per-machine excluded and extra tests, a searchable Customize tests checklist and Reset to template; machine-only Sphinx imports respect exclusions.
- Add HDR Flexitron with Daily QA and Source Exchange QA, both on demand; approved checklists still needed.
- Widen Perform QA test labels and template category columns for readable names.

- Show due countdowns in Hours below 24 hours and Days for longer deadlines.

- Perform QA: autosave drafts while entering results, automatically download a completion PDF, and allow report downloads from saved runs.

- Template usability: test search with counts, sticky save controls, clear unsaved status, and protection against switching limit scopes before saving.

- Use Default Warning and Default Action in the template column heading and individual test editor as well as limit rows.

- Remove Schedule on machines from Machine Schedules menus; retain it in QA Template Lists.

- Machine Schedules: show Active/Inactive only beside the QA list name, leaving the toggle without repeated text.

- Schedule dialog: allow existing machines to be unticked or reactivated while keeping their settings and history.

- QA Template Lists: place the options menu between the pencil and name and remove the Actions column.

- Template limits: label Default Warning and Default Action and use radio buttons to select per-machine limits.

- Show test modification details only in the individual test editor, not as a list column.

- QA list editor: automatically group related X/Y/Z measurements under one heading and show shared directions once.

- Warning/action level mode: offer only Absolute or Percent, showing the effective mode for inherited values.

- Remove Active from QA Template Lists; activation is controlled per machine in Machine Schedules.

- Keep menus beside edit pencils opening toward the table contents.

- Machine Schedules: place all list options, including Edit, in a three-dot menu beside the pencil.

- Machine Schedules: remove Actions and Last Modified columns.

- Machine Schedules: add per-machine Active switches and preserve machine settings when toggling the shared list.

- Setup QA: combine template list actions into one vertical three-dot menu at the right.

- Machine Values: show Default when a schedule uses the list defaults.

- QA Template Lists: label the column Active and use one on/off control with green Active text.

- Setup QA: use Active/Inactive radio buttons for each QA template list and remove its Last Modified column.

- Setup QA: rename QA Template Lists and add an Active/Inactive status column, keeping inactive lists available for reactivation.

Development from 2026-10-21 to 2026-10-22. Everything is on `main` and pushed.

### Added
- GitHub page: script and stylesheet links carry a content fingerprint, so browsers load the new version right after a push.
- Browser build: the Sphinx assignment step no longer switches off monthly lists; monthly schedules it had switched off are switched back on once.
- Setup QA and the list editor: the edit pencil sits to the left of each list or test name.
- **[Physics review]** One QA list object: a list is scheduled on machines directly and Setup QA, Perform QA and Machine Trends all read it; per-machine copies were merged into their lists (history moved intact; differing limits became that machine's own values); Auto-sync removed.
- List editor: "Values for" switch edits the default baseline / Warning / Action or one machine's own values; numbering matches Perform QA and Trends; header row pinned; blank unit shows nothing.
- Setup QA: one QA Lists table (Scheduled On) and a Machine Schedules table (Machine Values); Perform QA titles name the machine.
- Machine Trends: a chart of every energy (or spot) under each energy table, opening on Δ from Reference.
- Machine Trends: the machine, a new QA list picker and the period sit in a frozen row at the top of the page.
- **[Physics review]** Auto-sync: a machine list with Auto-sync ticked (Setup QA, off by default) that still matches its template takes every later template edit (limits, names, units, notes, order, tests added or removed); lists changed on their machine are left alone. Removed tests with results are kept as records; each sync is audited.
- Dashboard shows only each machine's Daily QA list (its most frequent list) with the start arrow, and its Due Date follows that list; monthly and other lists stay on Perform QA.
- Energy rows read "226.4 MeV" (no "Spot n"); the 30-Day Avg shows its Δ from the list baseline underneath.
- Chart statistics (Mean, SD, 95% CI, Range, Outlier, Trend, projection) are shown to three significant figures.
- Instantiate on a Machine keeps the template's name and takes several machines at once (tick boxes), creating one list per machine on the same schedule.
- History shows the last three QA dates; Machine Trends adds a 30-Day Avg column (mean of the last 30 days' values) left of the pass ring.
- Setup QA and the list editor show one Last Modified column (date, then who) instead of two.
- The reference (baseline) line on charts is a solid, thicker black line.
- Every History value carries its unit ("77.7 mm").
- **[Physics review]** Trend charts draw a red straight-line (least-squares) fit through the results and project it 4 weeks past the last result (dotted red); the statistics line adds the slope per week and the projected value.
- **[Physics review]** Machine Trends uses the QA list's current limits (reference, warning, action as resolved for that machine) for the limits line, bands, Δ badges, result chips and 30-day rings; the verdict recorded at QA time is unchanged in Review QA.
- Chart Y axes name the quantity ("Y Offset (mm)", "Δ Distal Depth (mm)") instead of "Absolute".
- Inline trend charts fill the row, are taller, use larger text, show their key, and draw the red fit on top of the series.
- Table cells are centred both ways (test names stay left) and the 30-days ring fits inside its row.
- Perform QA is grouped by machine like Setup QA: a header row per machine, then its lists (daily above monthly); the Machine column is gone. Numbers are centred in their columns everywhere.
- Dashboard: a ring beside each machine's last result shows the share of its tests that passed in that run, and a green start dot sits before each list in Active QA lists (daily above monthly, with space between). CLAUDE.md now carries Brook's look-and-behaviour preferences.
- Setup QA actions are three icons per row — pencil (edit tests), plus (instantiate on a machine / duplicate), trash (delete) — with Set Active, Make Template, Re-evaluate and Archive behind a small "⋯" menu.
- Trend charts: the absolute view of an X / Y / Z set is drawn as stacked subplots (one per axis, each on its own scale around its own reference) instead of one squashed axis.
- Trend charts have a true calendar x-axis with a vertical line at each month (labelled every few months), the within-warning band is green again, and clicking a dot lights it up with its date, value and Δ (click again to clear).
- Trend charts: "Δ" is never spelled out; the statistics read "Mean ± SD · 95% CI · n · range · biggest outlier (date)", the biggest outlier is ringed on the chart, and the within-warning band is baby blue.
- Trend charts: the two views are "Absolute <unit>" and "Delta from Reference", the axis keeps the unit in both, the band inside the warning limits is green and the band between warning and action is orange, named "Within Warning" and "Warning to Action" in the key.
- Fewer words: the chart legend line on the trend page is gone (the chart has its own key) and the "Calculated here: …" / "Filled in from the Sphinx export file" notes are removed from every test; calculations still run.
- Every font size steps up two sizes across the portal; the pass rings are thicker and read green (passed) or red (warning or action).
- Machine Trends: a "30 days" column right of History holds an open-circle ring per test with the share of its results that passed in the last 30 days (warning and action arcs in their colours).
- New "Review QA" tab to the right of Perform QA: submitted runs awaiting a physicist's sign-off (with a Review button), then recent decisions, and a link to all past results.
- "QA Performed By" starts as the signed-in user on every list (still editable if someone else performed the QA). Table titles, their directions and limits are much larger; the "Reference and limits from the Sphinx reference sheet" notes are gone; "Spot 1 · 226.4 MeV" always sits on one line.
- Baseline, latest and history values in a table share one number of decimals (the most any of them needs), so 3.0 mm sits beside 2.7 mm rather than "3 mm".
- **[Physics review]** Machine Trends shows, with each table, the WARNING / ACTION limits its latest results were actually judged against (not the list's current limits), so the verdicts and deltas read consistently. Setup QA gains a logged admin "Re-evaluate" action that re-judges every recorded result on a machine list against its current limits and rewrites the stored limits, verdicts and run overalls.
- Test numbers are one per block and sequential within a section (a single test, a per-energy / per-spot table or an X/Y/Z table each count once), computed from the list itself so Perform QA and Machine Trends show the same numbers. Energy / axis tables give the Energy column more room.
- Machine Trends: the "N at action level" and "N outside tolerance" chips are buttons that narrow the tables to those tests (click again to show everything).
- Machine Trends uses the Perform QA layout: a heading per section, a box per category, Sphinx energy tables with one row per energy, X / Y / Z axis tables, and columns # · Test · Unit · Baseline · Latest · Deviation · Result · History · Trends, with the chart opening under the row from the dot icon. Perform QA: the Start column is gone — the green arrow in front of every list opens it — and due lists sort to the top.
- Monthly (and quarterly / semi-annual / annual) lists fall due on the last day of the month — the start month at first, then the month one period after the last run — and say so in their schedule.
- Text fields on Perform QA (QA Performed By, PTS Version, PTS Config Version, …) start from the value recorded last time on that list, or from a "[default: …]" set in the test's directions; either can be overtyped.
- Sphinx list: the file-name item (old 3.10) is gone and "Sphinx acquisition date and time" is filled from the export itself (read-only); section 3 renumbered. Test column widened; section summaries no longer print "[object HTMLSpanElement]".
- **[Physics review]** Perform QA rows now follow the Monthly QA page layout: # · Test · Unit · Baseline · Measured · Deviation · Result · Comment · History · Trends, with PASS / WARNING / ACTION wording site-wide, limits under the test name, directions as a quiet one-liner (full text on hover), notes behind a pencil icon and no vertical rules. New "Monthly QA template – Proton gantry (TG-224)" (128 items from the GTR5 Monthly QA worksheet: chamber conditions with calculated kTP, safety, mechanical with BB-walkout X/Y/Z and radial, output dose = M × kTP × N_Dw × k_Q × k_s × k_pol, Zebra ranges, quarterly spot QA, imaging), instantiated monthly on GTR1, GTR2 and GTR5; commissioning baselines are blank until entered. The Machines tab is gone; machine pages open from Setup QA machine names and Data Administration. X / Y / Z offsets are small titled tables with one row per axis (and the 3D magnitude), like the Sphinx energy tables; the table carries one number (in the # column, larger, centred on the block), plain axis letters and no lines between its rows.
- GATORQA-DESIGN.md: the plan for bringing GatorQA onto floridaphysics.com alongside its Monthly QA page (shared platform and template schema, PASS / WARNING / ACTION, entries stored with derived values plus template version, trends for monthly and daily, on-site agent with a nightly local copy).
- Eyeline GTR4 has one daily list, "Eyeline Daily QA" (sections Administrative / Dosimetry: PDD / Dosimetry: Output (partial) / Imaging / Safety), replacing the three separate lists.
- Machine Trends: the table is Test · Reference · Warn · Fail · History (values under their QA dates, as in Perform QA) · Trends, and a search box narrows it to matching tests. Axis labels (X / Y / Z, Pitch / Roll / Rotation) are plain text everywhere, never coloured; only chart lines carry colour.
- Perform QA: a Save button keeps what has been entered (per user and list) without submitting, and it is restored when the list is opened again; the list's title row stays frozen at the top while scrolling. Chart toggle reads "<unit> | Δ from reference" in one colour, the chosen one underlined.
- **[Physics review]** New machine "Eyeline GTR4" (proton eye line) with three daily lists transcribed from RadMachine: Dosimetry: PDD (22 items; Total Offset and Measured Range Eyeline are calculated), Imaging (17 items) and a PARTIAL Dosimetry: Output list (the screenshot was unreadable past the first items — to be completed). Setup QA: "Generated from" says "No changes" or "Changed (n tests)" comparing each machine list with its template. Perform QA: X, Y, Z and 3D stack in one column; history dates sit in one line of separated slots, only as many as fit the column.
- **[Physics review]** The limits are called Warn ± and Fail ± everywhere (was Tolerance / Action). The Sphinx template and its GTR1/GTR2/GTR5 instances carry the warn / fail limits from the myQA TG-224 template export (60 tests matched by what they measure). Perform QA: the Start button is the third column.
- Perform QA: an X / Y / Z offset (and its calculated 3D offset) is one row with the three fields side by side, one status, one comment, history per axis, and a trend that plots X, Y and Z together. Machine Trends groups such tests the same way even when the name ends with a unit.
- Every numeric result shows its Δ from the reference as a green / yellow / red badge (Perform QA as you type, run pages, Machine Trends; history chips carry it in their tooltip). Chart keys are plain text under each chart, readable at any chart size; the "Last Edited By" direction is gone (the field still fills itself).
- Dimensionless values (skewness, correction factors) show no unit at all instead of the word "unitless"; a chart with no unit titles its axis "Value". Yes/No checks read Yes then No.
- **[Physics review]** Perform QA: every measured test is a table row (Measurement, Reference, Tolerance, Action, Status, Comment, History, Trends), not only the Sphinx families. RadMachine transcription notes are gone or do the action: "Last Edited By" fills in with the signed-in user; 3D offsets are √(X²+Y²+Z²) of the three fields above; kTP = (273.15+T)/(273.15+22) × 101.325/P (TG-51 reference conditions, to be confirmed); overall calibration factor = chamber × electrometer; daily output dose [cGy] = charge [nC] × 10⁻⁹ × overall factor [Gy/C] × kTP × 100 (formula to be confirmed against RadMachine). A stray "null" under section headings is fixed, and the page can no longer show "null" or "undefined" for a missing element anywhere.
- No sideways scrolling anywhere: tables shrink to the page (history slots wrap, headers wrap at spaces). Machine Trends table has the Perform QA columns (Measurement, Reference, Tolerance, Action, Status, Trends). Trend charts draw a line from result to result, carry a key (series, reference, Tolerance and Action bands) and switch between Absolute and Δ from reference.
- Header search box (Ctrl+Shift+F) that finds machines, QA lists and tests; every table sorts by clicking a column header (arrow shows the direction); Setup QA has a filter box above each table, templates say "Instantiate on a Machine", and a machine's list can be saved back as a template ("Make Template"); daily lists are due at 6:00 am on weekdays ("Due in N hours (date 6:00 AM)" / "Due now"); the Machine Trends tab is text only again.
- **[Physics review]** The Sphinx list ("PBS DailyQA Template - Sphinx") is now the proton daily list, instantiated on GTR1, GTR2 and GTR5 (the TG-224 instances are retired, nothing deleted); it has six spots with the references and Tolerance/Action limits from the Sphinx reference sheet, sections 1.0 Setup and Safety / 2.0 Mechanical and Imaging / 3.0 Sphinx Measurements / 4.0 Final safety checks, "Distal Fall Off" spelled out and the GTR5_ prefix dropped. Perform QA: the measurement file is the first step of 3.0, Sphinx-measured fields are filled from the file only (read-only), the history column shows the QA dates in its header, the Trends column opens the trend with the dot icon, "Spot" reads "Spot Characteristics", and "Reference: Yes" directions are gone. Setup QA shows (Inactive) beside unscheduled lists. Local data: GTR1 (942) and GTR5 (201) runs moved onto the new lists where a matching test exists.
- Setup QA: Set Active / Set Inactive button on each machine-assigned list with an (Active) tag by the name; a Modified By column; templates are "Instantiate"d onto machines; table rows are indented under their (larger) headers; the home icon now opens "Dashboard", whose Today column is now Due Date; Machine Trends and the quick-trend buttons carry a dot-grid trend icon; the portal is now "GatorQA – UFHPTI Machine QA" with a UF Proton dot-grid mark (orange centre spot) in the header, on the login page and as the favicon.
- Portal with user accounts, machines, scheduled QA queues, results review, and trend charts.
- **[Physics review]** Import of Sphinx daily QA exports (G1/G5): fills in the entry form, imports history in bulk, and has a command-line tool.
- **[Physics review]** Template QA lists with per-list tests, GTR naming, and import of the TG-224 checklist.
- **[Physics review]** All machines alongside the proton gantries: TrueBeam, CT Sim, and MRI Sim. There is one starting daily template per machine type: proton (TG-224), TrueBeam (Penn daily list), CT Sim (following TG-66, with no tolerances entered yet), and an MRI placeholder. There is also an as-needed SRS QA list for the TrueBeam.
- New Pass / Warning / Fail test type, and an "as needed" frequency.
- Each scheduled list can have a default import folder, and the Perform page lists the files in it.
- Browser-only build for GitHub Pages; this version can keep the whole database in a file you choose.
- The server build loads shared starting data (machines and templates) on first run.
- Project notes (CLAUDE.md) and a launch configuration for the browser pane.

### Changed
- Renamed to Physics QA Portal, with three tabs: Perform QA, Test Setup, and Machine Trends.
- **[Physics review]** Sphinx test names are standardized across machines, and per-queue limits are kept for shared tests.
- Perform QA shows one table per machine type, plus pending reviews. The Setup QA tab now uses the same layout.
- **[Physics review]** In Machine Trends, the X, Y, and Z values of a test share one chart (shown as deviation from expected), with statistics and values for each axis.
- Lighter screens; template sections include directions; added a trend overview.
- The README describes running the portal on a host PC as the intended setup.
- Four tabs: Perform QA, Setup QA (the editable QA lists and templates), Machines (add machines and assign QA lists to each), and Machine Trends.
- QA lists are shown by their full name everywhere, for example "Daily QA – GTR1".
- The Templates section is now called "QA List Templates".
- Setup QA has two tables: QA List Templates on top, and Machine-Specific QA Lists (each machine's own copy of a template; edits there do not affect the template) below.
- Machine Trends: couch Pitch, Roll and Rotation share one chart, like X/Y/Z.
- Machine Trends: the overview is a table (one row per chart) instead of card panels; charts plot dots instead of lines (one colour per axis, warning/fail ringed); all dates show the year.
- **[Physics review]** Built like the myQA sheet: every numbered item is its title, then a Directions block, then the result. "0.01 Daily QA Setup" is now a pass/fail test with its directions (it was loose setup text); the protocol note stays at the top.
- **[Physics review]** Units on the proton template's 2.02–2.06 measurements (laser/kV alignment offsets, CBCT and kV/kV correction vectors, kV/kV-to-CBCT deltas): mm. The myQA table has no unit column; the values are millimetres (a −5 cm shift is entered as 50). The editor now flags any measured test without a unit.
- Setup QA tables: Tests column centred, a Last Modified column (from the audit log), and the buttons column titled Actions.
- "Due today" now reads "Due in XX hours (date)", counting down to the end of the due day.
- Perform QA: measurements repeated per energy or spot (distal depth, DFO, sigma X, …) are shown as one table per measurement: energy, measurement, reference, tolerance, action, status, comment, the last five results, and a button that plots the trend in place.
- Perform QA no longer lists the folder's files; the newest unrecorded export is read in automatically and one line says which.
- Setup QA: click a QA list's name to rename it; the machine lists are grouped under each machine ("Machine-Assigned QA List Instances"), with a "Generated from" column naming the template each came from.
- Header is one compact bar in the RadMachine style: brand at the left, home icon and tabs, the signed-in person at the right (the logo stays on the sign-in page). Tables have light column separators.
- QA list editor: drag a test by its ⠿ handle to reorder it (or use ↑/↓); Save keeps the new order.
- **[Physics review]** Limits are named as in RadMachine: "Tolerance ±" (was warning) and "Action ±" (was fail); results outside tolerance read "Tolerance", beyond the action level "Action". Pass/fail checks keep Pass/Fail (or Yes/No).
- **[Physics review]** New template "PBS DailyQA GTR5 - Sphinx", transcribed from the RadMachine list (125 tests in RadMachine's order, wording and categories; three named sections; No/Yes checks; RadMachine references as expected values). Tolerances were not shown, so values are recorded, not judged; 30 spot references (spots 3–7) were not in the screenshots and are marked to be entered. Calculated RadMachine fields are entered by hand here.
- Sphinx exports now fill tests by what they measure, so RadMachine-style names ("GTR5_Energy [100.00 MeV]: Spot1 Pos X [mm]") are filled as well as the portal's own.
- "Linac 1 Synergy" renamed "Linac 1"; Setup QA action buttons line up between the two tables.
- Renamed "UF Proton Machine QA Portal"; the header uses the UF Health deep navy (#0d1d3e) and orange (#f37021) sampled from the logo.
- Machines are grouped Proton, Photon and Simulation (Big Bore CT, MRI Sim). Added Linac 1 Synergy and Ethos to Photon (no QA lists yet).
- Setup QA's two tables share one width and column layout; on Machines, hovering a QA list row no longer matches the machine row colour.
- QA lists can be archived (hidden from Perform QA, Machines and Trends; tests and results kept; restore from "Archived QA lists" in Setup QA) or deleted permanently. Delete is refused for any list with recorded results, so QA history cannot be deleted.
- Data Administration (server build): an admin can switch the portal to another database file. A new file is created empty with the admin's account copied in; the choice is remembered across restarts (data/portal-settings.json) unless --db or PROTON_QA_DB is given.
- Home: an Active QA lists column, and no machine-type label under each machine (also removed on Perform QA).
- New Home dashboard (house icon at the far left of the tabs): QA to do today, overdue, machines whose last result failed, runs waiting for review, then every machine with today's status and last result. Perform QA moved to its own tab address.
- Perform QA, Machines and Home group machines into two tables, Proton and Photon (TrueBeam, CT and MRI simulators), with the same width and column layout.
- Admin is renamed Data Administration.
- Section headings (0.0 Setup, 1.0 Safety, …) stand out more than the items in them, and each item's directions run the full width directly below its labelled test, in both the QA list editor and Perform.
- The QA list editor in Setup QA follows the same layout: section headings (0.0 Setup, 1.0 Safety, …), each item numbered ("0.01: Daily QA Setup") with its Directions block, then its result type and limits.
- Perform QA shows the machine name on every row (e.g. both TrueBeam lists).
- New Admin tab (5th tab): users and what each role may do (admins add users and change roles), and an import folder for each scheduled QA list. When QA is started, the newest export file in that folder not yet recorded is read in automatically.
- Admin also holds the database settings: the database file location (shown on the host PC for the server version; choosable plus backup/restore in the browser version), moved from Setup QA.
- Tables size to their content instead of stretching across the page, with a maximum column width.
- **[Physics review]** "Daily QA template – Proton gantry (TG-224)" now matches the myQA TG-224 template outline exactly: 0.01 setup (with the protocol note), 1.01–1.10 Safety, 2.02–2.06 Mechanical / CBCT, and 3.01 Sphinx Tests with every Energy, Spot 1–6, Coincidence, Homogeneity and Output parameter and the template's expected, warning and error values (82 tests). Machine-specific lists are unchanged.
- **[Physics review]** Sphinx test names follow the myQA template and keep the spot number: "Spot 1 [225 MeV] – Sigma X", "Energy [100 MeV] – Distal Depth". GTR5 exports have no spot numbers, so its spots are numbered in file order (Spot 1 = 100 MeV … Spot 9 = 80 MeV). Existing tests are renamed in place.
- **[Physics review]** Couch translation is no longer imported from Sphinx exports (it is documented in RadMachine). Couch tests already imported from Sphinx are taken off their lists; their stored values are kept.
- Every trend chart now shows its statistics (n, mean, SD, range, with units), a y axis titled with the unit and auto-scaled to the data (limit bands are clipped to fit), and a dated x axis titled "Date".
- Units shown everywhere: chart axes, limits, deviations, means. CT BB geometry tests are in mm (RadMachine labels them "(BB)"), and spot skewness is labelled "unitless".
- QA list editor columns: Test Name, Category, Expected (with units), Tolerance (warning and fail, with units), Modified Date and Modified By. Saving a list now records each test whose limits changed.
- UF Health Proton Therapy Institute branding (logo, navy header, orange rule), light by default, with a "Dark mode: On/Off" button remembered on each computer, as in the TrueBeam Service Log.
- **[Physics review]** CT Sim is now "Big Bore CT (7064)", running "Bigbore CT Daily": the 13 tests, names, categories and reference values from the RadMachine list. Warning and fail tolerances are not entered yet, so CT values are recorded, not judged. Browsers that already had the old CT Sim list are upgraded automatically if no CT results were recorded.

### Fixed
- Machine Trends no longer fails because of a missing section helper, and a machine's trends now load in one request.

[Unreleased]: https://github.com/Florida-Med-Physics/proton-qa-portal/commits/main

## 2026-10-26 — QA entry, imports and departmental templates

- Phone QA cards preserve original inputs and desktop layout; vivid PASS/ACTION results and uniform result labels.
- Daily HDR and TrueBeam Monthly source-based starters; original monthly Excel upload and filled workbook export.
- Multiple choice tests, bulk user spreadsheet import, password-change access, and dashboard history rings.
- Recursive folder imports without a second file picker; Perform autofills only reports matching the selected QA date and keeps existing entries.
- DoseLab Winston-Lutz PDF import: filename identifies TrueBeam; only Maximum delta < 1 mm passes (1 mm fails); total delta values are informational.
- Template seed updates preserve local customization and historical results.

- PBS Daily QA Sphinx enters the physicist review queue only after test 4.06 is Pass. Blank/failed checks remain saved; therapist sign-off records the passing check and preserves the separate physicist approval.

- Review QA uses expanded numbered measurement tables with matching Perform QA numbers, machine history, inline graphs, and an inline therapist Pass & sign action.
- Reversible, audited QA trash excludes erroneous runs from review, due/completion counts and charts; reviewers and the original performer of a pending submission can trash/restore.
- Matching measurements on one machine share history across list copies; distinct units, energies and machines remain separate.
- Machine Trends toolbar is exactly Import Folder and Export CSV; guidance distinguishes insufficient data from no detected pattern.
- Plot dots show date, measured value and delta on hover, focus or tap. Dashboard pass-rate rings are per QA set. Status text on Perform QA matches the description size.

- Apply the requested TrueBeam Monthly monthly schedule and display HDR Flexitron Daily/Source Exchange QA as needed on the dashboard, once per installation.

- Therapist reviews can be changed to Pass, Fail or cleared until physicist review; changes keep the prior signature and decision in the audit history. Added a compact two-stage workflow, a Done/back action, and separate therapy queues for unfinished and sent reviews.
