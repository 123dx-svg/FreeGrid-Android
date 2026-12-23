import {describe,it,expect} from "vitest";
import {securities, parseQuotes, dayImpact, impactText, portfolio, valuation, pnl, type Holding} from "./holdings";
import {validLedger} from "./ledger-validation";

const rates={USD:7,HKD:.9};
const us:Holding={code:"QQQM",shares:2.5,cost:70,previous:75,price:80,asOf:"2026-12-22 16:00:01"};
const item = {...valuation(us,rates)!,id:"1",rate:0,name:"持仓"};
describe("证券行情和估值",()=>{
  it("解析沪市和美股两套格式，排除异常日期、币种、证券和价格",()=>{
    const rows=securities.map(s=>{
      const fields=Array(36).fill("");
      fields[2]=s.code+(s.currency==="USD"?".OQ":"");
      fields[3]="1.389"; fields[4]="1.382";
      fields[30]=s.currency==="USD"?us.asOf:"20261223161451";
      fields[35]=s.currency;
      return 'v_'+s.ticker+'="'+fields.join("~")+'";';
    });
    const qs=parseQuotes(rows.join("\n"));
    expect(qs.map(q=>q.code)).toEqual(securities.map(s=>s.code));
    expect(qs[0]).toMatchObject({price:1.389,previous:1.382,asOf:"2026-12-23 16:14:51"});
    expect(qs[2].asOf).toBe(us.asOf);
    for (const bad of ["0","-1","NaN","Infinity"]) expect(parseQuotes(rows[0].replace("1.389",bad))).toEqual([]);
    for (const bad of ["20260230130000","20260228138000"]) expect(parseQuotes(rows[0].replace("20261223161451",bad))).toEqual([]);
    expect(parseQuotes(rows[0].replace("CNY","USD"))).toEqual([]);
    expect(parseQuotes(rows[0].replace("sh515180","sh600036"))).toEqual([]);
  });
  it("按份额与同一汇率折算成本和昨收；缺汇率不覆盖",()=>{
    expect(item).toMatchObject({amount:1400,currencyAmount:200,currency:"USD"});
    expect(pnl(item,"previous")).toBe(87.5);
    expect(pnl(item,"cost")).toBe(175);
    expect(valuation(us,null)).toBeNull();
    expect(valuation({...us,shares:0},rates)).toBeNull();
    expect(valuation({...us,code:"515180",shares:1000,price:1.389},null)?.amount).toBe(1389);
  });
  it("缺成本不假定为零成本，手动资产不重复计入",()=>{
    const manual = {...item,holding:undefined};
    const book=portfolio([manual,item,{...item,holding:{...us,cost:undefined}}]);
    expect(book).toMatchObject({profit:null,total:2800,change:175});
  });
  it("校验导入持仓，拒绝无品种信息的未知代码、无效份额或币种混淆",()=>{
    const valid=(h:Holding,currency:"USD"|"CNY"="USD")=>validLedger({expenses:[],assets:{total:1400,asset_items:[{
      type:"ETF",amount:1400,holding:h,currency,currency_amount:200
    }]}});
    expect(valid(us)).toBe(true);
    expect(valid({...us,code:"BAD" as Holding["code"]})).toBe(false);
    expect(valid({...us,shares:-1})).toBe(false);
    expect(valid(us,"CNY")).toBe(false);
  });
  it("在净值跨零时截断自由时间，支出已覆盖时不做无穷减法",()=>{
    const vm={ready:true,netWorth:400,dailyBurn:110,dailyPassive:10};
    expect(dayImpact(vm,150)).toBe(1.5);
    expect(impactText(dayImpact(vm,-25))).toBe("−6 小时");
    expect(dayImpact(vm,600)).toBe(4);
    expect(dayImpact({...vm,netWorth:-50},-100)).toBe(-.5);
    expect(dayImpact({...vm,dailyPassive:110},-200)).toBeNull();
    expect(dayImpact({...vm,ready:false},15)).toBeNull();
  });
});
