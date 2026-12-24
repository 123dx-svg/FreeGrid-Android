import { validHolding, instrument } from "./holdings";
import type { BackupJSON } from "./models";
import { validForeignCash } from "./cash";

const amount = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
const optional = (value: unknown) => value == null || typeof value === "string";
const date = (s: unknown) => {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(s)) return false;
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s.slice(0, 10);
};

/** 在预览前拒绝结构错误的备份，避免把解析默认值写进现有账本。 */
export function validLedger(data: BackupJSON | null | undefined): data is BackupJSON {
  if (!data || !(Array.isArray(data.expenses) || Array.isArray(data.incomes))) return false;
  const a = data.assets;
  if (a?.foreign_cash !== undefined && !validForeignCash(a.foreign_cash)) return false;
  if (a != null && (!Number.isFinite(a.total) || (a.liabilities != null && !amount(a.liabilities)))) return false;
  for (const rows of [a?.asset_items, a?.liability_items, data.expenses, data.incomes, data.passive_sources]) {
    if (rows != null && (!Array.isArray(rows) || rows.some(r => !r || typeof r !== "object"))) return false;
  }
  for (const row of [...(data.expenses ?? []), ...(data.incomes ?? [])]) {
    if (!amount(row.amount) || !date(row.date) || !optional(row.note)) return false;
  }
  if (data.expenses?.some(e => typeof e.category !== "string") || data.incomes?.some(i => typeof i.source !== "string")) return false;
  const dividendIds=new Set<string>();
  for (const {dividend_id:id} of data.incomes ?? []) {
    if (id==null) continue;
    if (typeof id!=="string" || !/^(?:[A-Z]{1,6}(?:\.[A-Z])?|\d{6})\|\d{4}-\d{2}-\d{2}$/.test(id) ||
        !date(id.split("|")[1]) || dividendIds.has(id)) return false;
    dividendIds.add(id);
  }
  if (data.passive_sources?.some(p => typeof p.name !== "string" || !amount(p.monthly_amount))) return false;
  for (const item of [...(a?.asset_items ?? []), ...(a?.liability_items ?? [])]) {
    if (!amount(item.amount) || typeof item.type !== "string" || (item.rate != null && !amount(item.rate))) return false;
  }
  if (a?.asset_items?.some(item => !optional(item.name) || (item.currency != null && item.currency !== "CNY" &&
    (!(item.currency === "USD" || item.currency === "HKD") || !amount(item.currency_amount))))) return false;
  for (const item of a?.asset_items ?? []) {
    if (item.holding == null) continue;
    const s = instrument(item.holding.code,item.holding.kind);
    if (!s || !validHolding(item.holding) || s.type !== item.type || s.currency !== (item.currency ?? "CNY")) return false;
  }
  const meta = data.app_meta;
  if (meta?.balance_confirmed != null && typeof meta.balance_confirmed !== "boolean") return false;
  if (meta?.history_only) {
    for (const key of ["expenses", "incomes"] as const) {
      const indexes = meta.history_only[key];
      if (!Array.isArray(indexes) || indexes.some(i => !Number.isInteger(i) || i < 0 || i >= (data[key]?.length ?? 0))) return false;
    }
  }
  return true;
}

export function canRestoreLedger(data: BackupJSON) {
  const a = data.assets;
  if (!validLedger(data) || !a || data.app_meta?.scope === "year") return false;
  // 老版按年文件写入了占位的零资产。范围不明时只提供合并。
  return data.app_meta?.scope === "ledger" || !!(a.total || a.liabilities ||
    a.asset_items?.length || a.liability_items?.length || data.passive_sources?.length);
}

export function localFileOnly(filename: string, text: string) {
  return /\.json$/i.test(filename) || /^\s*[{\[]/.test(text) || /freegrid-(?:full|data-v1|settings-v1|ai-v1)/i.test(text);
}
