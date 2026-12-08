const fullDateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "full",
  timeZone: "UTC",
});

export function calendarDays(month) {
  const first = new Date(month + "-01T00:00:00Z");
  const leading = first.getUTCDay();
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const dayCount = last.getUTCDate();
  const cellCount = Math.ceil((leading + dayCount) / 7) * 7;

  return Array.from({ length: cellCount }, (_, index) => {
    const day = index - leading + 1;
    return day >= 1 && day <= dayCount
      ? month + "-" + String(day).padStart(2, "0")
      : null;
  });
}

export function dailyTotals(expenses) {
  const totals = new Map();
  for (const { date, amount } of expenses) {
    totals.set(date, (totals.get(date) ?? 0n) + BigInt(amount));
  }
  return totals;
}

export function dateLabel(date) {
  return fullDateFormat.format(new Date(date + "T00:00:00Z"));
}
