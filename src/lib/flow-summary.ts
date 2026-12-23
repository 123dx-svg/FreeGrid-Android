export type FlowKind = "expense" | "income";
type Entry = { date: Date; amount: number; name: string; kind: FlowKind };

export const monthId = (d: Date) => d.getFullYear() * 12 + d.getMonth();

export interface FlowView {
  month: number | null;
  kind: FlowKind;
  selected: string | null;
  expanded: boolean;
  allDates: boolean;
  query: string;
  limit: number;
}

export function initialFlowView(): FlowView {
  return { month: null, kind: "expense", selected: null, expanded: false, allDates: false, query: "", limit: 25 };
}

// 日期按本地自然日计算，当月仅统计截至今天的流水。金额先转分，再做汇总。
export function monthSummary<T extends Entry>(entries: T[], month: number, today: Date) {
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const rows = entries.filter(t => monthId(t.date) === month && t.date < cutoff);
  const cents = { expense: 0, income: 0 };
  for (const t of rows) cents[t.kind] += Math.round(t.amount * 100);
  return { rows, expense: cents.expense / 100, income: cents.income / 100, net: (cents.income - cents.expense) / 100 };
}

export type FlowSlice = {
  key: string;
  label: string;
  names: string[];
  count: number;
  cents: number;
  fraction: number;
  start: number;
};

// 图例最多五行。尾部合并时仍保留所有分类，以便准确筛选原始记录。
export function flowSlices(rows: Entry[], kind: FlowKind): FlowSlice[] {
  const byName = new Map<string, { name: string; cents: number; count: number }>();
  let total = 0;
  for (const row of rows) {
    if (row.kind !== kind) continue;
    const cents = Math.round(row.amount * 100);
    if (cents <= 0) continue;
    total += cents;
    const part = byName.get(row.name) ?? { name: row.name, cents: 0, count: 0 };
    part.cents += cents;
    part.count++;
    byName.set(row.name, part);
  }
  const ranked = [...byName.values()].sort((a, b) => b.cents - a.cents);
  const parts = ranked.slice(0, ranked.length > 5 ? 4 : 5).map(x => [x]);
  if (ranked.length > 5) parts.push(ranked.slice(4));
  let offset = 0;
  return parts.map(group => {
    const cents = group.reduce((n, x) => n + x.cents, 0);
    const start = offset / total;
    offset += cents;
    return {
      key: group.length > 1 ? "rest" : "category:" + group[0].name,
      label: group.length > 1 ? "其余 " + group.length + " 项" : group[0].name,
      names: group.map(x => x.name),
      count: group.reduce((n, x) => n + x.count, 0),
      cents, start, fraction: cents / total
    };
  });
}
