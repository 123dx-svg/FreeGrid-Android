import { convertToCny, type CnyRates } from "./currency";

export const foreignCodes = ["USD", "HKD"] as const;
export type CashCode = typeof foreignCodes[number];
// Keep the last CNY valuation alongside the original balance for offline restores.
export type ForeignCash = { currency: CashCode; balance: number; cny: number };

export function validForeignCash(rows: ForeignCash[]): boolean {
  return Array.isArray(rows) && rows.length <= foreignCodes.length &&
    rows.every(row => row && foreignCodes.includes(row.currency) &&
      Number.isFinite(row.balance) && row.balance > 0 && Number.isFinite(row.cny) && row.cny >= 0) &&
    new Set(rows.map(row => row.currency)).size === rows.length;
}

export function foreignTotal(rows: ForeignCash[] = []) {
  return rows.reduce((sum, row) => sum + row.cny, 0);
}

export function valueCash(balances: Partial<Record<CashCode, number>>, rates: CnyRates | null,
  previous: ForeignCash[] = []): ForeignCash[] | null {
  const result: ForeignCash[] = [];
  for (const currency of foreignCodes) {
    const balance = balances[currency] ?? 0;
    if (balance === 0) continue;
    const cny = convertToCny(balance, currency, rates) ??
      previous.find(row => row.currency === currency && row.balance === balance)?.cny;
    if (cny == null || !Number.isFinite(cny)) return null;
    result.push({ currency, balance, cny });
  }
  return result;
}
