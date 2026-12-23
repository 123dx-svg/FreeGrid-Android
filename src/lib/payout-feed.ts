// 公共分红公告。仅解析文本和数值，不把外部页面加载到 WebView。
export type Payout = {code:string; ex:string; pay:string; perShare:number; currency:"CNY"|"USD"};
export type PayoutKind = "stock"|"etf";

export function payoutUrls(code:string, kind:PayoutKind) {
  if (kind!=="stock" && kind!=="etf") return [];
  const market = /^[56]\d{5}$/.test(code) ? "sha" : /^(00|30|15)\d{4}$/.test(code) ? "she" : "";
  if (market) {
    const urls = ["https://stockanalysis.com/quote/"+market+"/"+code+"/dividend/"];
    if (kind==="etf") urls.unshift("https://fundf10.eastmoney.com/fhsp_"+code+".html");
    return urls;
  }
  if (!/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(code)) return [];
  const symbol=code.toLowerCase().replace(".","-");
  return ["https://stockanalysis.com/"+(kind==="stock"?"stocks":"etf")+"/"+symbol+"/dividend/",
    "https://api.nasdaq.com/api/quote/"+code+"/dividends?assetclass="+(kind==="stock"?"stocks":"etf")];
}

const months="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
function asDate(raw:string) {
  const s=raw.trim();
  const en=/^([A-Z][a-z]{2}) (\d{1,2}), (20\d\d)$/.exec(s);
  const us=/^(\d\d)\/(\d\d)\/(20\d\d)$/.exec(s);
  const iso = en ? [en[3],String(months.indexOf(en[1])+1).padStart(2,"0"),en[2].padStart(2,"0")].join("-")
    : us ? [us[3],us[1],us[2]].join("-") : s;
  if (!/^20\d\d-\d\d-\d\d$/.test(iso)) return "";
  const d=new Date(iso+"T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,10)===iso ? iso : "";
}

export function validPayout(p:Payout, code:string) {
  return !!p && p.code===code && p.currency===(/^\d/.test(code)?"CNY":"USD")
    && typeof p.ex==="string" && typeof p.pay==="string" && !!p.ex && !!p.pay
    && asDate(p.ex)===p.ex && asDate(p.pay)===p.pay && p.pay>=p.ex
    && Number.isFinite(p.perShare) && p.perShare>0;
}

export function readPayouts(text:string,code:string,url:string) {
  const result:Payout[]=[];
  function add(ex:string,pay:string,amount:number,currency:Payout["currency"]){
    const p={code,ex:asDate(ex),pay:asDate(pay),perShare:amount,currency};
    if(validPayout(p,code) && !result.some(item=>item.ex===p.ex && item.pay===p.pay)) result.push(p);
  }
  if(url.startsWith("https://api.nasdaq.com/")) {
    const rows=JSON.parse(text)?.data?.dividends?.rows;
    if(!Array.isArray(rows)) return [];
    for(const r of rows) {
      if(r.type==="Cash" && r.currency==="USD" && /^\$[\d.]+$/.test(r.amount))
        add(String(r.exOrEffDate), String(r.paymentDate),Number(r.amount.slice(1)),"USD");
    }
  } else {
    const east=url.startsWith("https://fundf10.eastmoney.com/");
    const title=text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.toUpperCase() ?? "";
    const tokens=title.replace(/-/g,".").split(/[^A-Z0-9.]+/);
    if(!tokens.includes(code)) return [];
    for(const table of text.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
      const content=table[1];
      const header=content.split(/<tbody/i,1)[0].replace(/<[^>]*>|\s/g,"");
      if(east ? !header.includes("分红发放日") : !header.includes("PayDate") || !header.includes("CashAmount")) continue;
      for(const tr of content.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
        const cells=Array.from(tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),m=>m[1].replace(/<[^>]*>|&nbsp;/g,"").trim());
        if(east && cells.length===5) {
          const match=/每([\d.]+)份派现金([\d.]+)元/.exec(cells[3]);
          if(match) add(cells[2],cells[4],Number(match[2])/Number(match[1]),"CNY");
        } else if(!east && cells.length===4) {
          if(/^\$[\d.]+$/.test(cells[1])) add(cells[0],cells[3],Number(cells[1].slice(1)),"USD");
          if(/^[\d.]+\s+CNY$/.test(cells[1])) add(cells[0],cells[3],parseFloat(cells[1]),"CNY");
        }
      }
    }
  }
  return result.sort((a,b)=>b.pay.localeCompare(a.pay)).slice(0,16);
}

export async function fetchPayouts(code:string,kind:PayoutKind,read:(url:string)=>Promise<string>){
  for(const url of payoutUrls(code,kind)){
    try {
      const body=await read(url);
      if(body.length>1_500_000) continue;
      const rows=readPayouts(body,code,url);
      if(rows.length) return rows;
    } catch { /* 单源失败时尝试备用来源。 */ }
  }
  return [];
}
