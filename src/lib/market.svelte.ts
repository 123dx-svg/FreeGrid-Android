import { refreshPayouts } from "./payouts.svelte";
import { applyQuotes, store, saveStatus } from "./store.svelte";
import { fxState, refreshDailyFxRates } from "./fx.svelte";
import { parseQuotes, securities, marketSymbol, instrument, type Code, type Quote } from "./holdings";

const INTERVAL = 15 * 60_000;
export const market = $state({
  prices:{} as Partial<Record<Code, Quote>>, busy:false, message:"",
  lastAttempt:0, pulse:0
});

let current:Promise<void> | null = null;

// 预设按原有方式一起刷新；额外查询只发送规范的证券代码，不含持仓或账本。
async function download(codes:string[]) {
  const symbols = codes.map(marketSymbol);
  if (!symbols.length || symbols.some(t=>!t)) return [];
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),10000);
  try {

    const response = await fetch("https://qt.gtimg.cn/q="+symbols.join(","),{
      credentials:"omit", referrerPolicy:"no-referrer", cache:"no-store",
      signal:controller.signal
    });
    if (!response.ok) throw Error("行情不可用");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 65536) throw Error("行情格式异常");
    return parseQuotes(new TextDecoder("gb18030").decode(bytes)).filter(q=>codes.includes(q.code));
  } finally {clearTimeout(timer)}
}

export async function lookupSecurity(code:string):Promise<Quote | null> {
  if (!marketSymbol(code)) return null;
  const [quote] = await download([code]);
  if (!quote) return null;
  const last = market.prices[code];
  if (last && last.asOf > quote.asOf) return last;
  market.prices[code] = quote;
  return quote;
}

async function downloadPositions(codes:string[]) {
  const quotes:Quote[]=[];
  const requested = [...new Set(codes)];
  for (let i=0;i<requested.length;i+=24) {
    const rows = await download(requested.slice(i,i+24)).catch(()=>[]);
    quotes.push(...rows);
  }
  return quotes;
}

export function refreshMarket(manual=false): Promise<void> {
  refreshPayouts(store.assets.assetItems,manual);
  if (current) return current;
  const holdings = store.assets.assetItems.flatMap(a=>a.holding ? [a.holding] : []);
  if (!manual && (!holdings.length || Date.now()-market.lastAttempt < INTERVAL)) return Promise.resolve();
  market.lastAttempt=Date.now();
  market.busy=true;
  market.message="";
  current=(async()=>{
    const usd = holdings.some(h=>instrument(h.code)?.currency==="USD");
    const codes = holdings.map(h=>h.code);
    if (codes.some(code=>securities.some(s=>s.code===code))) codes.push(...securities.map(s=>s.code));
    const [quotes] = await Promise.all([downloadPositions(codes),usd ? refreshDailyFxRates(manual) : Promise.resolve()]);
    const fresh:Quote[]=[];
    for (const q of quotes) {
      const last = market.prices[q.code];
      if (last && last.asOf > q.asOf) continue;
      if (holdings.some(h=>h.code===q.code && h.asOf>q.asOf)) continue;
      market.prices[q.code]=q;
      fresh.push(q);
    }
    const delta=applyQuotes(fresh,fxState.rates);
    if (delta) market.pulse++;
    if (saveStatus.error) market.message="账本未保存，保留原估值";
    else if (!fresh.length) market.message="行情暂不可用，保留上次估值";
    else if (holdings.some(h=>!fresh.some(q=>q.code===h.code))) market.message="部分持仓未更新，沿用已有报价";
    else if (usd && fxState.status==="error") market.message=fxState.rates ? "沿用上次汇率" : "美元汇率不可用，美股暂未更新";
  })().finally(()=>{market.busy=false; current=null});
  return current;
}
