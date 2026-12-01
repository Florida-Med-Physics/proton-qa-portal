"""One-sided limits (Brook, 2026-11-30: "Add ≥ / ≤ limits"): a test whose description says "[rule: at-least]" passes when its
result reaches the Action value, "[rule: at-most]" when it does not pass it; no baseline is needed and there is no Warning
step. The browser backend (docs/local-backend.js) and the QA form (app.js) judge the same way: tests/test_one_sided.cjs."""
import unittest

from portal import qa


class OneSidedLimits(unittest.TestCase):
    def limits(self, rule, fail=2.5, expected=None, warn=None):
        return qa.resolve_limits({"description": f"High contrast resolution [rule: {rule}]", "expected": expected, "warn": warn, "fail": fail, "tol_mode": "absolute"})

    def test_rule_is_read_from_the_description(self):
        self.assertEqual(self.limits("at-least")["criterion"], "at-least")
        self.assertEqual(self.limits("at-most")["criterion"], "at-most")
        self.assertNotIn("criterion", qa.resolve_limits({"description": "Plain", "expected": 1, "warn": None, "fail": 1, "tol_mode": "absolute"}))

    def test_at_least(self):
        limits = self.limits("at-least")
        self.assertEqual([qa.evaluate("numeric", v, limits) for v in (3.4, 2.5, 2.4999999999, 2.4)], ["pass", "pass", "pass", "fail"])

    def test_at_most(self):
        limits = self.limits("at-most", fail=2.8)
        self.assertEqual([qa.evaluate("numeric", v, limits) for v in (1.2, 2.8, 2.81)], ["pass", "pass", "fail"])

    def test_no_baseline_needed_and_no_warning_step(self):
        self.assertEqual(qa.evaluate("numeric", 2.6, self.limits("at-least", expected=None, warn=3.0)), "pass")
        self.assertEqual(qa.evaluate("numeric", 2.6, self.limits("at-least", expected=10)), "pass", "the baseline is not what it is judged on")

    def test_without_an_action_value_it_is_recorded(self):
        self.assertEqual(qa.evaluate("numeric", 1, self.limits("at-least", fail=None)), "recorded")

    def test_a_machine_value_sets_the_threshold(self):
        limits = qa.resolve_limits({"description": "[rule: at-least]", "expected": None, "warn": None, "fail": 2.5, "tol_mode": "absolute"},
                                   queue_item={"fail": None}, override={"fail": 3.0})
        self.assertEqual((limits["fail"], qa.evaluate("numeric", 2.8, limits)), (3.0, "fail"))


if __name__ == "__main__":
    unittest.main()
