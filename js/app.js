import {
  categories, filterExpenses, formatPercent, formatWon, isAmount, isDate, isMonth,
  localDate, monthlyExpenses, offsetMonth, summarize,
} from "./summary.js";
import { calendarDays, dailyTotals, dateLabel } from "./calendar.js?v=20261208-3";
import { loadData, saveData, StorageConflict, STORAGE_KEY } from "./storage.js?v=20261215-insights";
import { compareSpending, recordBillPayment, remainingAfterBills, monthEndDay } from "./insights.js?v=20261215-insights";

const byId = id => document.getElementById(id);
const monthInput = byId("month");
const searchInput = byId("search");
const categoryFilter = byId("category-filter");
const resultCount = byId("result-count");
const dialog = byId("editor");
const form = byId("editor-form");
const fields = form.elements;
const expenseFields = byId("expense-fields");
const budgetFields = byId("budget-fields");
const saveButton = byId("save-editor");
const cancelButton = byId("cancel-editor");
const editorError = byId("editor-error");
const dashboard = byId("dashboard-view");
const ledger = byId("expenses-view");
const calendar = byId("calendar-grid");
const dayList = byId("day-list");
const dayAdd = byId("day-add");
const budgetButton = document.querySelector("[data-action='budget']");
const addButtons = document.querySelectorAll("[data-action='add']");
const navigation = document.querySelectorAll(".navigation a");
const RECENT_LIMIT = 5;

let today = localDate();
let selectedDate = today;
let selectedMonth = selectedDate.slice(0, 7);
let snapshot = null;
let monthExpenses = [];
let monthBills = [];
let monthDayTotals = new Map();
let editor = null;
let saving = false;
let storageRefreshPending = false;

function refreshStorage() {
  storageRefreshPending = false;
  const warning = byId("storage-error");
  try {
    snapshot = loadData();
    warning.hidden = true;
  } catch {
    snapshot = null;
    warning.textContent = "저장된 데이터를 읽을 수 없습니다. 브라우저의 사이트 저장 설정을 확인하고 새로고침해 주세요. 저장된 데이터는 그대로 유지됩니다.";
    warning.hidden = false;
  }
  for (const button of [...addButtons, budgetButton, byId("bill-add")]) button.disabled = !snapshot;
  renderMonth();
}

for (const [key, label] of Object.entries(categories)) {
  categoryFilter.add(new Option(label, key));
  fields.category.add(new Option(label, key));
}

function monthLabel(month) {
  const [year, number] = month.split("-").map(Number);
  return year + "년 " + number + "월";
}

function setText(id, value) {
  byId(id).textContent = value;
}

function expenseRow(expense, editable) {
  const row = byId("expense-row").content.firstElementChild.cloneNode(true);
  row.dataset.category = expense.category;
  const category = categories[expense.category];
  row.querySelector(".category-mark").textContent = category.slice(0, 1);
  row.querySelector(".expense-title").textContent = expense.title;
  row.querySelector(".expense-meta").textContent = expense.date.slice(5).replace("-", ".") + " · " + category;
  row.querySelector(".expense-amount").textContent = formatWon(expense.amount);
  if (editable) {
    const memo = row.querySelector(".expense-memo");
    memo.textContent = expense.memo;
    memo.hidden = expense.memo === "";
    const actions = row.querySelector(".row-actions");
    actions.hidden = false;
    for (const button of actions.querySelectorAll("button")) {
      button.dataset.id = expense.id;
      button.setAttribute("aria-label", expense.title + " " + button.textContent.trim());
    }
  }
  return row;
}

function categoryRow(item, total) {
  const row = byId("category-row").content.firstElementChild.cloneNode(true);
  row.dataset.category = item.category;
  row.querySelector(".category-name").textContent = categories[item.category];
  row.querySelector(".category-amount").textContent = formatWon(item.amount);
  row.querySelector(".category-share").textContent = formatPercent(item.share, total - item.amount);
  row.querySelector(".category-track span").style.width = item.share + "%";
  return row;
}

function renderList() {
  const filtered = filterExpenses(monthExpenses, searchInput.value, categoryFilter.value);
  byId("expense-list").replaceChildren(...filtered.map(expense => expenseRow(expense, true)));
  resultCount.textContent = snapshot ? filtered.length + "건" : "";
  byId("list-empty").hidden = filtered.length !== 0;
  const hasFilter = searchInput.value.trim() !== "" || categoryFilter.value !== "";
  setText("list-empty-message", !snapshot ? "지출 내역을 불러올 수 없습니다."
    : hasFilter ? "검색 조건에 맞는 지출이 없습니다." : "이 달에 등록된 지출이 없습니다.");
  byId("list-empty").querySelector("button").hidden = !snapshot || hasFilter;
}

function markSelectedDate(button) {
  const selected = button.dataset.date === selectedDate;
  button.setAttribute("aria-pressed", String(selected));
  button.tabIndex = selected ? 0 : -1;
}

function renderCalendar() {
  const restoreFocus = calendar.contains(document.activeElement);
  setText("calendar-heading", monthLabel(selectedMonth) + " 소비 캘린더");
  const days = calendarDays(selectedMonth).map(date => {
    if (!date) {
      const blank = document.createElement("div");
      blank.className = "calendar-blank";
      blank.setAttribute("aria-hidden", "true");
      return blank;
    }

    const button = byId("calendar-cell").content.firstElementChild.cloneNode(true);
    const amount = monthDayTotals.get(date) ?? 0n;
    const spend = snapshot ? formatWon(amount) : "—";
    button.dataset.date = date;
    button.dataset.spent = String(amount > 0n);
    button.querySelector(".calendar-date").textContent = Number(date.slice(-2));
    button.querySelector(".calendar-spend").textContent = spend;
    const dueCount = monthBills.filter(bill => bill.date === date).length;
    button.querySelector(".calendar-date").textContent += dueCount ? " ·" : "";
    button.setAttribute("aria-label", dateLabel(date) + ", " + (snapshot ? spend : "지출 조회 불가")
      + (dueCount ? ", 고정비 예정 " + dueCount + "건" : ""));
    if (date === today) button.setAttribute("aria-current", "date");
    markSelectedDate(button);
    return button;
  });
  calendar.replaceChildren(...days);
  if (restoreFocus) calendar.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function renderDay() {
  const entries = monthExpenses.filter(expense => expense.date === selectedDate);
  const label = dateLabel(selectedDate);
  byId("day-date").dateTime = selectedDate;
  setText("day-date", label);
  setText("day-count", snapshot ? "지출 " + entries.length + "건" : "지출을 불러올 수 없습니다.");
  setText("day-total", snapshot ? formatWon(monthDayTotals.get(selectedDate) ?? 0n) : "—");
  dayAdd.setAttribute("aria-label", label + " 지출 추가");
  dayList.replaceChildren(...entries.map(expense => expenseRow(expense, true)));
  byId("day-empty").hidden = !snapshot || entries.length !== 0;
  setText("day-empty", "이날 등록된 지출이 없습니다.");
  const due = monthBills.filter(bill => bill.date === selectedDate);
  byId("day-bills").hidden = due.length === 0;
  setText("day-bills", due.length ? "납부 예정: " + due.map(bill => bill.title + " " + formatWon(bill.amount)).join(" · ") : "");
}

// A hypothetical purchase never calls saveData or changes the ledger.
function estimatePurchase(balance, price, date) {
  const days = monthEndDay(date.slice(0, 7)) - Number(date.slice(-2)) + 1;
  const after = balance - price;
  const daily = amount => amount > 0n ? amount / BigInt(days) : 0n;
  return { days, after, beforePerDay: daily(balance), afterPerDay: daily(after) };
}

function renderPurchaseSimulator(balance) {
  const input = byId("purchase-price");
  const date = localDate();
  const currentMonth = date.slice(0, 7) === selectedMonth;
  const hint = !currentMonth ? "이번 달로 돌아오면 구매 전후를 비교할 수 있습니다."
    : !snapshot ? "저장된 내역을 불러온 뒤에 이용할 수 있습니다."
    : balance === null ? "먼저 이번 달 예산을 설정해 주세요." : "";
  input.disabled = Boolean(hint);
  if (hint || input.value === "" || !isAmount(input.valueAsNumber)) {
    setText("purchase-result", hint || (input.value === ""
      ? "구매 예정 금액을 입력하면 하루 예산이 얼마나 달라지는지 보여드립니다."
      : "구매 예정 금액은 1원 이상 정수로 입력해 주세요."));
    setText("purchase-balance", "");
    return;
  }
  const { days, after, beforePerDay, afterPerDay } = estimatePurchase(balance, BigInt(input.valueAsNumber), date);
  setText("purchase-result", "하루에 쓸 수 있는 금액: " + formatWon(beforePerDay)
    + " → " + formatWon(afterPerDay) + " (오늘 포함 월말까지 " + days + "일)");
  setText("purchase-balance", after < 0n
    ? "구매하면 고정비 반영 후 예산에서 " + formatWon(-after) + " 부족"
    : "구매 후 자유 생활비 " + formatWon(after));
}

function billRow(bill) {
  const row = expenseRow(bill, true);
  const actions = row.querySelector(".row-actions");
  actions.querySelector('[data-action="edit"]').dataset.action = "bill-edit";
  actions.querySelector('[data-action="delete"]').dataset.action = "bill-delete";
  const pay = document.createElement("button");
  pay.type = "button";
  pay.className = "button compact";
  pay.dataset.action = "bill-pay";
  pay.dataset.id = bill.id;
  pay.textContent = "납부 기록";
  pay.setAttribute("aria-label", bill.title + " 납부 기록");
  actions.prepend(pay);
  return row;
}

function renderBills(balance) {
  const { reserved, available } = remainingAfterBills(balance, monthBills);
  setText("bill-formula", !snapshot ? "저장된 내역을 불러올 수 없습니다."
    : "미납 고정비 " + formatWon(reserved) + (available === null ? " · 월 예산을 설정하면 자유 생활비가 표시됩니다."
      : " · 잔여 예산 " + formatWon(balance) + "에서 차감"));
  setText("bill-available", available === null ? "—"
    : available < 0n ? formatWon(-available) + " 부족" : formatWon(available));
  byId("bill-list").replaceChildren(...monthBills.map(billRow));
  byId("bill-empty").hidden = !snapshot || monthBills.length !== 0;
  return available;
}

function renderComparison() {
  const result = snapshot ? compareSpending(snapshot.data.expenses, selectedMonth, today) : null;
  const list = byId("comparison-list");
  list.replaceChildren();
  if (!result) {
    setText("comparison-period", !snapshot ? "저장된 내역을 불러올 수 없습니다." : "비교할 수 있는 지난달 또는 지출 기간이 없습니다.");
    setText("comparison-total", "");
    return;
  }
  const { previous, day, total, before, delta, byCategory } = result;
  setText("comparison-period", monthLabel(selectedMonth) + " vs " + monthLabel(previous)
    + (day ? " · 양쪽 모두 1~" + day + "일" : " · 각 월 전체"));
  const change = n => n === 0n ? "변화 없음" : formatWon(n < 0n ? -n : n) + (n > 0n ? " 더 지출" : " 덜 지출");
  setText("comparison-total", total === 0n && before === 0n ? "두 기간 모두 등록된 지출이 없습니다."
    : change(delta) + " · " + formatWon(before) + " → " + formatWon(total));
  for (const { key, delta } of byCategory) {
    const li = document.createElement("li");
    li.textContent = categories[key] + ": " + change(delta);
    list.append(li);
  }
}

function renderDashboard() {
  const budget = snapshot?.data.budgets[selectedMonth];
  const summary = summarize(monthExpenses, budget);
  renderPurchaseSimulator(renderBills(summary.balance));
  renderComparison();
  const hasBudget = summary.balance !== null;
  const exceeded = hasBudget && summary.balance < 0n;

  setText("total-spent", snapshot ? formatWon(summary.total) : "—");
  setText("expense-count", snapshot ? "지출 " + monthExpenses.length + "건" : "지출을 불러올 수 없습니다.");
  setText("budget-amount", !snapshot ? "—" : hasBudget ? formatWon(budget) : "미설정");
  setText("budget-detail", monthLabel(selectedMonth) + " 예산");
  setText("balance-amount", hasBudget ? formatWon(exceeded ? -summary.balance : summary.balance) : "—");
  setText("balance-detail", exceeded ? "예산 초과" : summary.balance === 0n ? "예산 소진" :
    hasBudget ? "고정비 차감 전 잔여 예산" : snapshot ? "월 예산을 설정해 주세요." : "예산을 불러올 수 없습니다.");
  byId("balance-amount").closest(".metric").classList.toggle("over-budget", exceeded);
  budgetButton.textContent = hasBudget ? "예산 수정" : "예산 설정";

  const progress = byId("budget-progress");
  progress.hidden = !hasBudget;
  progress.value = hasBudget ? Math.min(100, summary.usage) : 0;
  progress.classList.toggle("over-budget", exceeded);
  const usageText = hasBudget
    ? formatPercent(summary.usage, summary.balance) + " 사용"
    : "예산을 설정하면 사용률을 확인할 수 있습니다.";
  progress.setAttribute("aria-valuetext", usageText);
  setText("budget-usage", usageText);
  byId("budget-usage").hidden = !snapshot;

  byId("category-list").replaceChildren(...summary.byCategory.map(item => categoryRow(item, summary.total)));
  byId("category-empty").hidden = !snapshot || summary.byCategory.length !== 0;
  byId("recent-list").replaceChildren(...monthExpenses.slice(0, RECENT_LIMIT).map(expense => expenseRow(expense, false)));
  byId("recent-empty").hidden = !snapshot || monthExpenses.length !== 0;
}

function renderMonth() {
  monthInput.value = selectedMonth;
  byId("today-caption").dateTime = today;
  setText("today-caption", dateLabel(today));
  byId("previous-month").disabled = offsetMonth(selectedMonth, -1) === selectedMonth;
  byId("next-month").disabled = offsetMonth(selectedMonth, 1) === selectedMonth;
  monthExpenses = snapshot ? monthlyExpenses(snapshot.data.expenses, selectedMonth) : [];
  monthBills = snapshot ? (snapshot.data.bills ?? []).filter(bill => bill.date.startsWith(selectedMonth))
    .sort((a, b) => a.date.localeCompare(b.date)) : [];
  monthDayTotals = dailyTotals(monthExpenses);
  renderCalendar();
  renderDay();
  renderDashboard();
  renderList();
}

function showPage() {
  const onLedger = location.hash === "#expenses";
  dashboard.hidden = onLedger;
  ledger.hidden = !onLedger;
  setText("page-title", onLedger ? "지출 내역" : "월간 대시보드");
  for (const link of navigation) {
    const current = link.hash === (onLedger ? "#expenses" : "#dashboard");
    if (current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

window.addEventListener("hashchange", () => {
  if (location.hash === "#main") return;
  showPage();
  byId("page-title").focus();
});

document.querySelector(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  byId("page-title").focus();
});

window.addEventListener("storage", event => {
  if (event.storageArea !== localStorage || (event.key !== STORAGE_KEY && event.key !== null)) return;
  if (dialog.open) storageRefreshPending = true;
  else refreshStorage();
});

function selectDate(date) {
  selectedDate = date;
  selectedMonth = date.slice(0, 7);
}

function changeMonth(value) {
  if (!isMonth(value) || value === selectedMonth) return;
  selectDate(today.startsWith(value) ? today : value + "-01");
  renderMonth();
}

function syncToday() {
  const current = localDate();
  if (current === today) return;
  if (selectedDate === today && !dialog.open) selectDate(current);
  today = current;
  renderMonth();
}

window.addEventListener("focus", syncToday);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncToday();
});
window.setInterval(syncToday, 60_000);

calendar.addEventListener("click", event => {
  const button = event.target.closest(".calendar-day");
  if (!button || selectedDate === button.dataset.date) return;
  selectDate(button.dataset.date);
  for (const dateButton of calendar.querySelectorAll(".calendar-day")) markSelectedDate(dateButton);
  renderDay();
});

calendar.addEventListener("keydown", event => {
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (!Object.hasOwn(offsets, event.key) || !event.target.matches(".calendar-day")) return;
  event.preventDefault();
  const days = Array.from(calendar.querySelectorAll(".calendar-day"));
  const index = days.indexOf(event.target) + offsets[event.key];
  const next = days[index];
  if (!next) return;
  next.click();
  next.focus();
});

byId("calendar-today").addEventListener("click", () => {
  today = localDate();
  selectDate(today);
  renderMonth();
});
monthInput.addEventListener("change", () => changeMonth(monthInput.value));
monthInput.addEventListener("blur", () => { monthInput.value = selectedMonth; });
byId("previous-month").addEventListener("click", () => changeMonth(offsetMonth(selectedMonth, -1)));
byId("next-month").addEventListener("click", () => changeMonth(offsetMonth(selectedMonth, 1)));
searchInput.addEventListener("input", renderList);
categoryFilter.addEventListener("change", renderList);

const editorTitles = { add: "지출 등록", edit: "지출 수정", delete: "지출 삭제", budget: "월 예산 설정",
  "bill-add": "고정비 예정 등록", "bill-edit": "고정비 예정 수정", "bill-delete": "고정비 예정 삭제", "bill-pay": "납부한 고정비를 지출로 기록" };

function openEditor(action, expense, trigger) {
  const billEditor = ["bill-add", "bill-edit"].includes(action);
  const payingBill = action === "bill-pay";
  const isExpense = action === "add" || action === "edit" || billEditor || payingBill;
  const isBudget = action === "budget";
  const isDelete = action === "delete" || action === "bill-delete";
  editor = { action, expense, month: selectedMonth, trigger };
  form.reset();
  editorError.hidden = true;

  expenseFields.hidden = expenseFields.disabled = !isExpense;
  budgetFields.hidden = budgetFields.disabled = !isBudget;
  setText("editor-title", editorTitles[action]);
  setText("editor-date-label", billEditor ? "납부 예정일" : payingBill ? "실제 납부일" : "지출일");
  setText("editor-name-label", billEditor || payingBill ? "고정비명" : "지출명");
  byId("editor-bill-note").hidden = !payingBill;
  setText("editor-month", monthLabel(selectedMonth));
  byId("editor-month").hidden = !isBudget;
  byId("delete-message").hidden = !isDelete;
  saveButton.textContent = isDelete ? "삭제" : "저장";
  saveButton.classList.toggle("danger", isDelete);
  saveButton.classList.toggle("primary", !isDelete);

  if (isExpense) {
    fields.date.value = payingBill && selectedMonth === today.slice(0, 7) ? today : (expense?.date ?? selectedDate);
    fields.title.value = expense?.title ?? "";
    fields.category.value = expense?.category ?? (billEditor ? "daily" : "");
    fields.amount.value = expense?.amount ?? "";
    fields.memo.value = expense?.memo ?? "";
  } else if (isBudget) {
    fields.budget.value = snapshot.data.budgets[selectedMonth] ?? "";
  } else {
    setText("delete-message", "‘" + expense.title + "’ " + (action === "bill-delete" ? "고정비 예정 기록" : "지출") + "을 삭제하시겠어요?");
  }

  dialog.showModal();
  if (isExpense) fields.title.focus();
  else if (isBudget) fields.budget.focus();
  else cancelButton.focus();
}

document.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled || !snapshot || dialog.open) return;
  const action = button.dataset.action;
  if (!Object.hasOwn(editorTitles, action)) return;
  const expense = (action.startsWith("bill-") ? monthBills : monthExpenses).find(item => item.id === button.dataset.id);
  if (["edit", "delete", "bill-edit", "bill-delete", "bill-pay"].includes(action) && !expense) return;
  openEditor(action, expense, button);
});

cancelButton.addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", event => {
  if (saving) event.preventDefault();
});
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  const { trigger, savedExpenseId } = editor ?? {};
  editor = null;
  if (storageRefreshPending) refreshStorage();
  const visibleList = ledger.hidden ? dayList : ledger;
  const savedRowButton = savedExpenseId
    ? Array.from(visibleList.querySelectorAll('[data-action="edit"]')).find(button => button.dataset.id === savedExpenseId) : null;
  if (savedRowButton) savedRowButton.focus();
  else if (trigger?.isConnected && !trigger.closest("[hidden]")) trigger.focus();
  else if (!ledger.hidden) searchInput.focus();
  else if (!dayAdd.disabled) dayAdd.focus();
  else navigation[0].focus();
});

function showEditorError(message, field) {
  editorError.textContent = message;
  editorError.hidden = false;
  field?.focus();
}

function nextData(action, expense, month) {
  const { data } = snapshot;
  if (action === "budget") {
    const budget = fields.budget.valueAsNumber;
    if (!isAmount(budget)) {
      showEditorError("예산은 1원 이상의 정수로 입력해 주세요.", fields.budget);
      return null;
    }
    return { data: { ...data, budgets: { ...data.budgets, [month]: budget } } };
  }

  if (action === "bill-delete") return { data: { ...data, bills: data.bills.filter(item => item.id !== expense.id) } };

  if (action === "delete") {
    return { data: { ...data, expenses: data.expenses.filter(item => item.id !== expense.id) } };
  }

  const date = fields.date.value;
  const title = fields.title.value.trim();
  const category = fields.category.value;
  const amount = fields.amount.valueAsNumber;
  const checks = [
    [isDate(date), fields.date, "올바른 날짜를 입력해 주세요."],
    [title !== "", fields.title, "지출명을 입력해 주세요."],
    [Object.hasOwn(categories, category), fields.category, "카테고리를 선택해 주세요."],
    [isAmount(amount), fields.amount, "금액은 1원 이상의 정수로 입력해 주세요."],
  ];
  const invalid = checks.find(([valid]) => !valid);
  if (invalid) {
    const [, field, message] = invalid;
    showEditorError(message, field);
    return null;
  }

  const entry = { id: action === "bill-pay" ? crypto.randomUUID() : expense?.id ?? crypto.randomUUID(), date, title, category, amount, memo: fields.memo.value.trim() };
  if (action === "bill-pay") {
    if (date > localDate()) {
      showEditorError("실제 납부일은 오늘 이후로 선택할 수 없습니다.", fields.date);
      return null;
    }
    const next = recordBillPayment(data, expense, entry);
    return next ? { data: next, entry } : null;
  }
  if (action === "bill-add" || action === "bill-edit") {
    const bills = expense ? data.bills.map(item => item.id === expense.id ? entry : item) : [entry, ...(data.bills ?? [])];
    return { data: { ...data, bills }, focusDate: entry.date };
  }
  const expenses = expense
    ? data.expenses.map(item => item.id === expense.id ? entry : item)
    : [entry, ...data.expenses];
  return { data: { ...data, expenses }, entry };
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!editor || saving) return;
  const { action, expense, month } = editor;
  editorError.hidden = true;
  saving = saveButton.disabled = cancelButton.disabled = true;
  try {
    const change = nextData(action, expense, month);
    if (!change) return;
    const { data, entry, focusDate } = change;
    expenseFields.disabled = budgetFields.disabled = true;
    const raw = await saveData(snapshot.raw, data);
    snapshot = { raw, data };
    if (focusDate) selectDate(focusDate);
    if (entry) {
      selectDate(entry.date);
      searchInput.value = "";
      categoryFilter.value = "";
      editor.savedExpenseId = entry.id;
    }
    renderMonth();
    dialog.close();
    const messages = { add: "지출을 등록했습니다.", edit: "지출을 수정했습니다.",
      delete: "지출을 삭제했습니다.", budget: "월 예산을 저장했습니다.",
      "bill-add": "고정비 예정을 등록했습니다.", "bill-edit": "고정비 예정을 수정했습니다.",
      "bill-delete": "고정비 예정을 삭제했습니다.", "bill-pay": "미납 목록에서 빼고 지출에 기록했습니다." };
    setText("announcement", messages[action]);
  } catch (error) {
    if (error instanceof StorageConflict) {
      storageRefreshPending = true;
      showEditorError("다른 탭에서 기록이 변경되었습니다. 입력 내용을 확인한 뒤 창을 닫으면 최신 내역을 불러옵니다.");
    } else {
      showEditorError("저장하지 못했습니다. 브라우저의 사이트 저장 설정을 확인한 뒤 다시 시도해 주세요.");
    }
  } finally {
    saving = saveButton.disabled = cancelButton.disabled = false;
    expenseFields.disabled = expenseFields.hidden;
    budgetFields.disabled = budgetFields.hidden;
  }
});

byId("purchase-price").addEventListener("input", () => {
  const budget = snapshot?.data.budgets[selectedMonth];
  renderPurchaseSimulator(remainingAfterBills(summarize(monthExpenses, budget).balance, monthBills).available);
});

showPage();
refreshStorage();
