import type { Expense } from "./models";

export type SpendingGoal = { category: string; limit: number };
export function monthlyReview(expenses: Pick<Expense,"category" | "amount" | "date">[], goal: SpendingGoal | null, now: Date) {
  const index = (d: Date) => d.getFullYear() * 12 + d.getMonth();
  const month = index(now);
  const changes = new Map<string, number>();
  let current = 0, previous = 0, spent = 0;
  for (const row of expenses) {
    const offset = month - index(row.date);
    if ((offset !== 0 && offset !== 1) || row.date.getDate() > now.getDate()) continue;
    const cents = Math.round(row.amount * 100);
    if (offset === 0) {
      current += cents;
      if (row.category === goal?.category) spent += cents;
    } else previous += cents;
    changes.set(row.category, (changes.get(row.category) ?? 0) + (offset ? -cents : cents));
  }
  const biggest = [...changes].sort((a,b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  return {
    change: previous > 0 ? (current - previous) / 100 : null,
    category: previous && biggest?.[1] ? { name: biggest[0], change: biggest[1] / 100 } : null,
    remaining: goal ? (Math.round(goal.limit * 100) - spent) / 100 : null,
  };
}
