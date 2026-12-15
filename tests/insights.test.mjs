import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSpending, monthEndDay, recordBillPayment, remainingAfterBills } from "../js/insights.js";
import { summarize } from "../js/summary.js";

const bill = { id: "bill", amount: 69000 };
test("available budget subtracts only unpaid bills; missing budget stays unset", () => {
  assert.deepEqual(remainingAfterBills(488600n, [bill]), { reserved: 69000n, available: 419600n });
  assert.equal(remainingAfterBills(20000n, [bill]).available, -49000n);
  assert.equal(remainingAfterBills(null, [bill]).available, null);
});

test("payment leaves free budget unchanged and cannot be recorded twice", () => {
  const data = { bills: [bill], expenses: [], budgets: { "2026-12": 488600 } };
  const expense = { ...bill, id: "expense", category: "daily" };
  const paid = recordBillPayment(data, bill, expense);
  assert.deepEqual(paid.bills, []);
  assert.deepEqual(paid.expenses, [expense]);
  assert.equal(remainingAfterBills(summarize(paid.expenses, 488600).balance, paid.bills).available, 419600n);
  assert.equal(recordBillPayment(paid, bill, expense), null);
  assert.equal(data.bills.length, 1);
});

test("current-month comparison uses the same cutoff in both periods", () => {
  const e = (date, category, amount) => ({ date, category, amount });
  const rows = [
    e("2026-03-27", "food", 40000), e("2026-03-29", "shopping", 100000),
    e("2026-02-27", "food", 20000), e("2026-02-28", "daily", 9000),
  ];
  const result = compareSpending(rows, "2026-03", "2026-03-31");
  assert.equal(result.day, 28);
  assert.equal(result.total, 40000n);
  assert.equal(result.before, 29000n);
  assert.equal(result.delta, 11000n);
  assert.deepEqual(result.byCategory, [{ key: "food", delta: 20000n }, { key: "daily", delta: -9000n }]);
  assert.equal(compareSpending(rows, "2026-03", "2026-04-01").total, 140000n);
  assert.equal(compareSpending(rows, "2026-04", "2026-03-31"), null);
  assert.equal(monthEndDay("0004-02"), 29);
});
