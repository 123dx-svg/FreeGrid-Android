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
