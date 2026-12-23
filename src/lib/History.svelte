<script lang="ts">
  import { tick } from "svelte";
  import { store, deleteTransactions, updateTransaction, cashSum } from "./store.svelte";
  import { imeSafe } from "./ime";
  import Sheet from "./components/Sheet.svelte";
  import TxSheet from "./components/TxSheet.svelte";
  import DonutChart from "./components/DonutChart.svelte";
  import BarChart from "./components/BarChart.svelte";
  import SpendingCalendar from "./components/SpendingCalendar.svelte";
  import AiSettings from "./components/AiSettings.svelte";
  import { reached } from "./level.svelte";
  import { buildAnnualReport, inScope, availableYears, type Scope, type Quarter, type Slice } from "./annual";
  import { deriveDashboard } from "./derive";
  import { assetTypeColor, liabilityTypeColor } from "./categoryColors";
  import { markBadgeEvent } from "./achievements.svelte";
  import { aiReady, cacheGet, cacheSet, cacheGetAt, aiConfig } from "./ai/config.svelte";
  import { chat, fmtCost } from "./ai/llm";
  import { annualMessages } from "./ai/prompts";
  import PeriodPicker from "./components/PeriodPicker.svelte";
  import { featuredYear } from "./year-film";
  import YearFilm from "./components/YearFilm.svelte";
  import FlowRing from "./components/FlowRing.svelte";
  import { flowSlices, monthId, monthSummary, type FlowKind, type FlowView } from "./flow-summary";
  import { monthlyReview } from "./monthly-review";
  import { profileSummary, settings } from "./settings.svelte";

  // ── 数据:中央响应式 store,本屏只做合并/排序/分组,不碰任何 freedom-math ──
  // 归一成扁平交易形状,行模板单分支即可
  type Tx = {
    id: string;
    kind: "expense" | "income";
    name: string; // 支出=分类 / 收入=来源
    note: string;
    date: Date;
    createdAt: Date; // 含时间(到分),用于行内显示具体时间
    amount: number; // 正数,符号由 kind 决定
    affectsCash?: boolean;
    category?: string; // 仅支出,用于二级筛选
  };

  const allTx: Tx[] = $derived([
    ...store.expenses.map((e) => ({
      id: e.id,
      kind: "expense" as const,
      name: e.category,
      note: e.note,
      date: e.date,
      createdAt: e.createdAt,
      amount: e.amount,
      affectsCash: e.affectsCash,
      category: e.category,
    })),
    ...store.incomes.map((i) => ({
      id: i.id,
      kind: "income" as const,
      name: i.source,
      note: i.note,
      date: i.date,
      createdAt: i.createdAt,
      amount: i.amount,
      affectsCash: i.affectsCash,
    })),
  ]);

  const today = new Date();
  let { view = $bindable() }: { view: FlowView } = $props();
  const currentMonth = monthId(today);
  const period = $derived(view.month ?? currentMonth);
  const months = $derived([...new Set([currentMonth, period, ...allTx.map(t => monthId(t.date))])]
    .filter(m => m <= currentMonth).sort((a,b) => b-a));
  const monthText = (m: number) => Math.floor(m/12) + " 年 " + (m%12+1) + " 月";
  const monthOptions = $derived(months.map(m => ({value:String(m), label:monthText(m)})));
  const month = $derived(monthSummary(allTx, period, today));
  const review = $derived(period === currentMonth ? monthlyReview(store.expenses, settings.spendingGoal, today) : null);
  const slices = $derived(flowSlices(month.rows, view.kind));
  const active = $derived(slices.find(s => s.key === view.selected));
  const filtered = $derived(view.allDates ? allTx
    : month.rows.filter(t => t.kind === view.kind && (!active || active.names.includes(t.name))));
  const change = $derived.by(() => {
    if (period !== currentMonth) return null;
    if (view.kind === "expense") return review?.change ?? null;
    const previous = store.incomes.reduce((sum, t) => monthId(t.date) === period - 1 && t.date.getDate() <= today.getDate()
      ? sum + Math.round(t.amount * 100) : sum, 0);
    return previous > 0 ? (Math.round(month.income * 100) - previous) / 100 : null;
  });
  // 仅展开明细后排序，收起时只计数。
  const matches = $derived.by(() => {
    const key = view.query.trim().toLowerCase().replace(/[,¥]/g, "");
    const list = key ? filtered.filter(t => [t.name, t.note, t.amount.toFixed(2), fmtDate(t.date)]
      .some(value => value.toLowerCase().includes(key))) : filtered;
    if (!view.expanded) return list;
    return [...list].sort((a,b) => +b.date - +a.date || +b.createdAt - +a.createdAt);
  });
  function selectCategory(key: string | null) {
    view.selected = view.selected === key ? null : key;
    view.allDates = false;
    view.query = "";
    view.limit = 25;
  }
  function setMonth(id: number) {
    view.month = id === currentMonth ? null : id;
    selectedDay = null;
    selectCategory(null);
  }
  function setKind(kind: FlowKind) {
    if (kind === view.kind && !view.allDates && !active) return;
    view.kind = kind;
    selectCategory(null);
  }
  function setRange(allDates: boolean) {
    view.allDates = allDates;
    view.selected = null;
    view.limit = 25;
  }
  const kindText = $derived(view.kind === "expense" ? "支出" : "收入");
  const detailsLabel = $derived(view.allDates ? "全部流水" : active ? active.label + "明细" : kindText + "记录");
  let details: HTMLButtonElement;
  async function toggleRecords() {
    view.expanded = !view.expanded;
    if (!view.expanded) return;
    await tick();
    const main = details.closest("main");
    if (main && details.getBoundingClientRect().top > main.clientHeight * .5) {
      main.scrollTo({
        top:main.scrollTop + details.getBoundingClientRect().top - main.getBoundingClientRect().top - main.clientHeight * .32,
        behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
      });
    }
  }
  const deleteDelta = $derived.by(() => {
    if (!pendingDelete) return 0;
    const ids = new Set(pendingDelete.ids);
    return cashSum(allTx.filter(t => ids.has(t.id))) * (pendingDelete.kind === "income" ? -1 : 1);
  });
  let undo = $state<(() => boolean) | null>(null);
  let undoTimer: ReturnType<typeof setTimeout>;
  let resultText = $state("");
  function offerUndo(label: string, restore: () => boolean) {
    clearTimeout(undoTimer);
    resultText = label;
    undo = restore;
    undoTimer = setTimeout(() => { resultText = ""; undo = null; }, 5000);
  }
  function undoChange() {
    if (undo?.()) resultText = "";
    else resultText = "账本已变化或保存失败，请核对流水";
    undo = null;
  }

  // 报告按所选月份所在年份打开，报告内切换年份不影响总览。
  const years = $derived(availableYears(store.expenses, store.incomes));
  // 默认口径 = 最近有数据的年;用户切换后以用户选择为准
  let userScope = $state<Scope | null>(null);
  const scope = $derived<Scope>(userScope ?? (years.length ? years[0] : "all"));
  let selectedDay = $state<Date | null>(null);
  const dayTxs = $derived.by(() => {
    if (!selectedDay) return [] as typeof allTx;
    const y = selectedDay.getFullYear(), m = selectedDay.getMonth(), d = selectedDay.getDate();
    return allTx
      .filter((t) => t.date.getFullYear() === y && t.date.getMonth() === m && t.date.getDate() === d)
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  });
  const dayExpense = $derived(dayTxs.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0));
  const dayIncome = $derived(dayTxs.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0));
  const fmtDayLabel = (d: Date) => `${d.getMonth() + 1} 月 ${d.getDate()} 日 周${"日一二三四五六"[d.getDay()]}`;

  // 当天同类型(同分类/同来源)合并成一行:金额相加、笔数累计、id 汇总(供整组删除)
  type DayGroup = { key: string; name: string; kind: "expense" | "income"; total: number; count: number; ids: string[]; note?: string; date: Date };
  const dayGroups = $derived.by<DayGroup[]>(() => {
    const m = new Map<string, DayGroup>();
    for (const t of dayTxs) {
      const key = `${t.kind}|${t.name}`;
      const g = m.get(key);
      if (g) {
        g.total += t.amount;
        g.count += 1;
        g.ids.push(t.id);
        if (g.note !== undefined && t.note !== g.note) g.note = undefined; // 备注不一致 → 不显示
      } else {
        m.set(key, { key, name: t.name, kind: t.kind, total: t.amount, count: 1, ids: [t.id], note: t.note || undefined, date: t.date });
      }
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  });

  // ── 消费日历 sheet(右上角日历按钮弹出)──
  let showCalendar = $state(false);

  // ── 格式化 ──
  const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

  function money(v: number): string {
    return nf.format(v);
  }
  function fmtDate(d: Date): string {
    // 中文自然日,对齐 iOS .dateTime.year().month().day() 在 zh 设备上的渲染
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  }

  // ── 删除二次确认(可删单笔或整组同类型)──
  let pendingDelete = $state<DayGroup | null>(null);
  function askDelete(g: DayGroup) {
    pendingDelete = g;
  }
  function confirmDelete() {
    if (!pendingDelete) return;
    const restore = deleteTransactions(pendingDelete.ids, pendingDelete.kind);
    if (!restore) return;
    offerUndo("已删除 " + pendingDelete.count + " 笔", restore);
    pendingDelete = null;
  }
  function cancelDelete() {
    pendingDelete = null;
  }

  // ── 编辑一笔(点行进入;合并组 count>1 先展开选单笔)──
  let expandedKey = $state<string | null>(null);
  type EditState = { id: string; kind: "expense" | "income"; initial: { amount: number; name: string; note: string; dateTime: Date } };
  let editing = $state<EditState | null>(null);
  const fmtTime = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  function groupItems(g: DayGroup) {
    return dayTxs
      .filter((t) => t.kind === g.kind && t.name === g.name)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  function openEdit(id: string, kind: "expense" | "income") {
    const t = allTx.find((x) => x.id === id && x.kind === kind);
    if (!t) return;
    // 以"归档自然日(date)"为准的日期,时刻沿用 createdAt —— 避免 date/createdAt 因时区/序列化分叉时把这笔挪到别的一天
    const dt = new Date(
      t.date.getFullYear(), t.date.getMonth(), t.date.getDate(),
      t.createdAt.getHours(), t.createdAt.getMinutes(), t.createdAt.getSeconds()
    );
    editing = { id, kind, initial: { amount: t.amount, name: t.name, note: t.note, dateTime: dt } };
  }
  function onRowClick(g: DayGroup) {
    if (g.count === 1) openEdit(g.ids[0], g.kind);
    else expandedKey = expandedKey === g.key ? null : g.key;
  }
  function saveEdit(v: { amount: number; name: string; note: string; dateTime: Date }) {
    if (!editing) return;
    const {id, kind, initial} = editing;
    const isPassive = kind==="income" ? store.incomes.find(i=>i.id===id)?.isPassive : undefined;
    if (!updateTransaction(id, kind, v)) return;
    offerUndo("已修改流水", () => !!updateTransaction(id, kind, {...initial,isPassive}));
    editing = null;
  }
  function askDeleteSingle(t: (typeof allTx)[number]) {
    pendingDelete = { key: `${t.kind}|${t.name}|${t.id}`, name: t.name, kind: t.kind, total: t.amount, count: 1, ids: [t.id], note: t.note || undefined, date: t.date };
  }

  // ════════════════ 个人经营年报(实时 $derived,读 store)════════════════


  // ── 报告口径:年 / 季(季报 Lv.3 解锁)──
  let reportPeriod = $state<"year" | "quarter">("year");
  let reportQuarter = $state<Quarter>((Math.floor(new Date().getMonth() / 3) + 1) as Quarter);
  const scopeYear = $derived(typeof scope === "number" ? scope : new Date().getFullYear());
  const reportScope = $derived<Scope>(reportPeriod === "quarter" ? { y: scopeYear, q: reportQuarter } : scope);

  const report = $derived(
    buildAnnualReport(
      {
        expenses: store.expenses,
        incomes: store.incomes,
        passiveSources: store.passiveSources,
        assets: store.assets,
      },
      reportScope
    )
  );
  // 同比报表(年报:去年;季报:去年同季度)—— 年度对比 Lv.5 解锁,否则不计
  const prevReport = $derived.by(() => {
    if (!reached(5)) return null;
    const data = { expenses: store.expenses, incomes: store.incomes, passiveSources: store.passiveSources, assets: store.assets };
    if (reportPeriod === "quarter") return buildAnnualReport(data, { y: scopeYear - 1, q: reportQuarter });
    return typeof scope === "number" ? buildAnnualReport(data, scope - 1) : null;
  });

  // AI 解读专用的往期同比(不受 Lv.5 UI 门控;供「综合分析」用)
  const aiPrevReport = $derived.by(() => {
    const data = { expenses: store.expenses, incomes: store.incomes, passiveSources: store.passiveSources, assets: store.assets };
    if (reportPeriod === "quarter") return buildAnnualReport(data, { y: scopeYear - 1, q: reportQuarter });
    return typeof scope === "number" ? buildAnnualReport(data, scope - 1) : null;
  });
  // 报表需已结算才展示:当前/未来的年·季 未到结算周期;「全部」(年报口径)= 终身汇总,不受此限
  const isAllYear = $derived(reportPeriod === "year" && scope === "all");
  const awaitingSettlement = $derived(!report.settled && !isAllYear);
  // 当前实时财务态(作 AI 解读背景:让展望呼应现实,如此刻已见底)
  const vm = $derived(
    deriveDashboard({ expenses: store.expenses, incomes: store.incomes, passiveSources: store.passiveSources, assets: store.assets })
  );
  const liveState = $derived(vm.state);

  // 资产配置 / 负债构成(当前存量快照,按类型聚合成饼图切片)
  function slicesByType(items: { type: string; amount: number }[], colorFn: (t: string) => string): Slice[] {
    const total = items.reduce((s, i) => s + i.amount, 0);
    const byType = new Map<string, number>();
    for (const it of items) byType.set(it.type, (byType.get(it.type) ?? 0) + it.amount);
    return [...byType.entries()]
      .map(([name, value]) => ({ name, value, pct: total > 0 ? (value / total) * 100 : 0, color: colorFn(name) }))
      .sort((a, b) => b.value - a.value);
  }
  const assetSlices = $derived(slicesByType(store.assets.assetItems, assetTypeColor));
  const liabilitySlices = $derived(slicesByType(store.assets.liabilityItems, liabilityTypeColor));
  const hasAllocation = $derived(assetSlices.length > 0 || liabilitySlices.length > 0);

  // AI 用:资产配置按类型聚合(占比 + 金额加权年化收益率)
  const assetAllocation = $derived.by(() => {
    const items = store.assets.assetItems;
    const total = items.reduce((s, i) => s + i.amount, 0);
    const byType = new Map<string, { amount: number; rateW: number }>();
    for (const it of items) {
      const e = byType.get(it.type) ?? { amount: 0, rateW: 0 };
      e.amount += it.amount;
      e.rateW += it.amount * (it.rate || 0);
      byType.set(it.type, e);
    }
    return [...byType.entries()]
      .map(([type, e]) => ({
        type,
        pct: total > 0 ? Math.round((e.amount / total) * 100) : 0,
        rate: e.amount > 0 ? Math.round((e.rateW / e.amount) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.pct - a.pct);
  });
  let showAi = $state(false);
  const reportMonths = $derived(reportPeriod === "quarter" ? report.monthly.slice((reportQuarter-1)*3,reportQuarter*3) : report.monthly);
  const reportOptions = $derived.by(() => {
    const list = [{value:"all",label:"全部年份"}];
    for (const year of years) {
      list.push({value:String(year),label:year+" 年"});
      if (!reached(3)) continue;
      for (const q of [1,2,3,4]) {
        if (year*12+(q-1)*3 <= currentMonth) list.push({value:year+"-"+q,label:year+" 年第 "+q+" 季度"});
      }
    }
    return list;
  });
  let reportKind = $state<FlowKind>("expense");
  let reportSelected = $state<string | null>(null);
  let reportLimit = $state(10);
  const reportRows = $derived(allTx.filter(t => inScope(t.date, reportScope)));
  const reportSlices = $derived(flowSlices(reportRows, reportKind));
  const reportActive = $derived(reportSlices.find(s => s.key === reportSelected));
  const matchingRows = $derived.by(() => {
    if (!reportActive) return [];
    const names = new Set(reportActive.names);
    return reportRows.filter(t => t.kind === reportKind && names.has(t.name))
      .sort((a,b) => +b.date - +a.date || +b.createdAt - +a.createdAt);
  });
  function pickReport(key: string | null) {
    reportSelected = reportSelected === key ? null : key;
    reportLimit = 10;
  }
  function resetReport(kind: FlowKind = report.cost || !report.revenue ? "expense" : "income") {
    reportKind = kind;
    pickReport(null);
  }
  function choosePeriod(value:string) {
    const [y,q] = value.split("-");
    userScope = y === "all" ? "all" : Number(y);
    reportPeriod = q ? "quarter" : "year";
    if (q) reportQuarter = Number(q) as Quarter;
    resetReport();
    reportTab = "data";
    advOpen = false;
  }

  let showReport = $state(false);
  let showFilm = $state(false);
  const recapYear = featuredYear(today);
  function openRecap(year: number) {
    choosePeriod(String(year));
    showFilm=true;
  }
  let countedReport = $state(false);
  $effect(() => {
    if (showReport && !countedReport && !awaitingSettlement && (report.cost || report.revenue)) {
      countedReport = true;
      markBadgeEvent("viewed_annual");
    }
  });
  let reportTab = $state<"data" | "story">("data");
  let advOpen = $state(false);
  // 打开年报:解锁「年度回望」徽章
  function openReport() {
    const year = Math.floor(period / 12);
    userScope = years.includes(year) ? year : null;
    resetReport();
    countedReport = false;
    showReport = true;
  }
  // 关闭年报时复位到默认(数据看板 · 进阶收起)
  $effect(() => {
    if (!showReport) {
      reportTab = "data";
      advOpen = false;
      reportPeriod = "year";
    }
  });

  // ── AI · 经营解读(年报/季报;默认为空,手动生成;已生成的会常驻)──
  let aiLetter = $state("");
  let aiLetterLoading = $state(false);
  let aiLetterErr = $state("");
  let aiLetterCost = $state("");
  let aiLetterAt = $state<number | null>(null); // 上次生成时间(epoch ms)
  let regenCooldown = $state(false); // 生成后短暂冷却,防手滑连点重复生成
  let lastLetterKey = "";

  // 个人档案摘要(仅在用户 opt-in sendProfile 时发送,用于贴合国情个性化)
  const aiProfile = $derived(aiConfig.sendProfile ? profileSummary() || undefined : undefined);
  // 统一构建解读的 messages + cacheKey(genLetter 与自动常驻共用,保证 key 一致)
  const letterMsgs = $derived(
    annualMessages({
      yearLabel: report.yearLabel,
      income: report.revenue,
      expense: report.cost,
      net: report.net,
      savingRatePct: Math.round(report.margin * 100),
      topCategories: report.expenseSlices.slice(0, 4).map((s) => ({ name: s.name, pct: Math.round(s.pct) })),
      healthScore: report.health.score,
      rating: report.health.rating,
      passivePct: Math.round(report.fiProgress * 100),
      freedomDays: Number.isFinite(report.freedomDays) ? Math.round(report.freedomDays) : null,
      isQuarter: report.isQuarter,
      settled: report.settled,
      liveState,
      profile: aiProfile,
      assets: {
        netWorth: vm.netWorth,
        lockedAssets: vm.lockedAssets,
        cash: vm.cash,
        liabilities: vm.liabilities,
        passivePct: Math.round((vm.passiveRatio || 0) * 100),
        allocation: assetAllocation,
        debts: store.assets.liabilityItems.map((l) => ({ type: l.type, amount: l.amount, rate: l.rate })),
      },
      prev:
        aiPrevReport && (aiPrevReport.expenseCount > 0 || aiPrevReport.incomeCount > 0)
          ? { label: aiPrevReport.yearLabel, income: aiPrevReport.revenue, expense: aiPrevReport.cost, net: aiPrevReport.net }
          : null,
    })
  );

  // 年份/季度/数据变化 → 清空上次生成的解读(下方自动常驻会按新 key 尝试恢复)
  $effect(() => {
    const k = `${report.yearLabel}:${Math.round(report.revenue)}:${Math.round(report.cost)}:${report.health.score}:${aiProfile ?? ""}`;
    if (k !== lastLetterKey) {
      lastLetterKey = k;
      aiLetter = "";
      aiLetterErr = "";
      aiLetterCost = "";
      aiLetterAt = null;
    }
  });

  // 自动常驻:打开解读 tab 且已有缓存 → 直接显示(免费、不联网),并带上次生成时间
  $effect(() => {
    if (!showReport || reportTab !== "story" || aiLetter || aiLetterLoading) return;
    if (!aiReady("annual")) return;
    const cached = cacheGet(letterMsgs.cacheKey);
    if (cached) {
      aiLetter = cached;
      aiLetterCost = "";
      aiLetterAt = cacheGetAt(letterMsgs.cacheKey);
    }
  });

  async function genLetter(force: boolean) {
    if (aiLetterLoading || (force && regenCooldown)) return;
    const { messages, cacheKey } = letterMsgs;
    aiLetterErr = "";
    if (!force) {
      const cached = cacheGet(cacheKey);
      if (cached) {
        aiLetter = cached;
        aiLetterCost = "";
        aiLetterAt = cacheGetAt(cacheKey);
        return;
      }
    }
    aiLetterLoading = true;
    const r = await chat({ messages, maxTokens: 480, temperature: 0.9 });
    aiLetterLoading = false;
    if (!r.ok || !r.content) {
      aiLetterErr = r.error ?? "生成失败";
      return;
    }
    cacheSet(cacheKey, r.content.trim());
    // 冷却 5 秒,避免连点重复消耗
    regenCooldown = true;
    setTimeout(() => (regenCooldown = false), 5000);
    aiLetter = r.content.trim();
    aiLetterCost = fmtCost(r.usage);
    aiLetterAt = Date.now();
  }

  /** 生成时间的相对/绝对显示。 */
  function fmtAgo(ts: number | null): string {
    if (!ts) return "";
    const d = Math.floor((Date.now() - ts) / 86_400_000);
    if (d <= 0) return "今天生成";
    if (d === 1) return "昨天生成";
    if (d < 30) return `${d} 天前生成`;
    const t = new Date(ts);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")} 生成`;
  }

  // 年报专用格式化
  const yuan0 = (n: number) => "¥" + Math.round(n).toLocaleString("en-US");
  const pctText = (x: number) => `${(x * 100).toFixed(2)}%`;
  const daysText = (x: number) => (Number.isFinite(x) ? `${Math.floor(x)} 天` : "∞");
  const monthsText = (x: number) => (Number.isFinite(x) ? `${Math.round(x)} 个月` : "∞");
  function netText(v: number): string {
    return (v >= 0 ? "+¥" : "−¥") + Math.round(Math.abs(v)).toLocaleString("en-US");
  }

  // 数据看板 · 速览一句大白话总结
  const heroLine = $derived.by(() => {
    const r = report;
    if (r.net < 0) return `支出比收入多 ${yuan0(Math.abs(r.net))}`;
    if (!r.avgMonthlyCost) return "这段时间没有支出记录";
    const monthsCovered = r.net / r.avgMonthlyCost;
    return monthsCovered >= 1
      ? `结余可支付约 ${Number(monthsCovered.toFixed(1))} 个月的平均开销`
      : `结余相当于月均支出的 ${Math.round(monthsCovered * 100)}%`;
  });

  // 数据看板 · 折叠「进阶指标」+ 大白话注解
  const advMetrics = $derived([
    { label: "利润率", val: pctText(report.margin), hint: `每赚 100 元,攒下 ${Math.round(report.margin * 100)} 元` },
    { label: "被动收入占比", val: pctText(report.passiveShare), hint: "不上班也能自动来的钱,占总收入的比例" },
    { label: "财务自由进度", val: pctText(report.fiProgress), hint: "被动收入覆盖日常开销的进度,到 100% 就财务自由了" },
    { label: "自由现金跑道", val: daysText(report.freedomDays), hint: "如果现在起不再赚钱,手上的钱还能撑多久" },
    { label: "应急储备", val: monthsText(report.emergencyMonths), hint: "万一失业,能靠存款撑几个月" },
    { label: "恩格尔系数", val: pctText(report.engel), hint: "吃饭开销占总花销的比例,越低通常越宽裕" },
    { label: "刚性成本", val: pctText(report.rigidRatio), hint: "房租房贷等每月必须花、省不掉的部分" },
    { label: "弹性成本", val: pctText(report.flexRatio), hint: "娱乐购物等想省就能省的部分" },
    { label: "成长投资", val: pctText(report.growthRatio), hint: "花在学习/健康等投资自己上的部分" },
  ]);
</script>

{#snippet flowSwitch(selected: FlowKind, income: number, expense: number, choose: (k: FlowKind) => void)}
  <div class="switcher" class:right={selected === "income"} role="group" aria-label="收支分类">
    {#each ["expense", "income"] as kind}
      {@const incoming = kind === "income"}
      <button aria-pressed={selected === kind} onclick={() => choose(incoming ? "income" : "expense")}>
        <span>{incoming ? "收入" : "支出"}</span>
        <strong class="num">¥{money(incoming ? income : expense)}</strong>
      </button>
    {/each}
  </div>
{/snippet}

{#snippet reportBreakdown()}
  <details class="breakdown report-flow">
    <summary>收支构成</summary>
    {@render flowSwitch(reportKind, report.revenue, report.cost, resetReport)}
    {#key reportKind}
      <FlowRing slices={reportSlices} active={reportActive} kind={reportKind} periodText="本期" onSelect={pickReport} />
    {/key}
    {#if reportActive}
      <div class="flow-head"><span>{reportActive.label} · {matchingRows.length} 笔</span>
        <button class="clear" onclick={() => pickReport(null)}>取消筛选</button>
      </div>
      {#each matchingRows.slice(0, reportLimit) as row}
        <div class="flow-row">
          <span>{row.name}<small>{fmtDate(row.date)}{row.note ? " · " + row.note : ""}</small></span>
          <b class="num">{row.kind === "income" ? "+" : "−"}¥{money(row.amount)}</b>
        </div>
      {/each}
      {#if reportLimit < matchingRows.length}
        <button class="sim-btn" onclick={() => reportLimit += 20}>查看更多 · 还剩 {matchingRows.length - reportLimit} 笔</button>
      {/if}
    {/if}
  </details>
{/snippet}

<div class="hist">
  <!-- ───── Header ───── -->
  <header class="page-head">
    <div class="head-text">
      <h1>收支总览</h1>
    </div>
    <div class="head-actions">
      <button class="report-btn" onclick={openReport}>
        <svg viewBox="0 0 24 24" class="rep-ic"><path d="M5 3h10l4 4v14H5zM15 3v4h4M8 13h8M8 17h5M8 9h3" /></svg>
        <span>财务报告</span>
      </button>
      <button class="cal-btn" aria-label="消费日历" title="消费日历" onclick={() => (showCalendar = true)}>
        <svg viewBox="0 0 24 24" class="cal-ic">
          <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
          <path d="M3 9h18M8 2.5v4M16 2.5v4" />
          <path d="M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2" />
        </svg>
      </button>
    </div>
  </header>

  {#if recapYear && years.includes(recapYear)}
    <button class="recap" onclick={() => openRecap(recapYear!)}>▶　{recapYear} 跨年回看 · 16 秒</button>
  {/if}

  <section class="vault-card month-summary">
    <div class="period">
      <span>{period === currentMonth ? "本月" : ""}结余</span>
      <PeriodPicker title="收支月份" value={String(period)} options={monthOptions} choose={value => setMonth(Number(value))} />
    </div>
    <div class="balance num" class:negative={month.net < 0} class:long={money(month.net).length > 11}>
      {month.net < 0 ? "−" : ""}¥{money(Math.abs(month.net))}
    </div>
    {@render flowSwitch(view.kind, month.income, month.expense, setKind)}
    {#key period + view.kind}
      <FlowRing {slices} {active} kind={view.kind} onSelect={selectCategory} />
    {/key}
    {#if change !== null}
      <p class="forecast">{kindText}较上月同期{change === 0 ? "持平" : (change > 0 ? "多 " : "少 ") + "¥" + money(Math.abs(change))}</p>
    {/if}
    {#if settings.spendingGoal && review?.remaining != null}
      <p class="goal">{settings.spendingGoal.category}目标 ¥{money(settings.spendingGoal.limit)} · {review.remaining >= 0 ? "还可花" : "已超出"} ¥{money(Math.abs(review.remaining))}
        <button class="review-action" onclick={() => (settings.spendingGoal = null)}>取消目标</button>
      </p>
    {/if}
  </section>

  <section class="vault-card tx-list">
    <button bind:this={details} class="disclose" aria-expanded={view.expanded} aria-controls="records" onclick={toggleRecords}>
      <strong>{detailsLabel}</strong><span>{view.query.trim() ? "匹配 " : ""}{matches.length} 笔</span>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
    </button>
    <div id="records" hidden={!view.expanded}>
      {#if view.expanded}
        <div class="tools">
          <input class="fg-input" type="search" aria-label="搜索流水" placeholder="搜索备注、分类或金额"
            value={view.query} use:imeSafe={(v) => { view.query = v; view.limit = 25; }} />
          <button class="range" onclick={() => setRange(!view.allDates)}>{view.allDates ? "当月" + kindText : "全部流水"}</button>
        </div>
        {#if active}<button class="clear" onclick={() => selectCategory(null)}>清除分类筛选 ×</button>{/if}
        {#each matches.slice(0, view.limit) as t (t.kind + t.id)}
          <div class="dd-row tx-line" data-month={monthText(monthId(t.date))}>
            <button class="dd-main" onclick={() => openEdit(t.id, t.kind)}>
              <span class="dd-left">
                <span class="row-name">{t.name}{t.note ? " · " + t.note : ""}</span>
                <span class="row-note">{fmtDate(t.date)}{t.affectsCash === false ? " · 仅统计" : ""}</span>
              </span>
              <span class="row-amt num" class:income={t.kind === "income"} class:expense={t.kind === "expense"}>
                {t.kind === "income" ? "+¥" : "−¥"}{money(t.amount)}
              </span>
            </button>
          </div>
        {:else}
          <p class="tx-count">{view.query ? "没有匹配的流水，试试其他关键词" : allTx.length ? "这个月还没有" + kindText : "还没有流水，点小星球回首页记一笔吧"}</p>
        {/each}
        {#if matches.length > view.limit}
          <button class="sim-btn" onclick={() => (view.limit += 50)}>查看更多流水</button>
        {/if}
      {/if}
    </div>
  </section>

  {#if resultText}
    <div class="undo-line" role="status">{resultText}
      {#if undo}<button onclick={undoChange}>撤销</button>{/if}
    </div>
  {/if}

  <!-- ───── 消费日历改到右上角「日历」按钮弹出(见下方 Sheet)───── -->

  <!-- ───── 消费日历 sheet(右上角日历按钮弹出)───── -->
  <Sheet open={showCalendar} title="消费日历" wide onClose={() => (showCalendar = false)}>
    <SpendingCalendar initialMonth={new Date(Math.floor(period / 12), period % 12, 1)} expenses={store.expenses} incomes={store.incomes} bind:selected={selectedDay} />
    {#if selectedDay}
      <div class="day-detail vault-card">
        <div class="dd-head">
          <span class="dd-date">{fmtDayLabel(selectedDay)}</span>
          <span class="dd-sums num">
            {#if dayExpense > 0}<span class="dd-exp">−¥{money(dayExpense)}</span>{/if}
            {#if dayIncome > 0}<span class="dd-inc">+¥{money(dayIncome)}</span>{/if}
          </span>
        </div>
        {#if dayTxs.length === 0}
          <p class="dd-empty">这天没有记录</p>
        {:else}
          <ul class="dd-list">
            {#each dayGroups as g (g.key)}
              <li class="dd-item">
                <div class="dd-row">
                  <button class="dd-main" onclick={() => onRowClick(g)}>
                    <span class="dd-left">
                      <span class="row-name">{g.name}{#if g.count > 1}<span class="dd-count num"> ×{g.count}</span>{/if}</span>
                      {#if g.count === 1 && g.note}<span class="row-note">{g.note}</span>{/if}
                    </span>
                    <span class="row-amt num" class:income={g.kind === "income"} class:expense={g.kind === "expense"}>
                      {g.kind === "income" ? "+¥" : "−¥"}{money(g.total)}
                    </span>
                    <span class="dd-chev" class:open={expandedKey === g.key} aria-hidden="true">{g.count > 1 ? "▾" : "›"}</span>
                  </button>
                  <button class="del-btn" aria-label="删除" onclick={() => askDelete(g)}>
                    <svg viewBox="0 0 24 24" class="del-ic"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
                {#if g.count > 1 && expandedKey === g.key}
                  <ul class="dd-sub">
                    {#each groupItems(g) as t (t.id)}
                      <li class="dd-subrow">
                        <button class="dd-submain" onclick={() => openEdit(t.id, t.kind)}>
                          <span class="dd-time num">{fmtTime(t.createdAt)}</span>
                          {#if t.note}<span class="row-note">{t.note}</span>{/if}
                          <span class="row-amt num sub" class:income={t.kind === "income"} class:expense={t.kind === "expense"}>
                            {t.kind === "income" ? "+¥" : "−¥"}{money(t.amount)}
                          </span>
                        </button>
                        <button class="del-btn" aria-label="删除这一笔" onclick={() => askDeleteSingle(t)}>
                          <svg viewBox="0 0 24 24" class="del-ic"><path d="M6 6l12 12M18 6L6 18" /></svg>
                        </button>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {:else}
      <p class="cal-hint">点某一天,查看当天的每一笔</p>
    {/if}
  </Sheet>


  <!-- ───── 编辑一笔(点当天明细行进入)───── -->
  <TxSheet
    open={editing !== null}
    kind={editing?.kind ?? "expense"}
    mode="edit"
    initial={editing?.initial}
    onClose={() => (editing = null)}
    onSubmit={saveEdit}
    onDelete={() => {
      const row = allTx.find(t => t.id === editing?.id && t.kind === editing?.kind);
      if (row) { editing = null; askDeleteSingle(row); }
    }}
  />


  <!-- ───── 个人经营年报 sheet ───── -->
  <Sheet open={showReport} title="财务报告" wide onClose={() => (showReport = false)}>
    <div class="period report-period">
      时间范围
      <PeriodPicker title="报告时间范围" options={reportOptions} choose={choosePeriod}
        value={String(scope)+(reportPeriod === "quarter" ? "-"+reportQuarter : "")}
        hint={reached(3) ? "" : "季度报告 · 3 级解锁"} />
    </div>
    {#if typeof reportScope === "number" && (report.expenseCount || report.incomeCount)}
      <button class="recap" onclick={() => showFilm=true}>▶　{reportScope} 年度回看 · 16 秒</button>
    {/if}
    {#if awaitingSettlement}
      <section class="ov">
        <p class="rp-await-hint">实时概览 · {reportPeriod === "quarter" ? "季" : "年"}末生成完整报告</p>
        <div class="ov-kpis">
          <div class="kpi">
            <span class="kpi-label">收入</span>
            <span class="kpi-val income num">{yuan0(report.revenue)}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">支出</span>
            <span class="kpi-val expense num">{yuan0(report.cost)}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">结余</span>
            <span class="kpi-val num">{netText(report.net)}</span>
          </div>
          <div class="kpi">
            <span class="kpi-label">储蓄率</span>
            <span class="kpi-val num">{report.revenue > 0 ? pctText(report.margin) : "—"}</span>
          </div>
        </div>

        <BarChart data={reportMonths} />
        {@render reportBreakdown()}
        {#if !aiReady("annual")}
          <button class="sim-btn" onclick={() => showAi = true}>配置 AI 报告解读 ›</button>
        {/if}
      </section>
    {:else if report.cost === 0 && report.revenue === 0}
      <div class="ms-empty">
        <svg viewBox="0 0 24 24" class="ms-empty-ic"><path d="M5 3h10l4 4v14H5zM15 3v4h4" /></svg>
        <p class="ms-empty-title">这{reportPeriod === "quarter" ? "个季度" : "一年"}还没有可结算的经营数据</p>
      </div>
    {:else}
      <!-- 共享头部:门面 + 评级 -->
      {#if !vm.needsBalance && report.expenseCount && report.incomeCount}
      <div class="rp-hero">
        <h2 class="rp-cover-title">{report.isQuarter ? "季度" : isAllYear ? "累计" : "年度"}财务健康</h2>
        <div class="rp-hero-rating">
          <span class="rp-rating-grade num">{report.health.rating}</span>
          <span class="rp-rating-score num">{report.health.score}<span class="rp-of">/100</span></span>
        </div>
      </div>

      {/if}
      <!-- 两大板块 Tab -->
      <div class="rp-tabs" role="tablist">
        <button class="rp-tab" class:on={reportTab === "data"} role="tab" aria-selected={reportTab === "data"} onclick={() => (reportTab = "data")}>收支分析</button>
        <button class="rp-tab" class:on={reportTab === "story"} role="tab" aria-selected={reportTab === "story"} onclick={() => (reportTab = "story")}>AI 解读</button>
      </div>

      {#key reportTab}
        <div class="rp-panel">
          {#if reportTab === "data"}

            <!-- 全年速览 -->
            <div class="rp-glance">
              <div class="rp-gl">
                <svg class="rp-gl-ic income" viewBox="0 0 24 24"><path d="M12 19V6M6 12l6-6 6 6" /></svg>
                <span class="rp-gl-label">赚</span>
                <span class="rp-gl-val income num">{yuan0(report.revenue)}</span>
              </div>
              <div class="rp-gl">
                <svg class="rp-gl-ic expense" viewBox="0 0 24 24"><path d="M12 5v13M6 12l6 6 6-6" /></svg>
                <span class="rp-gl-label">花</span>
                <span class="rp-gl-val expense num">{yuan0(report.cost)}</span>
              </div>
              <div class="rp-gl">
                <svg class="rp-gl-ic" viewBox="0 0 24 24"><path d="M4 12a6 4 0 0 1 12 0v3H4zM16 11h3v3M9 8.5a3 2 0 0 1 5 0" /></svg>
                <span class="rp-gl-label">{report.net >= 0 ? "攒下" : "透支"}</span>
                <span class="rp-gl-val num" class:pos={report.net >= 0} class:neg={report.net < 0}>{yuan0(Math.abs(report.net))}</span>
              </div>
            </div>
            <p class="rp-glance-sum">{heroLine}
              {#if prevReport && (prevReport.revenue || prevReport.cost)}
                <br/>结余较去年同期 {netText(report.net - prevReport.net)}
              {/if}
            </p>

            <div class="rp-block">
              {#if isAllYear}<p class="rp-sec">各年同月合计</p>{/if}
              <BarChart data={reportMonths} />
            </div>
            {@render reportBreakdown()}
            <!-- 资产配置 / 负债构成(当前存量快照)-->
            {#if hasAllocation}
              <details class="breakdown"><summary>当前资产与负债</summary>
              <div class="rp-charts">
                {#if assetSlices.length > 0}
                  <div class="rp-chart">
                    <p class="rp-sec">资产配置 · 当前</p>
                    <DonutChart slices={assetSlices} centerValue={yuan0(vm.lockedAssets)} centerLabel="总资产" size={160} />
                  </div>
                {/if}
                {#if liabilitySlices.length > 0}
                  <div class="rp-chart">
                    <p class="rp-sec">负债构成 · 当前</p>
                    <DonutChart slices={liabilitySlices} centerValue={yuan0(vm.liabilities)} centerLabel="总负债" size={160} />
                  </div>
                {/if}
              </div>
              </details>
            {/if}

            <!-- 钱主要花在这几处 -->
            {#if report.expenseSlices.length > 0}
              {@const maxV = report.expenseSlices[0].value}
              <details class="breakdown"><summary>支出排行</summary>
              <div class="rp-block">

                <div class="rp-rank">
                  {#each report.expenseSlices as s (s.name)}
                    <div class="rp-rank-row">
                      <span class="rp-rank-name">{s.name}</span>
                      <span class="rp-rank-track">
                        <span class="rp-rank-fill" style="width:{maxV > 0 ? `max(4px, ${(s.value / maxV) * 100}%)` : '4px'};background:{s.color}"></span>
                      </span>
                      <span class="rp-rank-amt num">{yuan0(s.value)}</span>
                      <span class="rp-rank-pct num">{s.pct.toFixed(2)}%</span>
                    </div>
                  {/each}
                </div>
              </div>
              </details>
            {/if}

            <!-- 进阶指标(Lv.4 小公司解锁 · 默认折叠) -->
            <div class="rp-adv">
              {#if reached(4)}
              <button class="rp-adv-toggle" onclick={() => (advOpen = !advOpen)} aria-expanded={advOpen}>
                <span>进阶指标 · 展开细看</span>
                <span class="rp-adv-chev" class:open={advOpen}>▾</span>
              </button>
              {#if advOpen}
                <div class="rp-adv-body">
                  {#each advMetrics as m (m.label)}
                    <div class="rp-adv-row">
                      <div class="rp-adv-head">
                        <span class="rp-adv-label">{m.label}</span>
                        <span class="rp-adv-val num">{m.val}</span>
                      </div>
                      <p class="rp-adv-hint">{m.hint}</p>
                    </div>
                  {/each}
                  <div class="rp-adv-health">
                    <p class="rp-adv-label">经营健康分构成</p>
                    {#each report.health.parts as p (p.label)}
                      <div class="rp-part">
                        <span class="rp-part-head">
                          <span class="rp-part-label">{p.label}</span>
                          <span class="rp-part-note num">{p.note}</span>
                        </span>
                        <span class="rp-part-track">
                          <span class="rp-part-fill" style="width:{(p.score / p.max) * 100}%"></span>
                        </span>
                      </div>
                    {/each}
                  </div>
                </div>
              {/if}
              {:else}
                <div class="rp-adv-locked">📈 进阶指标 · 到 <b>Lv.4 小公司</b> 解锁</div>
              {/if}
            </div>
          {:else}
            <!-- 解读:仅 AI,默认为空,需手动点击生成 -->
            {#if !aiReady("annual")}
              <button class="sim-btn" onclick={() => showAi = true}>配置 AI 报告解读 ›</button>
            {:else}
              <div class="rp-block rp-ai">
                <p class="rp-sec">✨ AI {report.isQuarter ? "季度" : isAllYear ? "累计" : "年度"}解读</p>
                {#if aiLetter}
                  {#each aiLetter.split(/\n+/) as para, i (i)}
                    <p class="rp-para">{para}</p>
                  {/each}
                  <div class="rp-ai-foot">
                    <span class="rp-ai-cost">{aiLetterCost || fmtAgo(aiLetterAt)}</span>
                    <button class="rp-ai-regen" onclick={() => genLetter(true)} disabled={aiLetterLoading || regenCooldown}>{aiLetterLoading ? "生成中…" : regenCooldown ? "稍候…" : "重新生成"}</button>
                  </div>
                {:else}
                  <p class="rp-ai-lead">点击生成后，将把所选时段的财务摘要发送给已配置的服务商。</p>
                  <button class="rp-ai-btn" onclick={() => genLetter(false)} disabled={aiLetterLoading}>{aiLetterLoading ? "AI 解读中…" : `✨ 生成${report.isQuarter ? "季度" : isAllYear ? "累计" : "年度"}解读`}</button>
                  {#if aiLetterErr}<p class="rp-ai-err">{aiLetterErr}</p>{/if}
                {/if}
              </div>
            {/if}
          {/if}
        </div>
      {/key}
    {/if}
  </Sheet>

  {#if showFilm}
    <YearFilm {report} onClose={() => showFilm=false} />
  {/if}
  <AiSettings open={showAi} onClose={() => showAi = false} />

  <!-- ───── 删除二次确认 ───── -->
  <Sheet open={pendingDelete !== null} title="删除确认" onClose={cancelDelete}>
    {#if pendingDelete}
      <div class="del-confirm">
        <div class="dc-icon">
          <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
        </div>
        <p class="dc-q">{pendingDelete.count > 1 ? `确定删除这 ${pendingDelete.count} 笔「${pendingDelete.name}」吗？` : "确定删除这笔记录吗？"}</p>
        <div class="dc-card">
          <span class="dc-name">{pendingDelete.name}{#if pendingDelete.count > 1}<span class="num"> ×{pendingDelete.count}</span>{/if}</span>
          <span class="dc-amt num" class:income={pendingDelete.kind === "income"} class:expense={pendingDelete.kind === "expense"}>
            {pendingDelete.kind === "income" ? "+¥" : "−¥"}{money(pendingDelete.total)}
          </span>
          <span class="dc-date num">{fmtDate(pendingDelete.date)}</span>
          {#if pendingDelete.count === 1 && pendingDelete.note}<span class="dc-note">{pendingDelete.note}</span>{/if}
        </div>
        <p class="dc-warn">{pendingDelete.count > 1 ? "这几笔将一并从流水移除" : "删除后该笔将从流水移除"}。{deleteDelta === 0 ? "现金不变" : "现金将变为 ¥" + money(store.assets.cash + deleteDelta)}。</p>
        <div class="dc-actions">
          <button class="dc-btn cancel" onclick={cancelDelete}>取消</button>
          <button class="dc-btn confirm" onclick={confirmDelete}>确认删除</button>
        </div>
      </div>
    {/if}
  </Sheet>
</div>

<style>
  .review-action {background:none;border:0;color:var(--sky-deep);font-size:14px;padding:6px;cursor:pointer}
  .month-summary,.tx-list {padding:12px 19px 18px;border-radius:24px;border-color:var(--hairline-soft)}
  .month-summary {
    background:radial-gradient(ellipse at 0 0,color-mix(in srgb,var(--sky) 10%,transparent),transparent 56%),var(--mist);
  }
  .period,.disclose,.tools {display:flex;align-items:center}
  .period {justify-content:space-between;color:var(--ink-muted);font-size:14px}
  .report-period {margin-bottom:14px}
  .recap {display:block;width:100%;font:500 14px var(--font-rounded);color:#ffe3ac;cursor:pointer;
    border:1px solid #658dbc66;padding:13px;border-radius:16px;margin-bottom:14px;
    background:radial-gradient(ellipse at 85% 140%,#4f75aa,transparent 60%),linear-gradient(105deg,#151f38,#203355)}
  .disclose svg {flex:none;width:16px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
  .balance {font-size:clamp(32px,9vw,42px);font-weight:500;line-height:1.2;letter-spacing:-.035em;overflow-wrap:anywhere}
  .balance.long {font-size:27px}
  :global(:root[data-readable]) .page-head h1 {font:500 26px var(--font-rounded)}
  :global(:root[data-readable]) .switcher button {font-size:15px}
  .balance.negative {color:var(--flame)}
  .switcher {margin:20px 0 14px;display:grid;grid-template-columns:1fr 1fr;padding:4px;isolation:isolate;border-radius:18px;background:var(--paper);position:relative}
  .switcher::before {content:"";position:absolute;inset:4px auto 4px 4px;width:calc(50% - 4px);border-radius:14px;background:var(--mist2);box-shadow:0 1px 5px #0002,inset 0 0 0 1px var(--hairline);z-index:-1}
  .switcher.right::before {transform:translateX(100%)}
  .switcher button,.range,.clear,.disclose {font:inherit;background:transparent;color:inherit;border:0;cursor:pointer;padding:0}
  .switcher button {padding:8px 4px;display:grid;gap:3px;font-size:13px;color:var(--ink-muted);min-width:0}
  .switcher button[aria-pressed=true] {color:var(--ink)}
  .switcher strong {font-size:18px;font-weight:500;overflow-wrap:anywhere;min-width:0}
  .switcher button[aria-pressed=true] span,.range,.clear {color:var(--sky-deep)}
  .forecast,.goal,.tx-count {font-size:13px;line-height:1.6;color:var(--ink-muted);margin:12px 0 0}
  .forecast {border-top:1px solid var(--hairline);padding-top:13px}
  .tx-list {padding:0 19px}
  .disclose {gap:10px;min-height:66px;width:100%;text-align:left}
  .disclose strong {font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .disclose span {margin-left:auto;white-space:nowrap;font-size:14px;color:var(--ink-muted)}
  .disclose svg {color:var(--ink-muted)}
  .disclose[aria-expanded=true] svg {transform:rotate(180deg)}
  #records {padding-bottom:18px}
  .tools {gap:12px;margin-bottom:8px}
  .tools input {flex:1;min-width:0;font-size:14px}
  .range,.clear {font-size:14px;min-height:44px}
  .tx-line {border-bottom:1px solid var(--hairline-soft)}
  @media(prefers-reduced-motion:no-preference) {
    .switcher::before,.disclose svg {transition:transform .3s cubic-bezier(.2,.85,.25,1)}
    #records:not([hidden]) {animation:reveal .2s ease-out}
    @keyframes reveal {from {opacity:0;transform:translateY(-6px)}}
  }
  @media(min-width:721px){.hist {width:min(100%,640px)}}
  .tx-list .row-name {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tx-list .row-note {font-size:12px}
  .undo-line {position:fixed;bottom:calc(80px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);display:flex;gap:16px;align-items:center;z-index:9999;white-space:nowrap;background:var(--ink);color:var(--paper);border-radius:20px;padding:8px 18px;font-size:14px}
  .undo-line button {color:inherit;background:none;border:none;text-decoration:underline;padding:6px}

  .hist {
    display: flex;
    flex-direction: column;
    gap: var(--sp-lg);
    max-width: 1080px;
    margin: 0 auto;
  }

  /* ── Header ── */
  .page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-lg);
    margin-bottom: var(--sp-xs);
  }
  .page-head h1 {
    font-family:"Alibaba PuHuiTi 2",var(--font-rounded);
    font-size:28px;
    font-weight:200;
    letter-spacing:.04em;
    margin:0;
  }
  .cal-btn {
    width: 44px;
    height: 44px;
    flex: 0 0 44px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: var(--mist);
    color: var(--ink-muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }
  .cal-btn:hover {
    background: var(--mist2);
    color: var(--ink);
    border-color: var(--ink-ghost);
  }
  .cal-ic {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .cal-hint {
    text-align: center;
    font-size: 12.5px;
    color: var(--ink-faint);
    margin: var(--sp-md) 0 0;
  }
  /* ── 消费日历:当天明细 ── */
  .day-detail {
    margin-top: var(--sp-md);
    padding: var(--sp-md) var(--sp-lg);
  }
  .dd-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--sp-md);
    padding-bottom: var(--sp-sm);
    border-bottom: 1px solid var(--hairline-soft);
  }
  .dd-date {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }
  .dd-sums {
    font-size: 13px;
    display: inline-flex;
    gap: 10px;
  }
  .dd-exp {
    color: var(--flame);
  }
  .dd-inc {
    color: var(--moss);
  }
  .dd-empty {
    font-size: 13px;
    color: var(--ink-faint);
    text-align: center;
    margin: var(--sp-md) 0 0;
  }
  .dd-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .dd-item {
    border-bottom: 1px solid var(--hairline-soft);
  }
  .dd-item:last-child {
    border-bottom: 0;
  }
  .dd-row {
    display: flex;
    align-items: center;
    gap: var(--sp-md);
    padding: 10px 0;
  }
  .dd-main {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--sp-md);
    min-width: 0;
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    text-align: left;
    color: inherit;
    font: inherit;
  }
  .dd-chev {
    flex: 0 0 auto;
    font-size: 12px;
    color: var(--ink-ghost);
    transition: transform 0.15s ease;
  }
  .dd-chev.open {
    transform: rotate(180deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .dd-chev {
      transition: none;
    }
  }
  /* 合并组展开的单笔子列表 */
  .dd-sub {
    list-style: none;
    margin: 0 0 8px;
    padding: 0 0 0 var(--sp-md);
    border-left: 2px solid var(--hairline-soft);
  }
  .dd-subrow {
    display: flex;
    align-items: center;
    gap: var(--sp-md);
    padding: 7px 0;
  }
  .dd-submain {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--sp-md);
    min-width: 0;
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    text-align: left;
    color: inherit;
    font: inherit;
  }
  .dd-time {
    font-size: 13px;
    color: var(--ink-muted);
    flex: 0 0 auto;
  }
  .dd-submain .row-note {
    flex: 1;
  }
  .dd-submain .row-amt {
    margin-left: auto;
  }
  .row-amt.sub {
    font-size: 14px;
  }
  .dd-left {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .dd-count {
    font-size: 12px;
    color: var(--ink-faint);
    font-weight: 400;
  }

  /* ── 行文字(当天明细复用)── */
  .row-name {
    font-size: 15px;
    font-weight: 500;
    color: var(--ink);
  }
  .row-note {
    font-size: 12px;
    color: var(--ink-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .row-amt {
    font-size: 15px;
    font-weight: 400;
    white-space: nowrap;
    margin-top: 1px;
  }
  .row-amt.income {
    color: var(--sky-deep);
  }
  .row-amt.expense {
    color: var(--flame);
  }
  .del-btn {
    width: 22px;
    height: 22px;
    flex: 0 0 22px;
    border-radius: 999px;
    border: 1px solid var(--hairline-soft);
    background: transparent;
    color: var(--ink-faint);
    display: grid;
    place-items: center;
    cursor: pointer;
    margin-top: 1px;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }
  .del-btn:hover {
    color: var(--flame);
    border-color: color-mix(in srgb, var(--flame) 55%, var(--hairline));
  }
  .del-ic {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  /* ── 删除二次确认 ── */
  .del-confirm {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--sp-md);
  }
  .dc-icon {
    width: 48px;
    height: 48px;
    border-radius: 999px;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--flame) 14%, transparent);
  }
  .dc-icon svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: var(--flame);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .dc-q {
    font-size: 17px;
    font-weight: 600;
    color: var(--ink);
    margin: 0;
  }
  .dc-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 100%;
    padding: var(--sp-md) var(--sp-lg);
    border-radius: 12px;
    background: var(--mist2);
    border: 1px solid var(--hairline-soft);
  }
  .dc-name {
    font-size: 15px;
    font-weight: 500;
    color: var(--ink);
  }
  .dc-amt {
    font-size: 22px;
    font-weight: 600;
  }
  .dc-amt.income {
    color: var(--sky-deep);
  }
  .dc-amt.expense {
    color: var(--flame);
  }
  .dc-date {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--ink-faint);
  }
  .dc-note {
    font-size: 12px;
    color: var(--ink-faint);
  }
  .dc-warn {
    font-size: 12px;
    color: var(--ink-faint);
    line-height: 1.5;
    margin: 0;
  }
  .dc-actions {
    display: flex;
    gap: var(--sp-md);
    width: 100%;
    margin-top: var(--sp-xs);
  }
  .dc-btn {
    flex: 1;
    padding: 12px;
    border-radius: 999px;
    font-family: var(--font-rounded);
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .dc-btn.cancel {
    border: 1px solid var(--hairline);
    background: transparent;
    color: var(--ink-muted);
  }
  .dc-btn.cancel:hover {
    background: var(--mist2);
    color: var(--ink);
  }
  .dc-btn.confirm {
    border: 1px solid var(--flame);
    background: color-mix(in srgb, var(--flame) 14%, transparent);
    color: var(--flame);
  }
  .dc-btn.confirm:hover {
    background: color-mix(in srgb, var(--flame) 24%, transparent);
  }

  .ms-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-sm);
    padding: var(--sp-2xl) 0;
    text-align: center;
  }
  .ms-empty-ic {
    width: 32px;
    height: 32px;
    fill: none;
    stroke: var(--ink-faint);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ms-empty-title {
    font-size: 14px;
    color: var(--ink-muted);
    margin: 0;
  }

  /* ── 经营概览卡 + 年报 ── */
  .head-actions {
    display: flex;
    align-items: center;
    gap: var(--sp-sm);
  }
  .report-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: var(--mist);
    color: var(--ink-muted);
    font-family: var(--font-rounded);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }
  .report-btn:hover {
    background: var(--mist2);
    color: var(--ink);
    border-color: var(--ink-ghost);
  }
  .rep-ic {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ov {
    display: flex;
    flex-direction: column;
    gap: var(--sp-lg);
    padding: var(--sp-md) 0;
  }
  .breakdown {margin-top:12px;border-top:1px solid var(--hairline-soft)}
  .breakdown summary {font-size:15px;cursor:pointer;padding:15px 0 5px;color:var(--ink)}
  .rp-adv-locked {
    font-size: 12.5px;
    color: var(--ink-faint);
    text-align: center;
    padding: 12px;
    border-radius: 12px;
    border: 1px dashed var(--hairline);
    background: color-mix(in srgb, var(--ink) 3%, transparent);
    margin-top: var(--sp-sm);
  }
  .rp-adv-locked b {
    color: var(--sky-deep);
  }
  .ov-kpis {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--sp-md);
  }
  .kpi {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .kpi-label {
    font-family: var(--font-mono);
    font-size: 10px;
    letter-spacing: 0.05em;
    color: var(--ink-faint);
  }
  .kpi-val {
    font-size: 21px;
    font-weight: 600;
    color: var(--ink);
    letter-spacing: -0.01em;
  }
  .kpi-val.income {
    color: var(--sky-deep);
  }
  .kpi-val.expense {
    color: var(--flame);
  }
  .flow-row,.flow-head {display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--hairline-soft);font-size:14px}
  .flow-row span,.flow-head span {overflow-wrap:anywhere;min-width:0}
  .flow-row small {display:block;color:var(--ink-muted);margin-top:4px}
  .flow-row b,.flow-head button {flex-shrink:0}
  .flow-head {color:var(--ink-muted)}
  .rp-sec {
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.06em;
    color: var(--ink-faint);
    margin: 0;
  }
  .sim-btn {
    width: 100%;
    margin-top: var(--sp-md);
    font-family: var(--font-rounded);
    font-size: 14px;
    padding: 13px 18px;
    border-radius: 999px;
    background: transparent;
    border: 1px solid color-mix(in srgb, var(--income-gold) 45%, var(--hairline));
    color: var(--income-gold);
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .sim-btn:hover {
    background: color-mix(in srgb, var(--income-gold) 8%, transparent);
  }

  .rp-hero {
    text-align: center;
    padding: var(--sp-md) 0 var(--sp-lg);
  }
  .rp-cover-title {
    font-size: 22px;
    font-weight: 700;
    color: var(--ink);
    margin: 0;
    letter-spacing: -0.01em;
  }
  .rp-hero-rating {
    display: inline-flex;
    align-items: baseline;
    gap: var(--sp-md);
    margin-top: var(--sp-md);
  }
  .rp-rating-grade {
    font-size: 34px;
    font-weight: 700;
    color: var(--sky-deep);
    line-height: 1;
    letter-spacing: 0.02em;
  }
  .rp-rating-score {
    font-size: 15px;
    color: var(--ink-muted);
  }
  .rp-of {
    color: var(--ink-faint);
    font-size: 11px;
  }
  /* 两大板块 Tab */
  .rp-tabs {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: var(--mist);
    margin: var(--sp-sm) 0 var(--sp-xl);
  }
  .rp-tab {
    flex: 1;
    font-family: var(--font-rounded);
    font-size: 14px;
    font-weight: 600;
    padding: 9px;
    border-radius: 999px;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .rp-tab.on {
    background: color-mix(in srgb, var(--sky) 14%, transparent);
    color: var(--sky-deep);
  }
  .rp-panel {
    animation: rp-fade 0.28s ease;
  }
  @keyframes rp-fade {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .rp-panel { animation: none; }
  }
  /* 全年速览 */
  .rp-glance {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-md);
    margin-bottom: var(--sp-md);
  }
  .rp-gl {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: var(--sp-lg) var(--sp-sm);
    border-radius: 14px;
    background: var(--mist2);
    border: 1px solid var(--hairline-soft);
  }
  .rp-gl-ic {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: var(--ink-faint);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .rp-gl-ic.income {
    stroke: var(--sky-deep);
  }
  .rp-gl-ic.expense {
    stroke: var(--flame);
  }
  .rp-gl-label {
    font-size: 12px;
    color: var(--ink-muted);
  }
  .rp-gl-val {
    font-size: 17px;
    font-weight: 700;
    color: var(--ink);
    letter-spacing: -0.01em;
  }
  .rp-gl-val.income {
    color: var(--sky-deep);
  }
  .rp-gl-val.expense {
    color: var(--flame);
  }
  .rp-gl-val.neg {
    color: var(--flame);
  }
  .rp-glance-sum {
    text-align: center;
    font-size: 14px;
    font-weight: 500;
    color: var(--ink);
    margin: 0 0 var(--sp-xl);
    padding: var(--sp-md);
    border-radius: 12px;
    background: color-mix(in srgb, var(--sky) 8%, var(--mist2));
  }
  /* 进阶指标(折叠) */
  .rp-adv {
    margin-bottom: var(--sp-xl);
    border-top: 1px solid var(--hairline-soft);
    padding-top: var(--sp-md);
  }
  .rp-adv-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: var(--sp-sm) 0;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    font-family: var(--font-rounded);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .rp-adv-chev {
    transition: transform 0.2s ease;
    color: var(--ink-faint);
  }
  .rp-adv-chev.open {
    transform: rotate(180deg);
  }
  .rp-adv-body {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
    margin-top: var(--sp-sm);
  }
  .rp-adv-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rp-adv-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--sp-md);
  }
  .rp-adv-label {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }
  .rp-adv-val {
    font-size: 16px;
    font-weight: 700;
    color: var(--sky-deep);
  }
  .rp-adv-hint {
    font-size: 12px;
    line-height: 1.5;
    color: var(--ink-faint);
    margin: 0;
  }
  .rp-adv-health {
    display: flex;
    flex-direction: column;
    gap: var(--sp-sm);
    margin-top: var(--sp-sm);
    padding-top: var(--sp-md);
    border-top: 1px solid var(--hairline-soft);
  }
  .rp-part {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .rp-part-head {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
  }
  .rp-part-label {
    color: var(--ink-muted);
  }
  .rp-part-note {
    color: var(--ink-faint);
    font-family: var(--font-mono);
  }
  .rp-part-track {
    height: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    overflow: hidden;
  }
  .rp-part-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--sky);
  }
  .rp-block {
    margin-bottom: var(--sp-xl);
  }
  .rp-para {
    font-size: 14px;
    line-height: 1.7;
    color: var(--ink-muted);
    margin: var(--sp-sm) 0 0;
  }
  .rp-charts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-xl);
    margin-bottom: var(--sp-xl);
  }
  .rp-chart {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
  }
  .rp-rank {
    display: flex;
    flex-direction: column;
    gap: var(--sp-sm);
    margin-top: var(--sp-md);
  }
  .rp-rank-row {
    display: flex;
    align-items: center;
    gap: var(--sp-sm);
  }
  .rp-rank-name {
    font-size: 13px;
    color: var(--ink-muted);
    flex: 0 0 56px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rp-rank-track {
    flex: 1;
    height: 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    overflow: hidden;
  }
  .rp-rank-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
  }
  .rp-rank-amt {
    font-size: 13px;
    color: var(--ink);
    flex: 0 0 70px;
    text-align: right;
  }
  .rp-rank-pct {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--ink-faint);
    flex: 0 0 34px;
    text-align: right;
  }
  .rp-ai {
    border-top: 1px dashed color-mix(in srgb, var(--sky-deep) 35%, var(--hairline));
    padding-top: var(--sp-md);
  }
  .rp-await-hint {
    font-size: 13px;
    line-height: 1.7;
    color: var(--ink-faint);
    margin: var(--sp-sm) 0 0;
    text-align: center;
  }
  .rp-ai-lead {
    font-size: 13px;
    line-height: 1.6;
    color: var(--ink-faint);
    margin: 4px 0 var(--sp-md);
  }
  .rp-ai-btn {
    align-self: flex-start;
    margin-top: var(--sp-xs);
    padding: 10px 20px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--sky-deep) 55%, transparent);
    background: color-mix(in srgb, var(--sky) 13%, transparent);
    color: var(--sky-deep);
    font-family: var(--font-rounded);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
  }
  .rp-ai-btn:disabled {
    opacity: 0.6;
  }
  .rp-ai-foot {
    display: flex;
    align-items: center;
    gap: var(--sp-md);
    margin-top: var(--sp-sm);
  }
  .rp-ai-cost {
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--ink-ghost);
  }
  .rp-ai-regen {
    margin-left: auto;
    border: 0;
    background: transparent;
    color: var(--sky-deep);
    font-size: 12.5px;
    cursor: pointer;
    padding: 2px 0;
  }
  .rp-ai-err {
    font-size: 12.5px;
    color: var(--flame);
    margin: var(--sp-xs) 0 0;
  }

  @media (max-width: 720px) {

    .ov-kpis {
      grid-template-columns: repeat(2, 1fr);
    }
    .rp-charts {
      grid-template-columns: 1fr;
    }
  }
</style>
