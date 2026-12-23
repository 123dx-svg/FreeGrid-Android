// 两个已经结束的自然年，方便专门预览年度回看。
export function annualSample(today=new Date()) {
  const year=today.getFullYear()-1;
  const expenses=[], incomes=[];
  for (const y of [year-1,year]) {
    for(let m=0;m<12;m++) {
      function row(day,amount) {
        const date=new Date(y,m,day,12);
        return {date:[y,String(m+1).padStart(2,'0'),String(day).padStart(2,'0')].join('-'),
          created_at:date.toISOString(),amount,note:''};
      }
      incomes.push({...row(6,8800+m*140),source:"工资"});
      if(y===year && [4,7,9,10].includes(m)) incomes.push({...row(19,720+m*67),source:"副业"});
      if(y===year && m===10) expenses.push({...row(23,34),category:"交通",created_at:new Date(y,m,23,23,47).toISOString()});
      if(m===8 || m===1) incomes.push({...row(10,m===8?5500:2600),source:"奖金"});
      if(m%3!==1) incomes.push({...row(20,640+120*m),source:"股息分红",is_passive:true});
      expenses.push({...row(4,2450),category:"房租"});
      expenses.push({...row(13,[650,1150,1670,560,970,460,1250,790,346,1420,530,943][m]+(y<year?[440,-120,340,930,150,750,240,1100,180,-450,370,160][m]:0)),category:"日用"});
      if(m===3 || m===9) expenses.push({...row(26,3300),category:"成长投资"});
      for(let d=1;d<=18+(m*7)%10;d++) {
        expenses.push({...row(d,34+(m*13+d*3)%41),category:"饮食"});
        if(d%3===0) expenses.push({...row(d,18+m),category:"交通"});
      }
    }
  }
  const holding={code:"515180",kind:"ETF",price:1.6,previous:1.57,cost:1.32,shares:1200,
    asOf:year+"-12-30 15:00:00",trackedSince:year+"-02-02",
    changes:Array.from({length:8},(_,i)=>({day:year+"-"+String(i+3).padStart(2,'0')+"-11",before:400+100*i,recurring:true}))};
  return {expenses,incomes,assets:{total:156000,updated_at:today.toISOString(),asset_items:[{name:"模拟定投",type:"ETF",amount:1920,holding}]},
    passive_sources:[],first_record_date:(year-1)+"-01-01",app_meta:{scope:"ledger",balance_confirmed:true}};
}

// 近 60 个自然日的虚构流水。固定相对日期和金额，便于复测查询、补记、去重。
export function sampleLedger(today = new Date()) {
  const expenses = [], incomes = [];
  const pad = n => String(n).padStart(2, '0');
  function add(daysAgo, hour, amount, name, note, income = false) {
    const when = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour, 15);
    const date = [when.getFullYear(),pad(when.getMonth()+1),pad(when.getDate())].join('-');
    const common = {date, created_at: when.toISOString(), amount, note};
    if (income) incomes.push({...common, source: name});
    else expenses.push({...common, category: name});
  }
  for (let d = 59; d >= 0; d--) {
    add(d, 8, [8, 9.9, 12, 7.5, 6][d % 5], '饮食', d % 5 === 1 ? '早餐咖啡' : '早餐');
    add(d, 12, [20, 26, 18, 22.5][d % 4], '饮食', d % 3 ? '工作午餐' : '午餐');
    if (d % 7 < 5) add(d, 9, 4, '交通', '地铁');
    if (d % 7 === 3) add(d, 18, 138.5, '日用', '超市采购');
    if (d % 10 === 4) add(d, 20, 85, '娱乐', '电影');
  }
  for (const d of [56,26]) {
    add(d, 10, 9600, '工资', '月薪到账', true);
    add(d-1, 14, 2800, '房租', '房租');
    add(d-2, 9, 168, '水电燃煤', '水电费');
  }
  add(12, 16, 800, '副业', '稿费', true);
  add(7, 18, 68, '交通', '机场打车');
  add(3, 19, 299, '成长投资', '课程');
  const cents = rows => rows.reduce((s,r) => s + Math.round(r.amount * 100),0);
  const cash = 3000 + (cents(incomes) - cents(expenses)) / 100;
  return {
    assets: {total: cash + 12000, liabilities: 500, updated_at: today.toISOString(),
      asset_items: [{type:'定期',name:'一年期存款',amount:12000,rate:1.8}],
      liability_items: [{type:'信用卡',amount:500,rate:0}]},
    expenses, incomes, passive_sources: [{name:'租金',monthly_amount:300}],
    first_record_date: expenses[0].date, app_meta:{scope:'ledger',balance_confirmed:true}
  };
}
