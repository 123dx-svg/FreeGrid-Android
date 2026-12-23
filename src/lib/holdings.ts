import { freedomDays } from "./freedom-math";
import type { AssetItem } from "./models";
import { convertToCny, type CnyRates } from "./currency";

export const securities = [
  { code:"515180", name:"红利 ETF 易方达", type:"ETF", currency:"CNY", ticker:"sh515180" },
  { code:"QQQM", name:"纳斯达克 100", type:"ETF", currency:"USD", ticker:"usQQQM" },
  { code:"SPYM", name:"标普 500", type:"ETF", currency:"USD", ticker:"usSPYM" },
  { code:"SGOV", name:"美国短期国债", type:"ETF", currency:"USD", ticker:"usSGOV" },
  { code:"600036", name:"招商银行", type:"股票", currency:"CNY", ticker:"sh600036" }
] as const;
export type Code = string;
type Kind = "股票"|"ETF";

export function shareAmount(input:string):number|null {
  const text=input.trim();
  if (!/^(?:\d+|\d*\.\d{1,8})$/.test(text)) return null;
  const value=Number(text);
  return Number.isFinite(value) && value>0 ? value : null;
}

export function normalizeCode(input:string) {
  const text = input.trim().toUpperCase();
  const china = /^(SH|SZ)[.:]?(\d{6})$/.exec(text);
  const suffix = /^(\d{6})\.(SH|SZ)$/.exec(text);
  const code = china?.[2] ?? suffix?.[1] ?? text.replace(/\.US$/,"").replace(/-([A-Z])$/, ".$1");
  const market = china?.[1] ?? suffix?.[2];
  const ticker = marketSymbol(code);
  return ticker && (!market || ticker.startsWith(market.toLowerCase())) ? code : "";
}

// 只从规范代码生成查询参数，不直接拼接外部输入。
export function marketSymbol(code:string) {
  if (typeof code !== "string") return null;
  if (/^[56]\d{5}$/.test(code)) return "sh"+code;
  if (/^(?:00|30|15)\d{4}$/.test(code)) return "sz"+code;
  if (/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(code)) return "us"+code;
  return null;
}

export function instrument(code:string, kind?:Kind) {
  const preset = securities.find(s=>s.code===code);
  if (preset) return preset;
  const ticker = marketSymbol(code);
  if (!ticker) return undefined;
  return {ticker, code, type:kind ?? "股票", name:code,
    currency:ticker.startsWith("us") ? "USD" as const : "CNY" as const};
}

export type Quote = {
  code:Code;
  kind?:Kind;
  label?:string;
  price:number;
  previous:number;
  asOf:string; // 市场当地时间，上海或纽约
};
export type Holding = Quote & {
  shares:number;
  cost?:number;
  changes?:{day:string;before:number;recurring?:boolean}[]; // 仅本人确认的定投增持
  // 首次录入日期只用于决定是否提示，不能代替券商的买入日期。
  trackedSince?:string;
  dividendReminders?:Record<string,"ignore"|"show">; // 每个除息日单独处理
};
const positive = (n:unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const cents = (n:number) => Math.round(n*100)/100;

function validTime(stamp: string) {
  if (!/^20\d\d-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stamp)) return false;
  const iso = stamp.replace(" ", "T");
  const d = new Date(iso+"Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,19) === iso;
}

export function validHolding(h:Holding) {
  if (!h || !marketSymbol(h.code)) return false;
  const preset = securities.find(s=>s.code===h.code);
  if (!preset && !h.kind) return false;
  if (h.kind && h.kind!=="股票" && h.kind!=="ETF") return false;
  if (preset && h.kind!=null && h.kind!==preset.type) return false;
  if (h.label != null && (typeof h.label!=="string" || h.label.length>100)) return false;
  if (h.trackedSince !== undefined && (typeof h.trackedSince!=="string" || !validTime(h.trackedSince+" 00:00:00"))) return false;
  const reminders=h.dividendReminders;
  if (reminders!==undefined && (!reminders || typeof reminders!=="object" || Array.isArray(reminders) ||
      !Object.entries(reminders).every(([day,mode])=>validTime(day+" 00:00:00") && (mode==="show" || mode==="ignore")))) return false;
  if (h.changes !== undefined && (!Array.isArray(h.changes) || !h.changes.every((c,i,list)=>
    c && validTime(c.day+" 00:00:00") && positive(c.before) && (c.recurring===undefined || typeof c.recurring==="boolean") && (!i || c.day>list[i-1].day)))) return false;
  return positive(h.price) && positive(h.previous)
    && validTime(h.asOf) && positive(h.shares) && (h.cost === undefined || positive(h.cost))
    && Number.isSafeInteger(Math.round(h.shares * Math.max(h.cost ?? 0, h.price, h.previous)*100));
}

// 仅解析报价数据，拒绝与市场、代码、币种不符的行和非股票/ETF 品种。
export function parseQuotes(text:string): Quote[] {
  const quotes:Quote[]=[];
  for (const match of text.matchAll(/(?:^|[;\n])\s*v_([\w.]+)="([^"\r\n]*)"/g)) {
    const code = match[1].slice(2);
    const target = instrument(code);
    if (!target || target.ticker !== match[1]) continue;
    const row = match[2].split("~");
    const symbol = row[2]?.replace(/\.(OQ|N|AM|O|A|P|Z|BATS|NAS|NY|PK)$/,"");
    if ((symbol !== code && row[2] !== code) || !row.includes(target.currency)) continue;
    const preset = securities.find(s=>s.code===code);
    const kind = row.includes("ETF") || row.includes("GP-ETF") ? "ETF"
      : row.some(f=>/^GP(?:-A(?:-[A-Z]+)?)?$/.test(f)) ? "股票" : preset?.type;
    if (!kind || (preset && kind!==preset.type)) continue;
    const label = row[1]?.trim().slice(0,100) || preset?.name || code;
    const asOf = row[30]?.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3 $4:$5:$6");
    const price = Number(row[3]), previous = Number(row[4]);
    if (!positive(price) || !positive(previous) || !validTime(asOf)) continue;
    quotes.push({code,kind,label,price,previous,asOf});
  }
  return quotes;
}

export function valuation(h:Holding, rates:CnyRates|null) {
  const s = instrument(h.code,h.kind);
  if (!s || !validHolding(h)) return null;
  const currencyAmount = Number((h.shares*h.price).toFixed(8));
  const amount = convertToCny(currencyAmount, s.currency, rates);
  if (amount == null || !positive(currencyAmount) || !Number.isSafeInteger(Math.round(amount*100))) return null;
  return {type:s.type, currency:s.currency, amount, currencyAmount, holding:{...h}};
}

export function pnl(item:AssetItem, basis:"previous"|"cost") {
  const h=item.holding;
  if (!h || h[basis] == null) return null;
  // 同一次估值的汇率折算两端，汇率变动不算作证券涨跌。
  return cents(item.amount * (1 - h[basis]/h.price));
}

export function portfolio(items:AssetItem[]) {
  const positions = items.filter((a):a is AssetItem & {holding:Holding} => !!a.holding);
  const total = cents(positions.reduce((sum,a)=>sum+a.amount,0));
  const change = cents(positions.reduce((sum,a)=>sum+(pnl(a,"previous") ?? 0),0));
  const profit = positions.every(a=>a.holding.cost != null)
    ? cents(positions.reduce((sum,a)=>sum+(pnl(a,"cost") ?? 0),0)) : null;
  return {positions,total,change,profit};
}

export function dayImpact(vm:{ready:boolean; netWorth:number; dailyBurn:number; dailyPassive:number}, gain:number|null) {
  if (!vm.ready || gain == null || vm.dailyBurn <= vm.dailyPassive) return null;
  return freedomDays(vm.netWorth,vm.dailyBurn,vm.dailyPassive)
       - freedomDays(vm.netWorth-gain,vm.dailyBurn,vm.dailyPassive);
}

export const signed = (n:number) => (n>0?"+":n<0?"−":"")+"¥"+Math.abs(n).toLocaleString("zh-CN",{maximumFractionDigits:2});
export function impactText(n:number|null) {
  if (n == null) return "暂不折算";
  const abs = Math.abs(n);
  if (abs < 1/1440) return abs === 0 ? "无变化" : "不足 1 分钟";
  const [v,unit] = abs >= 1 ? [abs,"天"] as const : abs >= 1/24 ? [abs*24,"小时"] as const : [abs*1440,"分钟"] as const;
  return (n>0?"+":"−") + v.toLocaleString("zh-CN",{maximumFractionDigits:1})+" "+unit;
}
