import { DIVIDEND, type Income } from "./models";
import { convertToCny, localDayKey, type CnyRates } from "./currency";
import { instrument, type Holding } from "./holdings";
import { validPayout, type Payout } from "./payout-feed";

export function dividendSchedule(holdings:Holding[], feed:Record<string,Payout[]>, incomes:Income[], today:string) {
  const start=new Date(Date.parse(today)-29*86400000).toISOString().slice(0,10);
  const seen=new Set(incomes.map(i=>i.dividendId));
  const result=[];
  for (const h of holdings) {
    for (const p of feed[h.code] ?? []) {
      const id=h.code+"|"+p.ex;
      if (!validPayout(p,h.code) || p.pay<start || seen.has(id)) continue;
      // 旧版手工确认的股息没有事件编号，按证券与派息日匹配。
      if (incomes.some(i=>!i.dividendId && i.source===DIVIDEND && i.note.startsWith(h.code+" · ") && localDayKey(i.date)===p.pay)) continue;
      const shares=h.changes?.find(change=>change.day>=p.ex)?.before ?? h.shares;
      const gross=Number((shares*p.perShare).toFixed(8));
      if (!Number.isSafeInteger(Math.round(gross*100)) || gross<=0) continue;
      seen.add(id);
      const choice=h.dividendReminders?.[p.ex];
      const hidden=choice==="ignore" || (!choice && !!h.trackedSince && p.ex<=h.trackedSince);
      result.push({...p,id,shares,gross,due:p.pay<=today,hidden});
    }
  }
  return result.sort((a,b)=>a.due===b.due ? (a.due?b.pay.localeCompare(a.pay):a.pay.localeCompare(b.pay)) : a.due?-1:1);
}
export type Forecast=ReturnType<typeof dividendSchedule>[number];
export function forecasts(...args:Parameters<typeof dividendSchedule>) {
  return dividendSchedule(...args).filter(row=>!row.hidden);
}

export function dividendEntry(code:string, text:string, currency:"CNY"|"USD", day:string, rates:CnyRates|null, now=new Date()) {
  const target=instrument(code);
  if (!target || (currency==="USD" && target.currency!=="USD")) return null;
  const date = new Date(day+"T12:00:00");
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(+date) || localDayKey(date)!==day || day>localDayKey(now)) return null;
  if (day===localDayKey(now)) date.setTime(+now);
  if (!/^(?:\d+|\d*\.\d{1,8})$/.test(text.trim())) return null;
  const paid=Number(text);
  const amount=convertToCny(paid,currency,rates);
  if (!amount || !Number.isSafeInteger(Math.round(amount*100))) return null;
  // 以实际到账为准。分红资格和税后金额不能用今天的份额反推。
  const note=code+" · 到账 "+currency+" "+paid;
  return {code,day,amount,date,note};
}

export function sameDividend(rows:Income[], entry:NonNullable<ReturnType<typeof dividendEntry>>) {
  return rows.some(i=>i.source===DIVIDEND && localDayKey(i.date)===entry.day &&
    (i.note===entry.note || (i.note.startsWith(entry.code+" · ") && i.amount===entry.amount)));
}

export function passiveReceipts(rows:Income[], now=new Date()) {
  const today=localDayKey(now);
  let actual=0, dividends=0, yearDividends=0;
  for (const i of rows) {
    if (!i.isPassive || i.date.getFullYear()!==now.getFullYear() || localDayKey(i.date)>today) continue;
    if (i.source===DIVIDEND) yearDividends+=i.amount;
    if (i.date.getMonth()!==now.getMonth()) continue;
    actual+=i.amount;
    if (i.source===DIVIDEND) dividends+=i.amount;
  }
  return {actual,dividends,yearDividends};
}
