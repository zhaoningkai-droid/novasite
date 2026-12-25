"""Regression for screenshot: spent 0.9013 + next-call upper estimate 1.6181 = 2.5194."""
import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from providers.base import CostLedgerManager,BudgetExceededError,DuplicateUnknownCallError

class BudgetTests(unittest.TestCase):
    def ledger(self,limit):
        return CostLedgerManager([{'status':'succeeded','actual_cny':0.9013}],limit,lambda:None)
    def reserve(self,l,value=1.6181):
        return l.reserve('plan','google_gemini','gemini-4-hydrogen','test',value)
    def test_screenshot_rejected_at_two_allowed_at_three(self):
        with self.assertRaisesRegex(BudgetExceededError,'预计累计 ¥2.5194'):self.reserve(self.ledger(2))
        self.assertEqual(self.reserve(self.ledger(3))['status'],'reserved')
    def test_unlimited_records_cost_without_rejecting_large_estimates(self):
        ledger=self.ledger(0);entry=self.reserve(ledger,100)
        ledger.mark_succeeded(entry,55)
        self.assertAlmostEqual(ledger.spent_cny,55.9013)
    def test_reserved_calls_count_towards_other_company_limit(self):
        ledger=self.ledger(3);self.reserve(ledger)
        with self.assertRaises(BudgetExceededError):ledger.reserve('image','google','image','next',0.6)
    def test_unlimited_does_not_disable_unknown_call_deduplication(self):
        ledger=self.ledger(0);entry=self.reserve(ledger);ledger.mark_unknown_hold(entry,'timeout')
        with self.assertRaises(DuplicateUnknownCallError):self.reserve(ledger)

if __name__=='__main__':unittest.main()
