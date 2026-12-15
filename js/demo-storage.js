// Sample records for the standalone MoneyLog demonstration. No browser storage is accessed.
export const STORAGE_KEY = "moneylog:demo-memory";
export class StorageConflict extends Error {}
const today = new Date();
const pad = n => String(n).padStart(2, "0");
const month = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
const previousDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
const previous = `${previousDate.getFullYear()}-${pad(previousDate.getMonth() + 1)}`;
const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
const previousItems = [
  [14, "food", "장보기", 54000], [11, "transport", "교통카드 충전", 50000],
  [10, "daily", "생활용품", 29900], [8, "other", "영화 관람", 15000],
  [7, "shopping", "후드티", 49800], [6, "food", "외식", 27000],
  [4, "daily", "헬스장 이용료", 55000], [1, "food", "주말 외식", 20500],
  [0, "food", "점심", 12000], [0, "transport", "대중교통", 3200],
].map(([offset, category, title, amount], i) => ({
  id: `previous-${i + 1}`,
  date: `${previous}-${pad(Math.max(1, Math.min(today.getDate(), new Date(today.getFullYear(), today.getMonth(), 0).getDate()) - offset))}`,
  category, title, amount, memo: "지난달 예시",
}));
const bills = [
  [4, "인터넷 요금", 49000], [10, "구독 서비스", 20000],
].map(([offset, title, amount], i) => ({
  id: `bill-${i + 1}`, date: `${month}-${pad(Math.min(monthEnd, today.getDate() + offset))}`,
  category: "daily", title, amount, memo: "미납 고정비 예시",
}));
const items = [
  [14,"food","장보기",58300,"일주일 식재료"],
  [14,"transport","지하철 충전",50000,"출퇴근 교통비"],
  [12,"daily","휴대폰 요금",45000,"월 정기 지출"],
  [11,"shopping","겨울 니트",67900,"의류"],
  [10,"food","친구와 저녁",32000,"외식"],
  [8,"other","영화 관람",15000,"여가생활"],
  [7,"daily","생활용품",24500,"세제와 휴지"],
  [6,"transport","택시",13200,"귀가"],
  [5,"food","카페",6500,"커피와 간식"],
  [4,"other","전시회 입장권",22000,"여가생활"],
  [3,"shopping","운동화",89000,"의류·잡화"],
  [2,"daily","헬스장 이용료",55000,"운동"],
  [1,"food","주말 브런치",18500,"외식"],
  [0,"food","점심",11500,"오늘 식비"],
  [0,"transport","버스·지하철",3000,"오늘 교통비"],
];
let raw = JSON.stringify({
  version: 1,
  budgets: { [month]: 1000000 },
  bills,
  expenses: items.map(([offset,category,title,amount,memo], i) => ({
    id: `sample-${i+1}`,
    date: `${month}-${pad(Math.max(1, today.getDate() - offset))}`,
    category, title, amount, memo
  })).concat(previousItems)
});
export function loadData() { return { raw, data: JSON.parse(raw) }; }
export async function saveData(expectedRaw, data) {
  if (expectedRaw !== raw) throw new StorageConflict();
  raw = JSON.stringify(data);
  return raw;
}
