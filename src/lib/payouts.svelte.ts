import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { localDayKey } from "./currency";
import { fetchPayouts, validPayout, type Payout, type PayoutKind } from "./payout-feed";
import type { AssetItem } from "./models";

export const payouts=$state({
  today:localDayKey(), rows:{} as Record<string,Payout[]>,
  pending:0, unavailable:{} as Record<string,boolean>
});
const attempts=new Map<string,number>();
const active=new Set<string>();

async function download(code:string,kind:PayoutKind):Promise<Payout[]> {
  if (Capacitor.isNativePlatform()) {
    return fetchPayouts(code,kind,async url=>{
      const response=await CapacitorHttp.get({url,responseType:"text",connectTimeout:6500,readTimeout:6500});
      if(response.status!==200) throw Error("Unavailable");
      return typeof response.data==="string" ? response.data : JSON.stringify(response.data);
    });
  }
  if (!import.meta.env.DEV) return [];
  const response=await fetch("/__dividends/"+kind+"/"+encodeURIComponent(code),{
    credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(16000)
  });
  if(!response.ok) return [];
  const rows=await response.json();
  return Array.isArray(rows) ? rows.filter(p=>validPayout(p,code)) : [];
}

// 当天成功的查询在内存中复用。离线或暂无记录时，数小时后再试。
export function refreshPayouts(items:AssetItem[],manual=false) {
  const today=localDayKey();
  payouts.today=today;
  for (const item of items) {
    const code=item.holding?.code;
    if(!code || active.has(code)) continue;
    const last=attempts.get(code);
    if(!manual && last && localDayKey(new Date(last))===today &&
        (!payouts.unavailable[code] || Date.now()-last<4*3600_000)) continue;
    attempts.set(code,Date.now());
    active.add(code);
    payouts.pending++;
    void download(code,item.type==="ETF"?"etf":"stock").catch(()=>[]).then(rows=>{
      payouts.unavailable[code]=!rows.length;
      if(rows.length) payouts.rows[code]=rows;
    }).finally(()=>{
      active.delete(code);
      payouts.pending--;
    });
  }
}
