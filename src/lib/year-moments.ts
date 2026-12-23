import type { AnnualData } from "./annual";
import { localDayKey } from "./currency";
import { DIVIDEND, EXPENSE_CATEGORIES, INCOME_SOURCES } from "./models";
import type { Chapter } from "./year-review";

export type ReviewData = Pick<AnnualData,"expenses"|"incomes"> & Partial<Pick<AnnualData,"assets">>;
const known = (name:string, list:readonly string[])=>list.includes(name);
const pad = (n:number)=>String(n).padStart(2,"0");

function longest(months:Set<number>) {
  let start=0, length=0;
  for(let m=1;m<=12;m++) {
    if (!months.has(m) || months.has(m-1)) continue;
    let end=m;
    while (months.has(end+1)) end++;
    if (end-m+1>length) {start=m;length=end-m+1;}
  }
  return {start,length};
}

// 全部在本机完成。统计只读流水的日期、时刻和类别，不解析自由文本备注。
export function yearMoments(data:ReviewData, year:number, sharing:boolean, now:Date) {
  const daily:Chapter[]=[], income:Chapter[]=[], investing:Chapter[]=[];
  const facts:string[]=[];
  const categories=new Map<string,number>();
  const dates=new Map<string,number>();
  let latest=-1, lateDate="", lateKind="";
  function visit(row:{date:Date;createdAt:Date}, kind:string) {
    const key=localDayKey(row.date), stamp=row.createdAt;
    dates.set(key,(dates.get(key)??0)+1);
    // 旧备份缺失时刻、导入适配器的 UTC 正午占位、补录日与归档日不同，均不当作深夜记录。
    if (key!==localDayKey(stamp) || stamp>now || stamp.toISOString().endsWith("T12:00:00.000Z")) return;
    const minute=stamp.getHours()*60+stamp.getMinutes();
    if (minute>=21*60 && minute>latest) {
      latest=minute; lateDate=(stamp.getMonth()+1)+" 月 "+stamp.getDate()+" 日"; lateKind=kind;
    }
  }
  for(const e of data.expenses) {
    if(e.date.getFullYear()!==year) continue;
    categories.set(e.category,(categories.get(e.category)??0)+1);
    visit(e,"支出");
  }
  const previous=new Set<string>();
  const sources=new Map<string,number[]>();
  let dividends=0;
  const dividendMonths=Array<boolean>(12).fill(false);
  for(const i of data.incomes) {
    const y=i.date.getFullYear(), source=i.source.trim();
    if(y<year && source) previous.add(source);
    if(y!==year) continue;
    if(source===DIVIDEND) {
      dividends++;
      dividendMonths[i.date.getMonth()]=true;
      const key=localDayKey(i.date);
      dates.set(key,(dates.get(key)??0)+1);
    } else visit(i,"收入");
    if(!source || /^(其他|退款|转账|报销|借款|还款|提现)$/.test(source)) continue;
    const counts=sources.get(source)??Array<number>(12).fill(0);
    counts[i.date.getMonth()]++;
    sources.set(source,counts);
  }
  if(latest>=0) {
    daily.push({
      graphic:{kind:"clock",minute:latest},label:"夜里的那一笔",title:"账本里最晚的时刻",
      value:pad(Math.floor(latest/60))+":"+pad(latest%60),
      subtitle:sharing?"夜深了，账本里还有一笔记录":lateDate+"，你记下了一笔"+lateKind,
      detail:"这一天快结束了，也给自己留点休息时间吧。"
    });
    facts.push("有深夜的记录");
  }
  const byCount=[...categories].sort((a,b)=>b[1]-a[1]);
  const peakDay=[...dates.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
  if(byCount.length && byCount[0][1]>=3) {
    const [name,count]=byCount[0];
    const ties=byCount.filter(([,n])=>n===count).length;
    const reveal=!sharing && known(name,EXPENSE_CATEGORIES);
    const lead=reveal && ties===1?name:"最常记的支出";
    const top=byCount.slice(0,3);
    daily.push({
      label:"日常偏好",title:lead+"，一年记了",value:count+" 笔",
      graphic:{kind:"frequent",rows:top.map(([key,n],i)=>({
        name:!sharing && known(key,EXPENSE_CATEGORIES)?key:"分类 "+(i+1), count:n
      }))},
      subtitle:ties>1?ties+" 类支出并列第一":reveal && name==="饮食"?"这一年的日常，藏在一顿顿饭里。":"常记的小事，也值得回头看看。",
      detail:(!sharing ? Number(peakDay[0].slice(5,7))+" 月 "+Number(peakDay[0].slice(8))+" 日，":"")+"单日最多记下 "+peakDay[1]+" 笔收支"
    });
  }
  // 只有确实有更早的收入账本才谈新增。按首次出现的来源归组，不把每次派息算作新渠道。
  const fresh=[...sources].filter(([name])=>!previous.has(name))
    .sort((a,b)=>b[1].filter(Boolean).length-a[1].filter(Boolean).length);
  if(previous.size && fresh.length) {
    const [name,months]=fresh[0], first=months.findIndex(n=>n>0)+1;
    const label=!sharing && known(name,INCOME_SOURCES)?name:"新来源";
    const times=months.filter(Boolean).length;
    income.push({
      label:"新收入渠道",title:"账本里首次出现的收入来源",value:fresh.length+" 个",
      subtitle:first+" 月第一次记下"+label+"，全年有 "+times+" 个月到账",
      detail:times>1?"你拓展了新渠道，还等来了下一笔。":"多了一种收入，也多了一种可能。",
      graphic:{kind:"calendar",months:months.map(n=>n>0),caption:label+"到账月份"}
    });
    facts.push("账本首次出现新的收入来源");
  }

  let best={start:0,length:0,recurring:false};
  const gains:number[]=[];
  const today=localDayKey(now);
  for(const item of data.assets?.assetItems??[]) {
    const h=item.holding;
    if(!h) continue;
    // before 是当天首次调仓前的股数，下一个变更日前股数即当天收盘后持有的股数。
    const changes=h.changes??[];
    const increases=new Set<number>(), planned=new Set<number>();
    changes.forEach((change,i)=>{
      if (!change.day.startsWith(year+"-") || change.day>today) return;
      if ((changes[i+1]?.before??h.shares)<=change.before) return;
      const m=Number(change.day.slice(5,7));
      increases.add(m);
      if (change.recurring) planned.add(m);
    });
    for(const [set,recurring] of [[planned,true],[increases,false]] as const) {
      const candidate=longest(set);
      if (candidate.length>=2 && (recurring && !best.recurring || recurring===best.recurring && candidate.length>best.length))
        best={...candidate,recurring};
    }
    // 只有所选年度仍保留的同年报价才能展示相对成本的浮动幅度。
    if (h.cost && h.asOf.startsWith(year+"-") && h.asOf.slice(0,10)<=today)
      gains.push((h.price-h.cost)/h.cost);
  }
  if(best.length>=2) {
    const action=best.recurring?"定投":"增持";
    investing.push({
      label:"坚持的力量",title:"同一只标的，你连续"+action+"了",value:best.length+" 个月",
      subtitle:best.start+" 月到 "+(best.start+best.length-1)+" 月，每月都有"+action+"记录",
      detail:best.recurring?"按计划做到了这么多次，值得给自己点个赞。":"每一次多攒一点，回头看才知道坚持了多久。",
      graphic:{kind:"calendar",trail:true,months:Array.from({length:12},(_,i)=>i>=best.start-1 && i<best.start+best.length-1),caption:"连续"+action+"月份"}
    });
    facts.push("同一持仓有连续"+action+"记录");
  }
  const up=gains.filter(n=>n>0).length;
  if(gains.length) {
    const winning=up===gains.length;
    const high=Math.max(...gains);
    const percent=(high*100).toFixed(1).replace(/\.0$/,"")+"%";
    investing.push({
      label:"持仓快照",title:up ? (gains.length>1?"浮盈最高的一笔，高于成本":"这笔持仓的报价高于成本") : "报价高于每股成本的持仓",
      value:up ? (high<.001?"<0.1%":"+"+percent) : "0 / "+gains.length+" 项",
      subtitle:winning?"这次眼光不错，计入的持仓都有浮盈。":"每次回看，都是重新认识波动的机会。",
      detail:"仅含有成本和当年报价的现存持仓，非年度收益",
      graphic:{kind:"positions",up,flat:gains.filter(n=>n===0).length,total:gains.length}
    });
  } else if(dividends) {
    investing.push({
      label:"分红日历",title:"你确认到账的分红",value:dividends+" 笔",
      subtitle:"那些等过的派息日，终于有了回音。",
      detail:"这里的每一笔，都是已记入账本的分红。",
      graphic:{kind:"calendar",months:dividendMonths,caption:"分红到账月份"}
    });
  }
  return {daily,income,investing,facts,best,late:latest>=0,fresh:fresh.length};
}
