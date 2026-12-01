"""The Big Bore CT monthly list (Brook, 2026-12-01: "Heres the monthly ct excel which I HATE and we need to completely redo"),
from the department's CT Monthly QA workbook: scheduled monthly on Big Bore CT (7064) from the starting data, its limits the
workbook's, and the workbook's three calculations done the same way when a run is saved (synthetic readings only):
  - tabletop roll / pitch: the largest size of the mean of readings (i) and (ii) over positions H4, H1 and F2;
  - table travel: | |ruler (ii) − ruler (i)| − |display (ii) − display (i)| |, Action ±1 mm longitudinal, ±3 mm vertical;
  - slice thickness: ramp marker shift × tan(23°) / slices with the ramp visible, against the set 1 mm, Action ±0.5 mm.
The high-contrast resolution passes at 4 or more bar patterns ([rule: at-least])."""
import math
import unittest
from datetime import date

from portal import service
from portal.db import Database
from tests.test_portal import make_users

LIST = "Monthly QA – Big Bore CT (TG-66)"


class CtMonthly(unittest.TestCase):
    def setUp(self):
        self.db = Database(":memory:")
        self.admin = make_users(self.db)["admin"]
        service.seed_defaults(self.db, self.admin)
        machine = next(m for m in service.list_machines(self.db, self.admin) if m["name"] == "Big Bore CT (7064)")
        self.assignment = next(a for a in service.list_assignments(self.db, self.admin, machine["id"]) if a["queue_name"] == LIST)
        self.items = {i["name"]: i for i in service.run_template(self.db, self.admin, self.assignment["id"])["items"]}

    def tearDown(self):
        self.db.close()

    def limits(self, name):
        l = self.items[name]["limits"]
        return l["expected"], l["warn"], l["fail"]

    def test_scheduled_monthly_on_the_big_bore(self):
        self.assertEqual(self.assignment["frequency"], "monthly")
        self.assertEqual(sum(i["type"] != "text" for i in self.items.values()), 70)

    def test_the_workbooks_limits(self):
        self.assertEqual(self.limits("LAP lasers · Transverse (z) · Console [mm]"), (0, None, 2))
        self.assertEqual(self.limits("LAP lasers · Coronal (y) · Rotation [°]"), (0, None, 1))
        self.assertEqual(self.limits("Spatial integrity · Longitudinal (z) · MIM [mm]"), (110, None, 1))
        self.assertEqual(self.limits("CT number · Teflon (7 o'clock) · Console [HU]"), (910, None, 40))
        self.assertEqual(self.limits("Table travel: Vertical [mm]"), (0, None, 3))
        self.assertEqual(self.limits("Quick IQ check · Body noise"), (7.65, None, 1.15))   # the workbook's 6.5–8.8
        self.assertEqual(self.limits("Level readings · H1 · Pitch (ii) [°]"), (None, None, None), "a reading is recorded, not judged")

    def test_calculations_and_verdicts_when_saved(self):
        typed = {"Level readings · H4 · Roll (i) [°]": 0.4, "Level readings · H4 · Roll (ii) [°]": 0.6,
                 "Level readings · H1 · Roll (i) [°]": -1.1, "Level readings · H1 · Roll (ii) [°]": -1.3,
                 "Level readings · F2 · Roll (i) [°]": 0.0, "Level readings · F2 · Roll (ii) [°]": 0.2,
                 "Level readings · H4 · Pitch (i) [°]": 0.1, "Level readings · H4 · Pitch (ii) [°]": 0.3,
                 "Level readings · H1 · Pitch (i) [°]": -0.5, "Level readings · H1 · Pitch (ii) [°]": -0.3,
                 "Level readings · F2 · Pitch (i) [°]": 0.0, "Level readings · F2 · Pitch (ii) [°]": 0.0,
                 "Travel readings · Longitudinal · Ruler (i) [mm]": 200, "Travel readings · Longitudinal · Ruler (ii) [mm]": 600,
                 "Travel readings · Longitudinal · Display (i) [mm]": 10, "Travel readings · Longitudinal · Display (ii) [mm]": 411.5,
                 "Travel readings · Vertical · Ruler (i) [mm]": 50, "Travel readings · Vertical · Ruler (ii) [mm]": 150,
                 "Travel readings · Vertical · Display (i) [mm]": 20, "Travel readings · Vertical · Display (ii) [mm]": 122.5,
                 "Slice thickness: Slices with the ramp visible": 20, "Slice thickness: Ramp marker shift [mm]": 47,
                 "High-contrast resolution": 3, "Quick IQ check · Head noise": 3.2, "Quick IQ check · Body noise": 6.6}
        run = service.submit_run(self.db, self.admin, self.assignment["id"], {"qa_date": date.today().isoformat(),
                                 "results": [{"test_id": self.items[n]["test_id"], "value": str(v)} for n, v in typed.items()]})
        got = {r["name"]: r for r in service.get_run(self.db, self.admin, run["id"])["results"]}
        value = lambda n: got[n]["value_num"]
        self.assertAlmostEqual(value("Tabletop level: Roll [°]"), 1.2)          # H1's mean, −1.2
        self.assertAlmostEqual(value("Tabletop level: Pitch [°]"), 0.4)
        self.assertAlmostEqual(value("Table travel: Longitudinal [mm]"), 1.5)
        self.assertAlmostEqual(value("Table travel: Vertical [mm]"), 2.5)
        self.assertAlmostEqual(value("Slice thickness: Measured [mm]"), 47 * math.tan(math.radians(23)) / 20)
        self.assertEqual({n: got[n]["status"] for n in ["Tabletop level: Roll [°]", "Tabletop level: Pitch [°]", "Table travel: Longitudinal [mm]",
                                                       "Table travel: Vertical [mm]", "Slice thickness: Measured [mm]", "High-contrast resolution",
                                                       "Quick IQ check · Head noise", "Quick IQ check · Body noise", "Level readings · H1 · Roll (i) [°]"]},
                         {"Tabletop level: Roll [°]": "fail", "Tabletop level: Pitch [°]": "pass", "Table travel: Longitudinal [mm]": "fail",
                          "Table travel: Vertical [mm]": "pass", "Slice thickness: Measured [mm]": "pass", "High-contrast resolution": "fail",
                          "Quick IQ check · Head noise": "fail", "Quick IQ check · Body noise": "pass", "Level readings · H1 · Roll (i) [°]": "recorded"})


if __name__ == "__main__":
    unittest.main()
