import { yearMoments, type ReviewData } from "./year-moments";
import type { AnnualReport } from "./annual";
import { EXPENSE_CATEGORIES } from "./models";

export function featuredYear(today: Date) {
  if (today.getMonth() === 11 && today.getDate() === 31) return today.getFullYear();
  if (today.getMonth() === 0 && today.getDate() <= 7) return today.getFullYear()-1;
  return null;
}

type Graphic =
  | { kind:"clock"; minute:number }
  | { kind:"frequent"; rows:{name:string;count:number}[] }
  | { kind:"calendar"; months:boolean[]; caption:string; trail?:boolean }
  | { kind:"positions"; up:number; flat:number; total:number }
  | { kind:"letter"; lines:string[] }
  | { kind:"planet" }
  | { kind:"months"; pairs:number[][]; best:number }
  | { kind:"categories"; parts:{label:string; share:number}[] }
  | { kind:"dots"; fraction:number; spent:number }
  | { kind:"passive"; ratio:number; months:number[] }
  | { kind:"comparison"; years:number[]; bars:number[][] }
  | { kind:"horizon" };

export interface Chapter {
  label:string;
  title:string;
  value:string;
  subtitle:string;
  detail:string;
  graphic:Graphic;
}
export type Review = {year:number; pages:Chapter[]; facts:string[]};
export const percent = (n:number) => n>0 && n<.001 ? "<0.1%" : (n*100).toFixed(1).replace(/\.0$/, "")+"%";
const yuan = (v:number) => "¥"+v.toLocaleString("zh-CN",{maximumFractionDigits:2});
const cents = (v:number) => Math.round(v*100);
const number = (v:number) => v.toLocaleString("zh-CN",{maximumFractionDigits:1});

// 只把画面需要的文字、比例传给绘制层。分享时连预设分类也用排名代替。
export function yearReview(report:AnnualReport, data:ReviewData,
  sharing=false, showAmounts=false, now=new Date()):Review | null {
  const {scope:year, revenue, cost, monthly, incomeCount, expenseCount, passiveIncomeTotal} = report;
  if (typeof year!=="number" || !(expenseCount+incomeCount)) return null;
  const amounts=sharing && showAmounts;
  const pages:Chapter[]=[];
  const active=monthly.filter(m=>m.expense || m.income);
  const spending=active.filter(m=>m.expense>0);
  const days=new Set<number>();
  const expenses:number[]=[];
  const passiveByMonth=Array<number>(12).fill(0);
  // 用本地自然日生成连续日序号，跨夏令时也相差一天。
  function day(d:Date) {
    days.add(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
  }
  for (const e of data.expenses) {
    if (e.date.getFullYear()!==year) continue;
    expenses.push(cents(e.amount));
    day(e.date);
  }
  for (const i of data.incomes) {
    if (i.date.getFullYear()!==year) continue;
    if (i.isPassive) passiveByMonth[i.date.getMonth()]+=cents(i.amount);
    day(i.date);
  }
  let streak=0;
  for (const d of days) {
    if (days.has(d-1)) continue;
    let run=1;
    while (days.has(d+run)) run++;
    streak=Math.max(streak,run);
  }
  pages.push({
    label:"账本足迹", title:"这一年，记下了", value:number(expenseCount+incomeCount)+" 笔",
    subtitle:days.size+" 天有记录，最长连续 "+streak+" 天",
    detail:amounts ? "收入 "+yuan(revenue)+"    支出 "+yuan(cost) : incomeCount+" 笔收入   /   "+expenseCount+" 笔支出",
    graphic:{kind:"planet"}
  });

  const moments=yearMoments(data,year,sharing,now);
  pages.push(...moments.daily.filter(p=>p.graphic.kind==="clock"));
  const net=cents(revenue)-cents(cost);
  const monthlyNet=(m:typeof active[number])=>cents(m.income)-cents(m.expense);
  const saved=active.filter(m=>monthlyNet(m)>0);
  if (active.length>=2) {
    const peak=Math.max(...active.map(m=>Math.max(m.income,m.expense)));
    const rank=(m:typeof active[number])=>saved.length ? monthlyNet(m) : cents(m.expense);
    const best=active.reduce((a,b)=>rank(a)>=rank(b)?a:b);
    const tied=active.filter(m=>rank(m)===rank(best)).length;
    const focus=saved.length ? cost ? "结余" : "收入" : "支出";
    const share=saved.length ? "占全年收入的 "+percent(best.income/revenue) :
      "占全年支出的 "+percent(best.expense/cost);
    pages.push({
      label:"月度起伏", title:focus+"最高的月份", value:best.month+" 月"+(tied>1?" 等 "+tied+" 个月":""),
      subtitle:revenue && cost ? (saved.length===active.length ?
        "记录了 "+active.length+" 个月，每月都有结余" :
        "记录了 "+active.length+" 个月，其中 "+saved.length+" 个月有结余") :
        "共有 "+active.length+" 个月记录了"+(revenue?"收入":"支出"),
      detail:amounts ? best.month+" 月"+focus+" "+yuan(rank(best)/100) :
        saved.length && cost ? best.month+" 月留住了当月收入的 "+percent(rank(best)/(best.income*100)) :
        best.month+" 月"+focus+share,
      graphic:{kind:"months",best:best.month-1,pairs:monthly.map(m=>[m.income/peak,m.expense/peak])}
    });
  }

  if (cost>0) {
    const slices=report.expenseSlices;
    const known:readonly string[]=EXPENSE_CATEGORIES;
    const parts=slices.slice(0,3).map((s,i)=>({
      label:sharing ? "第 "+(i+1)+" 类" : known.includes(s.name) ? s.name : "自定义 "+(i+1),
      share:s.value/cost
    }));
    if (slices.length>3) parts.push({label:"其余分类",share:slices.slice(3).reduce((n,s)=>n+s.value,0)/cost});
    const first=parts[0];
    pages.push({
      label:"支出去向", title:sharing ? "最大一类支出占了" : first.label+"占了总支出的",
      value:percent(first.share),
      subtitle:parts.length>1 ? "前两类合计占 "+percent(first.share+parts[1].share) : "记录了 "+expenseCount+" 笔同类支出",
      detail:amounts ? "最大一类支出 "+yuan(slices[0].value) : "共 "+slices.length+" 个支出分类"+(sharing?"，已隐藏分类名":""),
      graphic:{kind:"categories",parts}
    });
    pages.push(...moments.daily.filter(p=>p.graphic.kind==="frequent"));
    if (expenses.length>=4) {
      expenses.sort((a,b)=>b-a);
      const total=expenses.reduce((n,v)=>n+v,0);
      let count=0, sum=0;
      while (sum*2<total && count<expenses.length) sum+=expenses[count++];
      pages.push({
        label:"大笔开销", title:"一半的支出，集中在", value:count+" 笔",
        subtitle:"金额最大的 "+count+" 笔占总支出的 "+percent(sum/total),
        detail:amounts ? "合计 "+yuan(sum/100) : "最大一笔占总支出的 "+percent(expenses[0]/total),
        graphic:{kind:"dots",fraction:count/expenses.length,spent:sum/total}
      });
    }
  }

  pages.push(...moments.income);
  if (passiveIncomeTotal>0 && revenue>0) {
    const ratio=passiveIncomeTotal/revenue;
    const months=passiveByMonth.flatMap((amount,i)=>amount>0?[i]:[]);
    const highest=Math.max(...passiveByMonth);
    const peak=passiveByMonth.indexOf(highest);
    const times=passiveByMonth.filter(v=>v===highest).length;
    pages.push({
      label:"被动收入",title:"被动收入占总收入的",value:percent(ratio),
      subtitle:times===1 ? (peak+1)+" 月到账最多，占全年被动收入的 "+percent(highest/(passiveIncomeTotal*100)) :
        times+" 个月并列到账最高",
      detail:amounts ? "实际到账 "+yuan(passiveIncomeTotal) : cost ?
        "相当于同期支出的 "+percent(passiveIncomeTotal/cost) : "只统计已入账收入，不含预估收益",
      graphic:{kind:"passive",ratio,months}
    });
  }

  pages.push(...moments.investing);

  // 仅比较两年都有支出记录的同一批完整月份，避免拿几个月和去年全年相比。
  const prior=Array<number>(12).fill(0);
  for (const e of data.expenses) if (e.date.getFullYear()===year-1) prior[e.date.getMonth()]+=cents(e.amount);
  const comparable=spending.filter(m=>prior[m.month-1]>0 && new Date(year,m.month,1)<=now);
  if (comparable.length>=2) {
    const before=comparable.map(m=>prior[m.month-1]);
    const current=comparable.map(m=>cents(m.expense));
    const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
    const change=sum(current)-sum(before);
    const peak=Math.max(...before,...current);
    const changes=current.map((amount,i)=>amount-before[i]);
    const peakIndex=changes.reduce((best,d,i)=>Math.abs(d)>Math.abs(changes[best]) ? i : best,0);
    const delta=changes[peakIndex];
    const ties=changes.filter(d=>Math.abs(d)===Math.abs(delta)).length;
    const highlight=delta===0 ? "各月支出与上年相同" :
      ties>1 ? ties+" 个月的支出变动金额并列最大" :
      comparable[peakIndex].month+" 月变动金额最大，比去年同月"+(delta>0?"多 ":"少 ")+percent(Math.abs(delta)/before[peakIndex]);
    pages.push({
      label:"两年对照",title:"与上年同期相比，支出",value:change===0 ? "持平" : (change>0?"多了 ":"少了 ")+percent(Math.abs(change)/sum(before)),
      subtitle:"按相同月份对比，共 "+comparable.length+" 个月",
      detail:amounts ? "支出相差 "+yuan(Math.abs(change)/100) : highlight,
      graphic:{kind:"comparison",years:[year-1,year],bars:comparable.map((m,i)=>[m.month,before[i]/peak,current[i]/peak])}
    });
  }

  if (revenue>0 && cost>0) {
    const months=net/(cost*100/spending.length);
    const coverage=months<.05?"不到 0.1":number(months);
    pages.push({
      label:"年度结余",title:net>0?"这一年攒下的钱，够花":net<0?"支出超过收入":"收支刚好",
      value:net>0?coverage+" 个月":net<0?percent(-net/(100*revenue)):"持平",
      subtitle:net>0?"收入中有 "+percent(net/(100*revenue))+" 留了下来":"收入覆盖了 "+percent(revenue/cost)+" 的支出",
      detail:amounts ? (net<0?"收支缺口 ":"结余 ")+yuan(Math.abs(net)/100) : net>0 ?
        "按有支出的 "+spending.length+" 个月的月均开销折算" : "仅按本年已记录的收支计算",
      graphic:{kind:"horizon"}
    });
  }
  const facts=[...moments.facts];
  if (streak>=3) facts.push("连续多天有记账");
  if (passiveIncomeTotal>0) facts.push("收到了被动收入");
  if (net>0 && cost>0) facts.push("收支有结余");
  const lines=[
    streak>=3 ? "有一段时间，你连续 "+streak+" 天记了账。" : "你给 "+days.size+" 天的生活，留下了注脚。",
    moments.best.length ? "还把"+(moments.best.recurring?"定投":"增持")+"坚持了 "+moments.best.length+" 个月。" :
      moments.fresh ? "收入栏里，多了 "+moments.fresh+" 个新面孔。" :
      passiveIncomeTotal>0 ? "等待的被动收入，也有了回音。" :
      "这些零碎的日常，值得被记住。",
    moments.late ? "新的一年，晚一点的账，" : "新的一年，给努力攒钱的自己，",
    moments.late ? "偶尔也可以留给明早。" : "也留一点从容花钱的快乐。"
  ];
  pages.push({label:"写给你",title:"这一年的你，",value:"辛苦了",graphic:{kind:"letter",lines},
    subtitle:"愿你越来越有选择的自由。",detail:year+" 年  ·  自由日记"});
  return {year,pages,facts};
}
