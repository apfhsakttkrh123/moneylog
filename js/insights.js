import { categories, offsetMonth, summarize } from "./summary.js";

export function monthEndDay(month) {
  // UTC ISO parsing also handles the app's supported years 0001–0099.
  const start = new Date(month + "-01T00:00:00Z");
  start.setUTCMonth(start.getUTCMonth() + 1, 0);
  return start.getUTCDate();
}

export function remainingAfterBills(balance, bills) {
  const reserved = bills.reduce((sum, bill) => sum + BigInt(bill.amount), 0n);
  return { reserved, available: balance === null ? null : balance - reserved };
}

export function compareSpending(expenses, month, today) {
  const previous = offsetMonth(month, -1);
  const current = today.slice(0, 7);
  if (previous === month || month > current) return null;
  const samePeriod = month === current;
  const day = Math.min(Number(today.slice(-2)), monthEndDay(previous));
  const inPeriod = target => expenses.filter(({ date }) =>
    date.slice(0, 7) === target && (!samePeriod || Number(date.slice(-2)) <= day));
  const now = summarize(inPeriod(month));
  const before = summarize(inPeriod(previous));
  const sumFor = (s, key) => s.byCategory.find(row => row.category === key)?.amount ?? 0n;
  const byCategory = Object.keys(categories).map(key => ({
    key, delta: sumFor(now, key) - sumFor(before, key),
  })).filter(row => row.delta !== 0n).sort((a, b) => {
    const magnitude = x => x < 0n ? -x : x;
    const diff = magnitude(b.delta) - magnitude(a.delta);
    return diff > 0n ? 1 : diff < 0n ? -1 : 0;
  });
  return { previous, day: samePeriod ? day : null, total: now.total, before: before.total, delta: now.total - before.total, byCategory };
}

export function recordBillPayment(data, bill, expense) {
  if (!data.bills?.some(item => item.id === bill.id)) return null;
  return {
    ...data,
    bills: data.bills.filter(item => item.id !== bill.id),
    expenses: [expense, ...data.expenses],
  };
}
