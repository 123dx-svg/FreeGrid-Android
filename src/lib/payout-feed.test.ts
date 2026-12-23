import { describe,it,expect } from "vitest";
import { fetchPayouts,payoutUrls,readPayouts,type Payout } from "./payout-feed";
import { forecasts } from "./dividends";

describe("分红公告",()=>{
  const [us,nasdaq]=payoutUrls("SGOV","etf");
  const html="<title>SGOV Dividend History</title><table><thead>Cash <span>Amount</span> Pay Date</thead><tbody><tr><td>Dec 18, 2026</td><td>$0.33419</td><td>Dec 18, 2026</td><td>Dec 23, 2026</td></tr></tbody></table>";
  const event:Payout={code:"SGOV",ex:"2026-12-18",pay:"2026-12-23",perShare:.33419,currency:"USD"};
  const h={code:"SGOV",price:100,previous:99,shares:5.125,asOf:"2026-12-23 16:00:00"};
  it("解析表头拆分的每股金额，拒绝串码、错误币种、日期和不安全的代码",()=>{
    expect(readPayouts(html,"SGOV",us)).toEqual([event]);
    expect(readPayouts(html,"SPYM",us)).toEqual([]);
    expect(readPayouts(html.replace("$0.33419","0.33419 CNY"),"SGOV",us)).toEqual([]);
    expect(readPayouts(html.replace("Dec 23","Feb 31"),"SGOV",us)).toEqual([]);
    for(const code of ["../SGOV","SGOV?x","aapl","http://host","600036/"]) expect(payoutUrls(code,"stock")).toEqual([]);
  });
  it("将场内基金每十份分红换算为每份，并取除息日而非登记日",()=>{
    const page="<title>ETF(515180)</title><table><th>分红发放日</th><tr><td>2026年</td><td>2026-10-15</td><td>2026-10-16</td><td>每10份派现金0.6100元</td><td>2026-10-21</td></tr></table>";
    expect(readPayouts(page,"515180",payoutUrls("515180","etf")[0])).toEqual([
      {code:"515180",ex:"2026-10-16",pay:"2026-10-21",perShare:.061,currency:"CNY"}
    ]);
  });
  it("主站异常时尝试备用站，拒绝非现金分配",async()=>{
    const row={type:"Cash",currency:"USD",exOrEffDate:"12/18/2026",paymentDate:"12/23/2026",amount:"$0.33419"};
    expect(await fetchPayouts("SGOV","etf",async url=>{
      if(url!==nasdaq) throw Error();
      return JSON.stringify({data:{dividends:{rows:[row,{...row,type:"Stock",paymentDate:"12/26/2026"}]}}});
    })).toEqual([event]);
    expect(await fetchPayouts("SGOV","etf",async()=>"<html/>")).toEqual([]);
  });
  it("按小数股计息，区分待派与待确认，合并相同公告并限制追溯窗口",()=>{
    const feed={SGOV:[event,event]};
    expect(forecasts([h],feed,[],"2026-12-22")).toMatchObject([{due:false,gross:1.71272375}]);
    expect(forecasts([h],feed,[],"2026-12-23")).toMatchObject([{due:true,gross:1.71272375}]);
    expect(forecasts([h],feed,[],"2027-01-22")).toHaveLength(0);
  });
  it("除息当天或之后的调仓不追溯改变已除息股数",()=>{
    const changed={...h,changes:[{day:"2026-12-18",before:2},{day:"2026-12-21",before:4}]};
    expect(forecasts([changed],{SGOV:[event]},[],"2026-12-23")[0].shares).toBe(2);
    expect(forecasts([changed],{SGOV:[{...event,ex:"2026-12-19"}]},[],"2026-12-23")[0].shares).toBe(4);
  });
});
