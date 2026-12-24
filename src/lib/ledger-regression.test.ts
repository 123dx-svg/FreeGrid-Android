import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  setCashBalances, saveHolding, setDividendReminders, applyQuotes, updateAssetItem, revalueForeignAssetItems,
  store, initStore, clearAll, updateBucket, addExpense, addIncome, updateTransaction,
  deleteTransaction, addAssetItem, addLiabilityItem, addPassiveSource, exportJSONStringForYear,
  exportJSONString, importBackup, mergeBackup, previewMerge, replaceTransactions, saveStatus,
} from "./store.svelte";
import { DIVIDEND } from "./models";
import { normalizeCode, marketSymbol, parseQuotes, shareAmount, valuation } from "./holdings";
import { forecasts, dividendEntry, passiveReceipts, sameDividend } from "./dividends";
import { monthlyReview } from "./monthly-review";
import { deriveDashboard } from "./derive";
import { buildAnnualReport } from "./annual";
import { AXES, sampleQuestions, questionAxis, saveFqProgress, loadFqProgress } from "./fq-test";
import { featuredYear, yearReview } from "./year-review";
import { parseImport } from "./import-adapters";
import { buildFullBackup, parseFullBackup, restoreFullBackup } from "./backup-full";
import { localFileOnly, validLedger, canRestoreLedger } from "./ledger-validation";
import { gridState, freedomDaysDisplay } from "./freedom-math";
import { cellCountFor, simOutcome } from "./sim-demo";

const now = new Date(2026, 11, 23, 12);
const past = new Date(2026, 11, 17, 12);
const pay = (amount: number, date = now) => addExpense(amount, "饮食", "", date, date)!;
const dash = () => deriveDashboard(store, now);
const bill = { expenses: [{ amount: 100, category: "饮食", date: "2026-12-17" }], incomes: [] };
const ledgerKey = "freegrid-data-v1";

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => data.delete(key),
  });
  initStore();
  clearAll();
});

describe("财商自测", () => {
  it("新测抽取 20 道不同的问题，四个维度各五题", () => {
    const items = sampleQuestions();
    expect(items).toHaveLength(20);
    expect(new Set(items).size).toBe(20);
    for (const a of AXES) expect(items.filter(q=>questionAxis(q)===a.key)).toHaveLength(5);
  });
  it("旧版 50 题续答保留原题组及超过 20 题的进度", () => {
    const old = {questions:sampleQuestions(50),answers:[...Array(26).fill(1),...Array(24).fill(-1)],current:26,date:now.toISOString()};
    saveFqProgress(old);
    expect(loadFqProgress()).toEqual(old);
  });
});

describe("年度回看", () => {
  it("跨年快捷入口按本地日期切换，并在第一周保留去年", () => {
    expect(featuredYear(new Date(2026,11,30))).toBeNull();
    expect(featuredYear(new Date(2026,11,31))).toBe(2026);
    expect(featuredYear(new Date(2027,0,7))).toBe(2026);
    expect(featuredYear(new Date(2027,0,8))).toBeNull();
  });
  it("只统计当年实际入账数据，默认画面不含金额、来源或备注", () => {
    const reel = (show=false) => yearReview(buildAnnualReport(store,2026),store,true,show);
    expect(reel()).toBeNull();
    pay(25);
    pay(300,new Date(2025,1,1));
    expect(JSON.stringify(reel())).not.toMatch(/Infinity|NaN/);
    addIncome(100,"私人来源",true,"不要展示",now,now);
    expect(reel()?.pages[0].value).toBe("2 笔");
    expect(reel()?.pages.find(p=>p.graphic.kind==="passive")?.value).toBe("100%");
    expect(reel()?.pages.find(p=>p.graphic.kind==="horizon")?.value).toBe("3 个月");
    expect(JSON.stringify(reel())).not.toMatch(/¥|私人来源|不要展示|饮食/);
    expect(JSON.stringify(reel(true))).toContain("¥75");
    expect(JSON.stringify(reel(true))).not.toMatch(/私人来源|不要展示|饮食/);
    expect(yearReview(buildAnnualReport(store,"all"),store)).toBeNull();
    expect(yearReview(buildAnnualReport(store,{y:2026,q:4}),store)).toBeNull();
  });
  it("按天去重，按支出金额降序统计达到一半所需笔数，忽略空白月",()=>{
    pay(20,past); pay(25,past); pay(30,now); pay(25,new Date(2026,11,22));
    const pages=yearReview(buildAnnualReport(store,2026),store)!.pages;
    expect(pages[0].subtitle).toBe("3 天有记录，最长连续 2 天");
    expect(pages.map(p=>p.graphic.kind)).toEqual(["planet","categories","frequent","dots","letter"]);
    expect(pages[3].value).toBe("2 笔");
    expect(pages[3].subtitle).toContain("55%");
  });
  it("同比只比较两年有支出记录且已经结束的月份",()=>{
    for(const y of [2025,2026]) {
      for(const m of [0,3,11]) pay(y===2025?100:50,new Date(y,m,5));
    }
    pay(300,new Date(2026,4,5));
    const pages=yearReview(buildAnnualReport(store,2026),store,false,false,now)!.pages;
    const compare=pages.find(p=>p.graphic.kind==="comparison");
    expect(compare?.value).toBe("少了 50%");
    expect(compare?.graphic).toMatchObject({bars:[[1,1,.5],[4,1,.5]]});
  });
  it("不把自定义分类名或备注带入画面，金额只能从分享选项开启",()=>{
    addExpense(888,"私人分类","私人备注",now,now);
    addIncome(99,"工资",false,"",now,now);
    const pages=yearReview(buildAnnualReport(store,2026),store,false,true)!.pages;
    expect(JSON.stringify(pages)).not.toMatch(/¥|私人|Infinity|NaN/);
    expect(pages.find(p=>p.graphic.kind==="horizon")?.title).toBe("支出超过收入");
  });
});

describe("年度回看的生活细节",()=>{
  const recap=(share=false)=>yearReview(buildAnnualReport(store,2026),store,share,false,now)!;
  it("不把不同归档日、导入占位或分红当成夜间流水",()=>{
    addExpense(11,"饮食","",past,new Date(2026,11,16,23,59));
    addExpense(12,"日用","",past,new Date("2026-12-17T12:00:00Z"));
    addIncome(10,DIVIDEND,true,"",past,new Date(2026,11,17,23,56));
    expect(recap().pages.some(p=>p.graphic.kind==="clock")).toBe(false);
    addExpense(15,"交通","",past,new Date(2026,11,17,23,47));
    const clock=recap().pages.find(p=>p.graphic.kind==="clock");
    expect(clock?.value).toBe("23:47");
    expect(clock?.subtitle).toContain("12 月 17 日");
    expect(recap(true).pages.find(p=>p.graphic.kind==="clock")?.subtitle).not.toContain("17 日");
  });
  it("旧渠道不计新增，同一渠道按自然月去重，模型概括和分享不含原文",()=>{
    addIncome(500,"工资",false,"",past,past);
    expect(recap().pages.some(p=>p.label==="新收入渠道")).toBe(false);
    const old=new Date(2024,5,7);
    addIncome(800,"工资",false,"",old,old);
    for(const d of [now,past,new Date(2026,3,1)]) addIncome(40,"私人来源",false,"私人备注",d,d);
    const fresh=recap().pages.find(p=>p.label==="新收入渠道");
    expect(fresh?.value).toBe("1 个");
    expect(fresh?.subtitle).toContain("2 个月");
    expect(JSON.stringify(recap(true))).not.toMatch(/私人|工资/);
    expect(recap().facts.join()).not.toMatch(/私人|工资|[0-9]/);
  });
  it("按同一持仓的净增股数识别连续月，明确标记后才算定投，跨年、减持和空月中断",()=>{
    vi.useFakeTimers();
    try {
      pay(10);
      const stock={code:"515180",price:2,previous:2,cost:1.6,asOf:"2026-12-18 15:00:00"};
      const edit=(month:number,shares:number,recurring?:boolean)=>{
        vi.setSystemTime(new Date(2026,month-1,10,12));
        expect(saveHolding(store.assets.assetItems[0]?.id??null,{...stock,shares},null,"私人持仓",recurring)).toBe(true);
      };
      edit(1,10);edit(2,12);edit(3,14);edit(3,15);
      const plan=()=>recap().pages.find(p=>p.label==="坚持的力量");
      expect(plan()?.value).toBe("2 个月");
      expect(plan()?.title).toContain("增持");
      edit(4,13);edit(6,15,true);edit(7,16,true);edit(8,17,true);
      edit(8,18,undefined);
      const backup=JSON.parse(exportJSONString());
      clearAll();
      expect(importBackup(backup)).toBe(true);
      initStore();
      expect(plan()?.title).toContain("定投");
      expect(plan()?.value).toBe("3 个月");
      expect(recap().pages.find(p=>p.label==="持仓快照")?.value).toBe("+25%");
      expect(JSON.stringify(recap(true))).not.toMatch(/私人持仓|515180/);
      edit(8,18,false);
      expect(plan()?.value).toBe("2 个月");
      edit(8,18,true);
      expect(plan()?.value).toBe("3 个月");
      edit(8,15);
      expect(plan()?.value).toBe("2 个月");
      store.assets.assetItems[0].holding!.asOf="2027-01-03 13:00:00";
      expect(recap().pages.some(p=>p.label==="持仓快照")).toBe(false);
    } finally {vi.useRealTimers();}
  });
});

describe("自选持仓和分红",()=>{
  const rates={USD:7,HKD:.9};
  const stock = {code:"SGOV",shares:5,price:100,previous:100,asOf:"2026-12-23 16:00:00"};
  const payouts = {SGOV:["05","16","23","27"].map(day => ({
    code:"SGOV", currency:"USD" as const, ex:"2026-12-"+day, pay:"2026-12-"+day, perShare:.3
  }))};
  const visible = () => forecasts([store.assets.assetItems[0].holding!], payouts, store.incomes, "2026-12-23");
  it("新持仓从录入次日提醒，手动恢复后调仓、重启和导入仍有效", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(now);
      saveHolding(null, stock, rates, "SGOV");
      expect(visible().map(x=>x.ex)).toEqual(["2026-12-27"]);
      expect(setDividendReminders([payouts.SGOV[1]], true)).toBe(true);
      saveHolding(store.assets.assetItems[0].id, {...stock,shares:8}, rates, "SGOV");
      initStore();
      const backup = JSON.parse(exportJSONString());
      clearAll();
      expect(importBackup(backup)).toBe(true);
      expect(visible().map(x=>x.ex)).toEqual(["2026-12-16","2026-12-27"]);
      expect(visible()[0].shares).toBe(5);
      setDividendReminders([payouts.SGOV[1]],false);
      expect(visible()).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it("旧版持仓忽略三笔已到期，不影响下一笔、现金和被动收入", () => {
    updateBucket("cash", 500);
    saveHolding(null, stock, rates, "SGOV");
    delete store.assets.assetItems[0].holding!.trackedSince;
    const due = visible().filter(x=>x.due);
    expect(due).toHaveLength(3);
    expect(setDividendReminders(due,false)).toBe(true);
    initStore();
    expect(visible().map(x=>x.ex)).toEqual(["2026-12-27"]);
    setDividendReminders([due[0]],true);
    expect(visible()).toHaveLength(2);
    expect(store.assets.cash).toBe(500);
    expect(store.incomes).toHaveLength(0);
  });
  it("分红确认只增加一次现金，改备注、重启、导入、再合并后仍识别同一派息",()=>{
    updateBucket("cash",500);
    const h={code:"SGOV",shares:5,price:100,previous:100,asOf:"2026-12-23 16:00:00"};
    const feed={SGOV:[{code:"SGOV",currency:"USD" as const,ex:"2026-12-18",pay:"2026-12-23",perShare:.33419}]};
    const pending=()=>forecasts([h],feed,store.incomes,"2026-12-23");
    const event=pending()[0];
    expect(store.assets.cash).toBe(500);
    const add=()=>addIncome(12,DIVIDEND,true,"到账",now,now,event.id);
    const id=add()!;
    expect(add()).toBeNull();
    expect(store.assets.cash).toBe(512);
    const original=JSON.parse(exportJSONString());
    updateTransaction(id,"income",{amount:10,name:DIVIDEND,note:"扣税后",dateTime:now});
    const backup=JSON.parse(exportJSONString());
    clearAll();
    expect(importBackup(backup)).toBe(true);
    initStore();
    expect(mergeBackup(original,true).added).toBe(0);
    expect(pending()).toHaveLength(0);
    expect(passiveReceipts(store.incomes,now).dividends).toBe(10);
    expect(store.assets.cash).toBe(510);
    deleteTransaction(store.incomes[0].id,"income");
    expect(pending()).toHaveLength(1);
    expect(store.assets.cash).toBe(500);
  });
  it("调仓记录在当日多次修改和备份还原后保留首次变更前的股数",()=>{
    const h={code:"SGOV",shares:5,price:100,previous:100,asOf:"2026-12-23 16:00:00"};
    saveHolding(null,h,rates,"SGOV");
    const id=store.assets.assetItems[0].id;
    saveHolding(id,{...h,shares:6},rates,"SGOV");
    saveHolding(id,{...h,shares:7.5},rates,"SGOV");
    const backup=JSON.parse(exportJSONString());
    clearAll();
    expect(importBackup(backup)).toBe(true);
    expect(store.assets.assetItems[0].holding).toMatchObject({shares:7.5,changes:[{before:5}]});
  });
  it("代码仅支持规范的沪深和美股查询，拒绝伪造前缀与额外参数",()=>{
    for(const [input,ticker] of [["AAPL","usAAPL"],[" brk-b ","usBRK.B"],["VOO.US","usVOO"],
      ["SH.510300","sh510300"],["159915.SZ","sz159915"],["000001","sz000001"]]) {
      expect(marketSymbol(normalizeCode(input))).toBe(ticker);
    }
    for (const bad of ["","SH000001","SZ510300","usXYZ,usABC","AAPL?x=1","https://x","00001","../abc"])
      expect(normalizeCode(bad)).toBe("");
  });
  it("动态解析股票和 ETF 的名称、品种与市场，忽略非目标品种",()=>{
    const row=(ticker:string,code:string,category:string,us:boolean)=>{
      const f=Array(85).fill("");
      f[1]="测试"; f[2]=code; f[3]="20"; f[4]="21";
      f[30]=us?"2026-12-23 16:00:00":"20261223160000";
      f[us?35:82]=us?"USD":"CNY"; f[us?56:61]=category;
      return 'v_'+ticker+'="'+f.join("~")+'";';
    };
    const data=[row("usBRK.B","BRK.B.N","GP",true),row("usVOO","VOO.AM","GP-ETF",true),
      row("sz159915","159915","ETF",false),row("sz000001","000001","GP-A",false),
      row("sh000001","000001","ZS",false),row("usAAPL","MSFT.OQ","GP",true)];
    expect(parseQuotes(data.join("\n")).map(q=>[q.code,q.kind,q.label])).toEqual([
      ["BRK.B","股票","测试"],["VOO","ETF","测试"],["159915","ETF","测试"],["000001","股票","测试"]
    ]);
  });
  it("碎股份额在备份、重启和重新估值后保持精度",()=>{
    const h={code:"VOO",kind:"ETF" as const,shares:.125,cost:480,price:500,previous:499,asOf:"2026-12-23 16:00:00"};
    expect(shareAmount(".125")).toBe(.125);
    expect(shareAmount("0.00000001")).toBe(1e-8);
    for (const input of ["0","-1","0.000000001","2e5","1,2",""]) expect(shareAmount(input)).toBeNull();
    expect(valuation({...h,shares:1e-8},rates)?.holding.shares).toBe(1e-8);
    expect(saveHolding(null,h,rates,"VOO")).toBe(true);
    const file = JSON.parse(exportJSONString());
    clearAll();
    expect(importBackup(file)).toBe(true);
    initStore();
    expect(store.assets.assetItems[0]).toMatchObject({holding:h,type:"ETF",currency:"USD",amount:437.5});
    expect(applyQuotes([{...h,price:501}],rates)).toBe(.88);
    expect(store.assets.assetItems[0].holding?.shares).toBe(.125);
  });
  it("按税后实收计入现金和年度被动收入，重启后可识别重复，固定月收入不变",()=>{
    updateBucket("cash",1000);
    const d=dividendEntry("VOO","2.45","USD","2026-12-17",rates,now)!;
    expect(d.amount).toBe(17.15);
    expect(sameDividend(store.incomes,d)).toBe(false);
    addIncome(d.amount,DIVIDEND,false,d.note,d.date,d.date);
    initStore();
    expect(sameDividend(store.incomes,d)).toBe(true);
    expect(dash().cash).toBeCloseTo(1017.15);
    expect(dash().dailyPassive).toBe(0);
    expect(passiveReceipts(store.incomes,now)).toEqual({actual:17.15,dividends:17.15,yearDividends:17.15});
    expect(buildAnnualReport(store,2026,now).passiveIncomeTotal).toBe(17.15);
    const id=store.incomes[0].id;
    updateTransaction(id,"income",{amount:10,name:"工资",note:"",dateTime:past});
    expect(store.incomes[0].isPassive).toBe(false);
    expect(dash().cash).toBe(1010);
    updateTransaction(id,"income",{amount:12,name:DIVIDEND,note:"",dateTime:past});
    expect(store.incomes[0].isPassive).toBe(true);
    deleteTransaction(id,"income");
    expect(dash().cash).toBe(1000);
    expect(passiveReceipts(store.incomes,now).yearDividends).toBe(0);
  });
  it("不记未来分红，无汇率时仍允许按人民币实收记账",()=>{
    expect(dividendEntry("AAPL","1","USD","2026-12-23",null,now)).toBeNull();
    expect(dividendEntry("AAPL","7.5","CNY","2026-12-23",null,now)?.amount).toBe(7.5);
    expect(dividendEntry("600036","1","USD","2026-12-23",rates,now)).toBeNull();
    for(const d of ["2026-12-24","2026-02-31",""])
      expect(dividendEntry("600036","1","CNY",d,rates,now)).toBeNull();
  });
});

describe("持仓估值持久化", () => {
  const position={code:"QQQM" as const, shares:5, cost:99, price:100, previous:98,asOf:"2026-12-22 16:00:00"};
  const rates={USD:7,HKD:0.9};
  it("关联手动持仓、刷新、重复刷新、汇率变化和跨端备份均不重复计入",()=>{
    updateBucket("cash",1000);
    pay(20);
    addAssetItem("ETF",3100,"历史持仓");
    const id=store.assets.assetItems[0].id;
    expect(saveHolding(id,position,rates,"已有资产")).toBe(true);
    expect(store.assets.assetItems).toHaveLength(1);
    expect(dash().netWorth).toBe(4480);
    const next={code:position.code,price:102,previous:100,asOf:"2026-12-23 16:00:00"};
    expect(applyQuotes([next],rates)).toBe(70);
    expect(applyQuotes([next],rates)).toBe(0);
    expect(applyQuotes([position],rates)).toBe(0);
    expect(dash().netWorth).toBe(4550);
    expect(revalueForeignAssetItems({...rates,USD:7.1})).toBe(51);
    const backup=JSON.parse(exportJSONString());
    clearAll();
    expect(importBackup(backup)).toBe(true);
    initStore();
    expect(dash()).toMatchObject({cash:980,lockedAssets:3621,netWorth:4601});
    expect(store.incomes).toHaveLength(0);
    expect(store.expenses).toHaveLength(1);
    expect(store.assets.assetItems[0].holding).toMatchObject({...position,...next});
    updateAssetItem(store.assets.assetItems[0].id,{amount:3621});
    expect(store.assets.assetItems[0].holding).toBeUndefined();
    expect(applyQuotes([next],rates)).toBe(0);
  });
  it("行情写入失败时，份额、价格及资产同时回滚",()=>{
    expect(saveHolding(null,position,rates,"纳斯达克")).toBe(true);
    vi.spyOn(localStorage,"setItem").mockImplementationOnce(()=>{throw Error("quota")});
    expect(applyQuotes([{...position,price:99}],rates)).toBe(0);
    expect(store.assets.assetItems[0].holding?.price).toBe(100);
    expect(store.assets.lockedAssets).toBe(3500);
  });
});

describe("旧版原地升级与完整备份恢复", () => {
  // v2.77 的 localStorage 格式，无 app_meta。总额包含负现金，流水已计入原余额。
  const stamp = past.toISOString();
  const legacy = JSON.stringify({
    seeded: false, buckets: {lockedAssets:7950, cash:-50.25},
    data: {
      assets: {
        total:7899.75, liabilities:120.5, updated_at:stamp,
        asset_items:[
          {type:"股票",name:"港股",amount:900,currency:"HKD",currency_amount:1000},
          {type:"基金",name:"美元基金",amount:7050,currency:"USD",currency_amount:1000}
        ],
        liability_items:[{type:"信用卡",amount:120.5,rate:12.5}]
      },
      first_record_date:"2026-12-17",
      expenses:[{amount:150.25,category:"饮食",date:"2026-12-17",note:"旧版备注",created_at:stamp}],
      incomes:[{amount:100,source:"工资",date:"2026-12-17",is_passive:false,created_at:stamp}],
      passive_sources:[{name:"利息",monthly_amount:12.5}]
    }
  });
  function verifyOriginal() {
    expect(saveStatus.error).toBeFalsy();
    expect(dash()).toMatchObject({netWorth:7779.25, cash:-50.25, liabilities:120.5, needsBalance:false});
    expect(store.assets.assetItems.map(i=>[i.type,i.currency,i.currencyAmount])).toEqual([["股票","HKD",1000],["基金","USD",1000]]);
    expect(store.assets.liabilityItems[0].rate).toBe(12.5);
    expect(store.expenses).toHaveLength(1);
    expect(store.expenses[0].note).toBe("旧版备注");
    expect(store.incomes).toHaveLength(1);
    expect(store.passiveSources[0].monthlyAmount).toBe(12.5);
  }
  it("v2.77 账本追加后重启不重复记账，ETF 只计资产", () => {
    localStorage.setItem(ledgerKey,legacy);
    initStore();
    verifyOriginal();
    expect(pay(1.75)).toBeTruthy();
    addAssetItem("ETF",1000,"存量持仓");
    initStore();
    expect(dash()).toMatchObject({netWorth:8777.5,cash:-52,lockedAssets:8950,liabilities:120.5});
    expect(store.expenses).toHaveLength(2);
    expect(store.incomes).toHaveLength(1);
    expect(store.assets.assetItems[2]).toMatchObject({type:"ETF",amount:1000});
  });
  it("v2.77 完整备份按原格式恢复，保留收支、设置、徽章及本机 AI 配置", () => {
    const keys = { [ledgerKey]:legacy, "freegrid-settings-v1":'{"theme":"light"}', "freegrid-badges-v1":'{"test":"2026-12-17"}' };
    const file = parseFullBackup(JSON.stringify({app:"freegrid",kind:"freegrid-full",version:1,exportedAt:stamp,keys}));
    localStorage.setItem("freegrid-ai-v1","{}");
    restoreFullBackup(file!);
    initStore();
    verifyOriginal();
    expect(localStorage.getItem("freegrid-ai-v1")).toBe("{}");
    for (const key of ["freegrid-settings-v1","freegrid-badges-v1"] as const) expect(localStorage.getItem(key)).toBe(keys[key]);
  });
  it("早期无明细分桶迁移后再启动，原资产和负债只生成一次", () => {
    localStorage.setItem(ledgerKey,JSON.stringify({seeded:false,buckets:{lockedAssets:800,cash:200},
      data:{assets:{total:1000,liabilities:100},expenses:[],incomes:[],passive_sources:[]}}));
    initStore();
    expect(dash()).toMatchObject({netWorth:900,cash:200,lockedAssets:800});
    expect(pay(10)).toBeTruthy();
    initStore();
    expect(dash()).toMatchObject({netWorth:890,cash:190,lockedAssets:800,liabilities:100});
    expect(store.assets.assetItems).toHaveLength(1);
    expect(store.assets.liabilityItems).toHaveLength(1);
  });
});

describe("记账与自由天数", () => {
  it("只有收入、未确认余额均不下结论，明确余额后不重复扣款", () => {
    addIncome(1, "工资", false, "", now);
    expect(dash()).toMatchObject({ ready: false, state: "normal", needsExpense: true, freedomDaysDisplay: "—" });
    clearAll();
    pay(20);
    initStore();
    expect(dash()).toMatchObject({ ready: false, state: "normal", needsBalance: true });
    updateBucket("cash", 980);
    expect(dash()).toMatchObject({ ready: true, cash: 980, freedomDays: 49, grid: {count: 49} });
    updateBucket("cash", 0);
    expect(dash().state).toBe("survival");
  });
  it("补记日期、仅改备注、删除、撤销和重启使用同一起点", () => {
    updateBucket("cash", 1540);
    const first = pay(60);
    const earlier = pay(80,past);
    expect(dash()).toMatchObject({ trackDays: 7, dailyBurn: 20, freedomDays: 70 });
    updateTransaction(first, "expense", { amount: 60, name: "饮食", note: "早餐", dateTime: now });
    expect(dash().freedomDays).toBe(70);
    const undo = deleteTransaction(earlier,"expense");
    expect(dash().trackDays).toBe(1);
    expect(undo?.()).toBe(true);
    initStore();
    expect(dash().freedomDays).toBe(70);
  });
  it("负现金不被网格与通用备份截掉", () => {
    updateBucket("cash",0);
    pay(20);
    addAssetItem("定期",1000);
    expect(dash()).toMatchObject({ netWorth:980, freedomDays:49, grid:{ count:49 } });
    const file = JSON.parse(exportJSONString());
    clearAll();
    expect(importBackup(file)).toBe(true);
    expect(dash()).toMatchObject({ cash:-20, netWorth:980, grid:{ count:49 } });
  });
  it.each([364,365,3649,3650,3653,3999,40000])("天数 %i 跨单位时以显示值的整格为准", days => {
    const grid = gridState(days+100,-40,1,0,60);
    expect(grid.count).toBe(Math.min(Math.floor(Number(freedomDaysDisplay(days))),grid.unit === "year" ? 99 : 365));
    expect(grid.count).toBe(cellCountFor(days,grid.unit));
    expect(grid.blueDays+grid.yellowDays).toBe(grid.count);
  });
  it("预算只扣本月对应分类，撤销恢复，月初重置", () => {
    const goal = {category:"饮食",limit:300};
    const review = () => monthlyReview(store.expenses,goal,now);
    pay(50, new Date(2026,10,12));
    const id = pay(80);
    expect(review()).toMatchObject({remaining:220,change:30,category:{name:"饮食",change:30}});
    expect(monthlyReview(store.expenses,goal,new Date(2027,0,1)).remaining).toBe(300);
    deleteTransaction(id,"expense");
    expect(review().remaining).toBe(300);
  });
  it("模拟与账本均扣除负债", () => {
    expect(simOutcome({lockedAssets:1000,cash:-20,liabilities:100,totalExpenses:20,trackDays:1,
      dailyPassive:0,amount:20,mode:"income"})).toMatchObject({currentFreedom:44,newFreedom:45});
  });
  it("配置被动源不改已结算营收和月度合计", () => {
    addIncome(100,"利息",true,"",new Date(2025,3,6));
    addPassiveSource("利息",100);
    const report = buildAnnualReport(store,2025);
    expect(report.revenue).toBe(100);
    expect(report.passiveIncomeTotal).toBe(100);
    expect(report.monthly.reduce((s,m) => s+m.income,0)).toBe(report.revenue);
    expect(report.incomeSlices.reduce((s,m) => s+m.value,0)).toBe(report.revenue);
  });
});

describe("导入范围与保存失败", () => {
  it.each([false,true])("合并是否影响现金 %s，重载后修改和删除沿用选择", affect => {
    updateBucket("cash",1000);
    expect(previewMerge(bill)).toMatchObject({ added:1, cashDelta:-100 });
    expect(store.expenses).toHaveLength(0);
    mergeBackup(bill,affect);
    expect(previewMerge(bill).skipped).toBe(1);
    initStore();
    const id = store.expenses[0].id;
    updateTransaction(id,"expense",{amount:150,name:"饮食",note:"",dateTime:past});
    expect(store.assets.cash).toBe(affect ? 850 : 1000);
    deleteTransaction(id,"expense");
    expect(store.assets.cash).toBe(1000);
    expect(store.assets.firstRecordDate).toBeNull();
  });
  it("新旧年度文件均无法替换整个账本", () => {
    updateBucket("cash",2000);
    addAssetItem("定期",5000);
    addLiabilityItem("房贷",200);
    pay(100,new Date(2025,5,12)); pay(50);
    const file = JSON.parse(exportJSONStringForYear(2026));
    expect(importBackup(file)).toBe(false);
    delete file.app_meta;
    expect(canRestoreLedger(file)).toBe(false);
    expect(dash().netWorth).toBe(6650);
    expect(store.expenses).toHaveLength(2);
  });
  it("替换流水保留外币明细、负债、现金与被动收入源", () => {
    updateBucket("cash",1000);
    addAssetItem("定期",3500,"美元",2,"USD",500);
    addLiabilityItem("房贷",500);
    addPassiveSource("租金",300);
    const file = parseImport(JSON.stringify({transactions:[{type:"支出",amount:10,date:"2026-12-17"}]}),4500);
    replaceTransactions(file.backup!);
    initStore();
    expect(store.assets.assetItems[0]).toMatchObject({currency:"USD",currencyAmount:500});
    expect(dash()).toMatchObject({netWorth:4000, cash:1000, dailyPassive:10});
  });
  it("保存失败恢复旧状态，可重试且只新增一次", () => {
    updateBucket("cash",1000);
    vi.spyOn(localStorage,"setItem").mockImplementationOnce(() => { throw Error("quota"); });
    expect(pay(20)).toBeNull();
    expect(saveStatus.error).toBeTruthy();
    expect(dash()).toMatchObject({cash:1000,expenseCount:0});
    pay(20);
    initStore();
    expect(dash()).toMatchObject({cash:980,expenseCount:1});
  });
  it("损坏、未知版本、异常日期、越界键均被拦截", () => {
    const b = buildFullBackup();
    expect(localFileOnly("file.txt",JSON.stringify(b))).toBe(true);
    expect(localFileOnly("backup.json","broken")).toBe(true);
    expect(localFileOnly("test.csv","日期,支出")).toBe(false);
    expect(parseFullBackup(JSON.stringify({...b,version:99}))).toBeNull();
    expect(parseFullBackup(JSON.stringify({...b,keys:{...b.keys,"freegrid-ai-v1":"{}"}}))).toBeNull();
    expect(parseFullBackup(JSON.stringify({...b,keys:{[ledgerKey]:"broken"}}))).toBeNull();
    expect(validLedger({expenses:[{...bill.expenses[0],date:"2026-02-30"}]})).toBe(false);
  });
  it("整机恢复中途失败回滚，保留原设置及 AI 配置", () => {
    updateBucket("cash",999);
    const target = buildFullBackup();
    clearAll();
    localStorage.setItem("freegrid-settings-v1",'{"theme":"dark"}');
    localStorage.setItem("freegrid-ai-v1","private");
    const old = localStorage.getItem(ledgerKey);
    vi.spyOn(localStorage,"setItem").mockImplementationOnce(() => { throw Error("quota"); });
    expect(() => restoreFullBackup(target)).toThrow();
    expect(localStorage.getItem(ledgerKey)).toBe(old);
    expect(localStorage.getItem("freegrid-settings-v1")).toBe('{"theme":"dark"}');
    restoreFullBackup(target);
    expect(localStorage.getItem("freegrid-ai-v1")).toBe("private");
    initStore();
    expect(dash().cash).toBe(999);
  });
});

describe("多币种现金", () => {
  const rates = { USD: 7, HKD: 0.9 };
  it("外币计入现金一次，人民币记账、汇率重估与备份往返互不干扰", () => {
    expect(setCashBalances(500, { USD: 10.5, HKD: 100 }, rates)).toBe(true);
    expect(store.assets.cash).toBe(663.5);
    pay(40);
    expect(store.assets.cash).toBe(623.5);
    expect(revalueForeignAssetItems({USD:8,HKD:0.95})).toBe(15.5);
    expect(revalueForeignAssetItems({USD:8,HKD:0.95})).toBe(0);
    expect(store.assets.cash).toBe(639);
    expect(store.assets.lockedAssets).toBe(0);
    expect(store.incomes).toHaveLength(0);
    addAssetItem("基金", 200);
    const backup = JSON.parse(exportJSONString());
    expect(backup.assets.total).toBe(839);
    clearAll();
    expect(importBackup(backup)).toBe(true);
    initStore();
    expect(store.assets.cash).toBe(639);
    expect(store.assets.foreignCash).toEqual([{currency:"USD",balance:10.5,cny:84},{currency:"HKD",balance:100,cny:95}]);
    expect(dash().netWorth).toBe(839);
  });
  it("离线仍可改人民币或移除外币，新外币金额需有汇率", () => {
    expect(setCashBalances(10, {USD:50}, null)).toBe(false);
    expect(setCashBalances(10, {USD:50}, rates)).toBe(true);
    expect(setCashBalances(-20, {USD:50}, null)).toBe(true);
    expect(setCashBalances(50, {USD:51}, null)).toBe(false);
    expect(store.assets.cash).toBe(330);
    expect(setCashBalances(100, {}, null)).toBe(true);
    expect(store.assets.cash).toBe(100);
    expect(JSON.parse(exportJSONString()).assets.foreign_cash).toBeUndefined();
  });
  it("拒绝异常或重复币种，保存失败时回滚估值", () => {
    setCashBalances(0, {USD:10}, rates);
    const file = JSON.parse(exportJSONString());
    const rows = file.assets.foreign_cash;
    rows.push(rows[0]);
    expect(validLedger(file)).toBe(false);
    rows.pop();
    rows[0].currency="CNY";
    expect(importBackup(file)).toBe(false);
    vi.spyOn(localStorage,"setItem").mockImplementationOnce(()=>{ throw Error("full") });
    revalueForeignAssetItems({USD:8,HKD:1});
    expect(store.assets.cash).toBe(70);
    expect(store.assets.foreignCash?.[0].cny).toBe(70);
  });
});
