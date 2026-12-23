<script lang="ts">
  import { store, addExpense, addIncome, deleteTransaction, updateBucket } from "./store.svelte";
  import { deriveDashboard } from "./derive";
  import { freedomUnitLabel, GRID_UNIT_META } from "./freedom-math";
  import { wholeDayDelta, formatSimDays, simOutcome, gridUnitFor, cellCountFor, blueCellsFor, simDemoTiming } from "./sim-demo";
  import { settings } from "./settings.svelte";
  import { quickAdd } from "./quickadd.svelte";
  import { monthlyReview } from "./monthly-review";
  import { market } from "./market.svelte";
  import { portfolio, dayImpact, impactText, signed } from "./holdings";
  import PortfolioPanel from "./components/PortfolioPanel.svelte";
  import HoldingEditor from "./components/HoldingEditor.svelte";
  import DataTools from "./components/DataTools.svelte";
  import Sheet from "./components/Sheet.svelte";
  import TxSheet from "./components/TxSheet.svelte";
  import Sparkline from "./components/Sparkline.svelte";
  import FreedomOrbit from "./components/FreedomOrbit.svelte";
  import FreedomGrid from "./components/FreedomGrid.svelte";
  import SimDemoGrid from "./components/SimDemoGrid.svelte";
  import SimulationCenter from "./components/SimulationCenter.svelte";
  import PlanetNav, { type Destination } from "./components/PlanetNav.svelte";
  import Settings from "./components/Settings.svelte";

  let { onNavigate }: { onNavigate: (tab: string) => void } = $props();
  let showNav = $state(false);
  export function openNavigation() { showNav = true; }
  let showSettings = $state(false);
  function choose(target: Destination) {
    showNav = false;
    switch (target) {
      case "expense": showExpense = true; break;
      case "income": showIncome = true; break;
      case "data": showData = true; break;
      case "simulate": showCenter = true; break;
      case "settings": showSettings = true; break;
      default: onNavigate(target);
    }
  }

  const now = new Date();
  // 响应式:store 变(导入/记账/删除)→ vm 及所有派生量自动重算
  const vm = $derived(deriveDashboard(store, now));

  const investments = $derived(portfolio(store.assets.assetItems));
  const investmentDays = $derived(dayImpact(vm,investments.change));
  let showPortfolio = $state(false);
  let editPosition = $state<{id:string|null}|null>(null);
  let showData = $state(false);
  let cashInput = $state<number | undefined>();
  let showBalance = $state(false);
  const isEmpty = $derived(!store.expenses.length && !store.incomes.length &&
    !store.assets.assetItems.length && !store.assets.liabilityItems.length && !store.passiveSources.length &&
    vm.needsBalance && !vm.netWorth);

  // ── 录入 sheet:金额/分类/备注/日期表单已抽到共享 TxSheet 组件 ──
  type TxValues = { amount: number; name: string; note: string; dateTime: Date };

  // 记支出 / 记收入 开关
  let showExpense = $state(false);
  let showIncome = $state(false);

  // ── 记完顶部弹 + 撤销 ──
  type Toast = { id: string; kind: "expense" | "income"; label: string };
  let toast = $state<Toast | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const yuanAmt = (n: number) => "¥" + n.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
  function showToast(t: Toast) {
    if (toastTimer) clearTimeout(toastTimer);
    toast = t;
    toastTimer = setTimeout(() => (toast = null), 4000);
  }
  function undoLast() {
    if (toast) deleteTransaction(toast.id, toast.kind);
    if (toastTimer) clearTimeout(toastTimer);
    toast = null;
  }

  function submitExpense(v: TxValues) {
    const id = addExpense(v.amount, v.name, v.note, v.dateTime, v.dateTime);
    if (!id) return;
    showToast({ id, kind: "expense", label: `${v.name} −${yuanAmt(v.amount)}` });
    showExpense = false;
  }
  function submitIncome(v: TxValues) {
    const id = addIncome(v.amount, v.name, false, v.note, v.dateTime, v.dateTime);
    if (!id) return;
    showToast({ id, kind: "income", label: `${v.name} +${yuanAmt(v.amount)}` });
    showIncome = false;
  }

  // 桌面图标长按快捷方式 → 打开对应记账 Sheet
  $effect(() => {
    if (quickAdd.action) showNav = false;
    if (quickAdd.action === "expense") {
      showExpense = true;
      quickAdd.action = null;
    } else if (quickAdd.action === "income") {
      showIncome = true;
      quickAdd.action = null;
    }
  });

  // 模拟一笔(只预览,不写账本 — 对齐 iOS SimulateSheet)
  let showCenter = $state(false);
  let showSim = $state(false);
  // 自由天数科普弹窗
  let showExplain = $state(false);
  let simMode = $state<"expense" | "income">("expense");
  let simAmount = $state<number | null>(null);
  const simValid = $derived((simAmount ?? 0) > 0);

  // 一次模拟的完整结果(KILL/GAIN 表 + 格子推演共用一份,保证数字一致)
  const simOut = $derived(
    simOutcome({
      lockedAssets: vm.lockedAssets,
      liabilities: vm.liabilities,
      cash: vm.cash,
      totalExpenses: vm.totalExpenses,
      trackDays: vm.trackDays,
      dailyPassive: vm.dailyPassive,
      amount: simAmount ?? 0,
      mode: simMode,
    })
  );

  // 金额格式化(千分位 + 指定精度,对齐 iOS formatYuan)
  const yuan = (v: number, p = 0) =>
    "¥" + new Intl.NumberFormat("en-US", { minimumFractionDigits: p, maximumFractionDigits: p }).format(v);

  // 戴维斯三杀 / 自由增长 影响行(对齐 iOS expensePreview / incomePreview)
  type KillRow = { label: string; from: string; to: string; delta: string };
  const killRows = $derived.by<KillRow[]>(() => {
    const o = simOut;
    const amt = simAmount ?? 0;
    const change = wholeDayDelta(o.currentFreedom, o.newFreedom);
    const delta = change == null ? "—" : (change > 0 ? "+" : "") + change + " 天";
    if (simMode === "expense") {
      return [
        { label: "净值", from: yuan(o.currentNW, 2), to: yuan(o.newNW, 2), delta: "−" + yuan(amt, 2) },
        {
          label: "日均",
          from: yuan(o.currentAvg, 2),
          to: yuan(o.newAvg, 2),
          delta: "+" + yuan(o.newAvg - o.currentAvg, 2),
        },
        {
          label: "自由天数",
          from: formatSimDays(o.currentFreedom),
          to: formatSimDays(o.newFreedom),
          delta,
        },
      ];
    }
    return [
      { label: "净值", from: yuan(o.currentNW, 2), to: yuan(o.newNW, 2), delta: "+" + yuan(amt, 2) },
      {
        label: "自由天数",
        from: formatSimDays(o.currentFreedom),
        to: formatSimDays(o.newFreedom),
        delta,
      },
    ];
  });

  // 格子推演:锁定"当前态"档位渲染两态(对齐 iOS gridDemoCard)
  const simGridUnit = $derived(gridUnitFor(simOut.currentFreedom));
  const simOldCount = $derived(cellCountFor(simOut.currentFreedom, simGridUnit));
  const simNewCount = $derived(cellCountFor(simOut.newFreedom, simGridUnit));
  const simOldBlue = $derived(blueCellsFor(simOldCount, simOut.lockedAssets, simOut.currentNW));
  const simNewBlue = $derived(blueCellsFor(simNewCount, simOut.lockedAssets, simOut.newNW));
  const simCellDelta = $derived(Math.abs(simNewCount - simOldCount));
  const simGridUnitLabel = $derived(GRID_UNIT_META[simGridUnit].label);

  // 演示三态(idle/playing/done)+ 触发
  let demoPhase = $state<"idle" | "playing" | "done">("idle");
  let autoPlayTimer: ReturnType<typeof setTimeout> | undefined;
  // 金额或模式一变 → 回到静止态;停止输入 ~450ms 后自动播一次(有可播的格差时)
  $effect(() => {
    void simAmount;
    void simMode;
    demoPhase = "idle";
    if (autoPlayTimer) clearTimeout(autoPlayTimer);
    if (simValid && simCellDelta > 0) {
      autoPlayTimer = setTimeout(() => {
        if (demoPhase === "idle") playDemo();
      }, 450);
    }
  });
  function playDemo() {
    demoPhase = "playing";
    const total = simDemoTiming(simCellDelta, simMode === "income").total;
    setTimeout(() => {
      if (demoPhase === "playing") demoPhase = "done";
    }, (total + 0.05) * 1000);
  }
  const demoBtnLabel = $derived(
    demoPhase === "playing"
      ? "推演中…"
      : demoPhase === "done"
        ? "重播"
        : simMode === "expense"
          ? "演示这笔熄灭哪几格"
          : "演示这笔点亮哪几格"
  );

  function resetSim() {
    simMode = "expense";
    simAmount = null;
    demoPhase = "idle";
  }

  const unitLabel = $derived(freedomUnitLabel(vm.unit));
  // 网格用它自己的档位(∞ 态 hero 单位=天,但网格档位=年,标签须跟网格走)
  const gridUnitLabel = $derived(freedomUnitLabel(vm.grid.unit));
  const isInf = $derived(!Number.isFinite(vm.freedomDays));
  const weeks = $derived(Math.max(0, vm.history.length - 1));

  function fmtDeplete(d: Date | null): string {
    if (!d) return "";
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  }

  const dailyStr = $derived(vm.dailyBurn.toFixed(1));
  const passiveStr = $derived(`${Math.round(vm.passiveRatio * 100)}%`);

  // ── 今日 vs 日均(移植 iOS todaySection)──
  const todaySpending = $derived.by(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const end = start + 86400000;
    let sum = 0;
    for (const e of store.expenses) {
      const t = e.date.getTime();
      if (t >= start && t < end) sum += e.amount;
    }
    return sum;
  });
  const goalRemaining = $derived(settings.spendingGoal ? monthlyReview(store.expenses, settings.spendingGoal, now).remaining : null);
  const todayPct = $derived(vm.dailyBurn > 0 ? Math.max(0.04, Math.min(1, todaySpending / vm.dailyBurn)) : 0);
  const todayDeltaText = $derived.by(() => {
    if (vm.dailyBurn === 0) return "等待日均数据,先记几笔";
    if (todaySpending === 0) return "今日尚未消费 👍";
    const diffPct = Math.round(Math.abs(1 - todaySpending / vm.dailyBurn) * 100);
    if (diffPct === 0) return "今日支出与日均基本持平";
    if (todaySpending > vm.dailyBurn) {
      return `高于日均 ${diffPct}% · 多花 ¥${(todaySpending - vm.dailyBurn).toFixed(1)}`;
    }
    return `低于日均 ${diffPct}% · 节省 ¥${(vm.dailyBurn - todaySpending).toFixed(1)}`;
  });
  const todayUnder = $derived(vm.dailyBurn > 0 && todaySpending <= vm.dailyBurn);

  // ── 财务状态:求生 / 临界 ──
  const isSurvival = $derived(vm.state === "survival");
  const orbitSky = $derived(settings.dashboardSky === "orbit");
  // 余额尚未确认时不把临时现金数额画成自由天数。
  const orbitGrid = $derived(vm.ready ? vm.grid : { ...vm.grid, count:0, blueDays:0, yellowDays:0 });
  const isWarning = $derived(vm.state === "warning");
  // 回正进度 = 手上的钱(资产+现金)覆盖负债的比例;补满即净值回正、脱离求生。
  // 用"覆盖率"而非"缺口÷一个月净烧"—— 后者在负债很大时永远接近 0、记收入/加资产都推不动;
  // 覆盖率则对 记收入(现金↑)/ 加资产 / 还债(负债↓)都即时响应,不受负债绝对值大小影响。
  const recoverPct = $derived.by(() => {
    const gross = Math.max(0, vm.lockedAssets) + Math.max(0, vm.cash);
    const denom = gross + vm.shortfall; // 求生态下 = 负债总额(gross + (负债−gross))
    return denom > 0 ? Math.min(1, gross / denom) : 1;
  });

  // ── 仪表盘布局:hero 固定,下方 grid/stats/actions/today 可重排 ──
  const KNOWN_BLOCKS = ["grid", "stats", "actions", "today"];
  function normalizeOrder(o: string[]): string[] {
    const seen = new Set<string>();
    const res = o.filter((x) => KNOWN_BLOCKS.includes(x) && !seen.has(x) && (seen.add(x), true));
    for (const k of KNOWN_BLOCKS) if (!res.includes(k)) res.push(k);
    return res;
  }
  const order = $derived(normalizeOrder(settings.dashboardOrder ?? []));
  let editLayout = $state(false);

  function moveBlock(id: string, dir: -1 | 1) {
    const o = [...order];
    const i = o.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    settings.dashboardOrder = o;
  }

  const LAYOUT_PRESETS = [
    { id: "default", label: "网格优先", order: ["grid", "stats", "actions", "today"] },
    { id: "data", label: "数据优先", order: ["stats", "grid", "today", "actions"] },
    { id: "quick", label: "记账优先 · 默认", order: ["actions", "grid", "stats", "today"] },
  ];
  function applyPreset(o: string[]) {
    settings.dashboardOrder = [...o];
  }
  const activePreset = $derived(LAYOUT_PRESETS.find((p) => p.order.join() === order.join())?.id ?? "");

  // 长按进入编辑态(移动/滚动会取消)
  let lpTimer: ReturnType<typeof setTimeout> | undefined;
  function lpDown() {
    if (editLayout) return;
    lpTimer = setTimeout(() => (editLayout = true), 550);
  }
  function lpCancel() {
    if (lpTimer) clearTimeout(lpTimer);
    lpTimer = undefined;
  }
</script>

{#snippet standalonePlanet()}
  {#if settings.dashboardSky === "orbit"}
    <button class="standalone-planet" aria-haspopup="dialog" onclick={() => (showNav = true)}>
      <FreedomOrbit grid={orbitGrid} days={vm.freedomDays} />
      <span>轻点星球打开导航</span>
    </button>
  {/if}
{/snippet}

<div class="dash" class:navigating={showNav}>
  <header class="page-head"><h1>自由仪表盘</h1></header>
  {#if toast}
    <div class="rec-toast" class:income={toast.kind === "income"} role="status">
      <svg viewBox="0 0 24 24" class="rt-ic"><path d="M5 13l4 4L19 7" /></svg>
      <span class="rt-msg">已记一笔 · {toast.label}</span>
      <button class="rt-undo" onclick={undoLast}>撤销</button>
    </div>
  {/if}
  {#if settings.spendingGoal && goalRemaining != null}
    <p class="onboard-hint">{settings.spendingGoal.category} · 本月{goalRemaining >= 0 ? "还可花" : "已超出"} {yuanAmt(Math.abs(goalRemaining))}</p>
  {/if}
  {#if isEmpty}
    <!-- ───── 空态引导(无数据时,替代 hero / grid / stats)───── -->
    <section class="vault-card onboard" class:planet={orbitSky}>
      {@render standalonePlanet()}
      <h2 class="onboard-title">记下<span class="accent">第一笔</span>，点亮你的自由</h2>
      <p class="onboard-sub">先记一笔，余额稍后再填。</p>
      <div class="onboard-actions">
        <button class="vbtn flame" onclick={() => (showExpense = true)}>− 记支出</button>
        <button class="vbtn sky" onclick={() => (showIncome = true)}>+ 记收入</button>
      </div>
      <button class="vbtn ghost" onclick={() => (showData = true)}>导入账单或恢复备份</button>
    </section>
  {:else if !vm.ready}
    <section class="vault-card ledger-summary" class:planet={orbitSky}>
      {@render standalonePlanet()}
      <span class="kicker">今日支出</span>
      <h2 class="num">{yuanAmt(todaySpending)}</h2>
      <p>已记 {store.expenses.length + store.incomes.length} 笔 · {vm.needsExpense ? "还没有支出记录" : "日均支出 " + yuanAmt(vm.dailyBurn)}</p>
    </section>
    <div class="act-pair">
      <button class="vbtn flame" onclick={() => (showExpense = true)}>− 记支出</button>
      <button class="vbtn sky" onclick={() => (showIncome = true)}>+ 记收入</button>
    </div>
    {#if vm.needsBalance}
      <button class="balance-link" onclick={() => (showBalance = true)}>设置余额，查看自由天数 ›</button>
    {:else}
      <p class="onboard-hint">当前净值 {yuanAmt(vm.netWorth)} · 记下日常支出后开始估算自由天数</p>
    {/if}
  {:else}

  <!-- ───── Hero ───── -->
  <section class="vault-card hero glow" class:planet={orbitSky} class:still={settings.dashboardSky === "still"}>
    <button class="hero-help" onclick={() => (showExplain = true)} aria-label="自由天数怎么算">?</button>
    {#if settings.dashboardSky === "meteors"}
      <div class="meteors" aria-hidden="true">
        <span class="meteor" style="top:8%; left:14%; animation-duration:3.4s; animation-delay:0s"></span>
        <span class="meteor" style="top:2%; left:46%; animation-duration:4.6s; animation-delay:1.1s"></span>
        <span class="meteor" style="top:20%; left:30%; animation-duration:3.0s; animation-delay:2.3s"></span>
        <span class="meteor" style="top:-4%; left:66%; animation-duration:5.2s; animation-delay:0.7s"></span>
        <span class="meteor" style="top:14%; left:80%; animation-duration:3.8s; animation-delay:3.1s"></span>
      </div>
    {/if}
    <!-- 星点夜空层(纯 CSS,深浅双主题;轻微闪烁) -->
    <div class="stars" aria-hidden="true">
      <span class="star s2" style="top:10%; left:6%; animation-duration:4.2s; animation-delay:0.0s"></span>
      <span class="star" style="top:22%; left:12%; animation-duration:5.1s; animation-delay:1.3s"></span>
      <span class="star s1" style="top:40%; left:8%; animation-duration:3.8s; animation-delay:2.6s"></span>
      <span class="star" style="top:64%; left:14%; animation-duration:5.6s; animation-delay:0.9s"></span>
      <span class="star s1" style="top:80%; left:9%; animation-duration:4.7s; animation-delay:3.4s"></span>
      <span class="star" style="top:16%; left:24%; animation-duration:4.0s; animation-delay:2.0s"></span>
      <span class="star s2" style="top:48%; left:26%; animation-duration:5.3s; animation-delay:0.4s"></span>
      <span class="star s1" style="top:74%; left:30%; animation-duration:4.5s; animation-delay:1.8s"></span>
      <span class="star" style="top:6%; left:40%; animation-duration:5.0s; animation-delay:3.0s"></span>
      <span class="star s1" style="top:34%; left:44%; animation-duration:3.6s; animation-delay:1.1s"></span>
      <span class="star" style="top:88%; left:46%; animation-duration:5.8s; animation-delay:2.4s"></span>
      <span class="star s2" style="top:12%; left:58%; animation-duration:4.4s; animation-delay:0.6s"></span>
      <span class="star" style="top:52%; left:60%; animation-duration:5.2s; animation-delay:3.3s"></span>
      <span class="star s1" style="top:78%; left:64%; animation-duration:4.1s; animation-delay:1.5s"></span>
      <span class="star" style="top:26%; left:72%; animation-duration:5.5s; animation-delay:2.7s"></span>
      <span class="star s2" style="top:60%; left:76%; animation-duration:3.9s; animation-delay:0.2s"></span>
      <span class="star s1" style="top:8%; left:86%; animation-duration:4.8s; animation-delay:2.1s"></span>
      <span class="star" style="top:40%; left:90%; animation-duration:5.4s; animation-delay:1.0s"></span>
      <span class="star s1" style="top:70%; left:92%; animation-duration:4.3s; animation-delay:3.6s"></span>
      <span class="star s2" style="top:90%; left:84%; animation-duration:5.0s; animation-delay:0.8s"></span>
    </div>
    {#snippet orbit()}
      {#if orbitSky}
        <button class="planet-seat" aria-label="点财富星球打开导航" aria-haspopup="dialog" onclick={() => (showNav = true)}>
          <FreedomOrbit grid={vm.grid} days={vm.freedomDays} move={investments.change} revision={market.pulse} />
        </button>
      {/if}
    {/snippet}
    <div class="hero-main">
      <div class="hero-title">自由天数 <span>按 {vm.trackDays} 天记录估算</span></div>
      {#if isInf}
        <div class="hero-number num inf">{vm.freedomDaysDisplay}{@render orbit()}</div>
        <p class="hero-sub">你已<span class="accent">财富</span>自由</p>
        <p class="hero-caption moss">被动收入已覆盖日常支出</p>
      {:else}
        <div class="hero-number num" class:long={vm.freedomDaysDisplay.length >= 4} class:extended={vm.freedomDaysDisplay.length >= 5}>{vm.freedomDaysDisplay}{@render orbit()}</div>
        {#if vm.freedomDays < 1}
          <p class="hero-sub">可用的完整<span class="accent">自由天数</span></p>
        {:else}
          <p class="hero-sub">你的<span class="accent">自由</span>还能撑这么多{vm.unit === "month" ? "个月" : unitLabel}</p>
        {/if}
        {#if isSurvival || isWarning}
          <button class="health-alert" onclick={() => onNavigate("assets")}>
            {isSurvival ? (vm.shortfall > 0 ? "净值缺口 " + yuan(vm.shortfall, 2) : "净值为零") : "剩余不足" + (vm.freedomDays < 1 ? " 1 天" : "两周")} · 核对资产 ›
          </button>
        {:else if vm.depleteDate}
          <p class="hero-caption">约 {fmtDeplete(vm.depleteDate)} 见底</p>
        {/if}
      {/if}
      {#if investments.positions.length}
        <button class="market-link" class:loss={investments.change<0} onclick={()=>showPortfolio=true}>
          <span>{market.message ? "较昨收 · 缓存" : "较昨收"} {signed(investments.change)}</span>
          <strong>{investmentDays==null ? "持仓详情" : "自由 "+impactText(investmentDays)} ›</strong>
        </button>
      {/if}
    </div>

    {#if !isSurvival}
      <div class="hero-side">
        {#if vm.delta}
          {@const up = vm.delta.delta >= 0}
          <div class="trend" class:up class:down={!up}>
            <span class="tri">{up ? "▲" : "▼"}</span>
            <span class="num">{up ? "+" : ""}{vm.delta.delta} 天 · {weeks} 周</span>
          </div>
        {/if}
        {#if vm.history.length >= 3}
          <div class="spark-block">
            <div class="spark-cap">
              <span>近 {weeks} 周的自由天数</span>
              {#if vm.delta}<span class="num">{vm.delta.start} → {vm.delta.end}</span>{/if}
            </div>
            <Sparkline values={vm.history.map((h) => h.freedomDays)} height={56} />
          </div>
        {/if}
      </div>
    {/if}
  </section>

  {#if editLayout}
    <div class="layout-bar">
      <div class="layout-bar-top">
        <span class="layout-bar-title">调整布局</span>
        <button class="layout-done" onclick={() => (editLayout = false)}>完成</button>
      </div>
      <div class="layout-presets">
        <span class="lp-label">预设</span>
        {#each LAYOUT_PRESETS as p (p.id)}
          <button class="lp-chip" class:on={activePreset === p.id} onclick={() => applyPreset(p.order)}>{p.label}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#each order as id (id)}
    <div
      role="group"
      class="dblock"
      class:editing={editLayout}
      onpointerdown={id !== "actions" ? lpDown : undefined}
      onpointerup={lpCancel}
      onpointermove={lpCancel}
      onpointercancel={lpCancel}
    >
      {#if editLayout}
        <div class="dblock-handles">
          <button class="dbh" aria-label="上移" disabled={order[0] === id} onclick={() => moveBlock(id, -1)}>↑</button>
          <button class="dbh" aria-label="下移" disabled={order[order.length - 1] === id} onclick={() => moveBlock(id, 1)}>↓</button>
        </div>
      {/if}

      {#if id === "grid"}
        {#if isSurvival}
          {#if vm.liabilities > 0 || vm.cash < 0}
            <section class="vault-card recover-card">
              <div class="card-head">
                <span class="kicker">负债覆盖率 {Math.round(recoverPct * 100)}%</span>
              </div>
              <div class="recover-bar">
                <div class="recover-fill" style="width:{Math.round(recoverPct * 100)}%"></div>
              </div>
            </section>
          {/if}
        {:else}
          <!-- ───── Freedom Grid ───── -->
          <section class="vault-card">
            <div class="card-head">
              <span class="kicker">自由网格</span>
              <span class="muted num">{vm.grid.count} 格{vm.grid.isOverflow ? " · 已满格" : vm.grid.unit === "year" ? " · 仅显示整年" : ""}</span>
            </div>
            <div class="grid-wrap">
              <FreedomGrid grid={vm.grid} />
            </div>
            <div class="legend">
              <span class="lg"><i class="dot gold"></i>资产</span>
              <span class="lg"><i class="dot blue"></i>现金</span>
              <span class="muted spacer">每格代表 1 {gridUnitLabel}</span>
            </div>
          </section>
        {/if}
      {:else if id === "stats"}
        <!-- ───── Stats ───── -->
        <section class="stats">
          <div class="vault-card stat">
            <div class="stat-num num">{dailyStr}</div>
            <hr class="hairline soft" />
            <span class="stat-sub">日均支出（元）</span>
          </div>
          <div class="vault-card stat">
            <div class="stat-num num">{passiveStr}</div>
            <hr class="hairline soft" />
            <span class="stat-sub">被动覆盖</span>
          </div>
          <div class="vault-card stat">
            <div class="stat-num num">{vm.trackDays}</div>
            <hr class="hairline soft" />
            <span class="stat-sub">记账天数</span>
          </div>
        </section>
      {:else if id === "actions"}
        <!-- ───── Actions:记支出/记收入 一行 + 模拟一笔 单独一行(对齐 iOS)───── -->
        <section class="actions">
          <div class="act-pair">
            <button class="vbtn flame" onclick={() => (showExpense = true)}>− 记支出</button>
            <button class="vbtn sky" onclick={() => (showIncome = true)}>+ 记收入</button>
          </div>
          <button class="vbtn ghost act-sim" onclick={() => (showCenter = true)}>模拟中心 ›</button>
        </section>
      {:else if id === "today"}
        <!-- ───── 今日 vs 日均(移植 iOS)───── -->
        <section class="vault-card today" class:under={todayUnder}>
          <div class="today-row">
            <div class="today-side">
              <div class="today-num num">¥{todaySpending.toFixed(1)}</div>
              <span class="kicker">今日支出</span>
            </div>
            <div class="today-bar">
              <div class="today-fill" style="width:{Math.round(todayPct * 100)}%"></div>
              <div class="today-mark" style="left:{Math.round(todayPct * 100)}%"></div>
            </div>
            <div class="today-side right">
              <div class="today-num num muted">¥{vm.dailyBurn.toFixed(1)}</div>
              <span class="kicker">日均支出</span>
            </div>
          </div>
          <p class="today-delta" class:good={todayUnder && todaySpending > 0}>{todayDeltaText}</p>
        </section>
      {/if}
    </div>
  {/each}

  {#if !editLayout}
    <button class="layout-edit-btn" onclick={() => (editLayout = true)}>⇅ 调整布局</button>
  {/if}
  {/if}
</div>

{#if showPortfolio}
  <Sheet open title="投资对自由时间的影响" onClose={()=>showPortfolio=false}>
    <PortfolioPanel edit={id=>editPosition={id}} />
  </Sheet>
  {#if editPosition}<HoldingEditor id={editPosition.id} onClose={()=>editPosition=null}/>{/if}
{/if}
{#if showNav}
  <PlanetNav grid={orbitGrid} days={vm.freedomDays} still={settings.dashboardSky === "still"}
    onChoose={choose} onClose={() => (showNav = false)} />
{/if}
{#if showSettings}
  <Settings open onClose={() => (showSettings = false)} />
{/if}

<Sheet open={showBalance} title="设置当前余额" onClose={() => (showBalance = false)}>
  <label class="fg-label" for="remaining">当前现金余额（元）</label>
  <input class="fg-input num" id="remaining" type="number" min="0" step="0.01" inputmode="decimal" placeholder="填收支后的余额，可填 0" bind:value={cashInput} />
  <p class="onboard-hint">按当前余额校准，刚记的收支不会重复计算。以后记账会自动更新余额。</p>
  <button class="fg-btn" disabled={cashInput == null || !Number.isFinite(cashInput) || cashInput < 0}
    onclick={() => { if (cashInput != null && updateBucket("cash", cashInput)) { cashInput = undefined; toast = null; showBalance = false; } }}>确认余额</button>
</Sheet>

<Sheet open={showData} title="数据 · 备份与导入" wide onClose={() => (showData = false)}>
  <DataTools />
</Sheet>

<!-- ───── 记支出 / 记收入 sheet(共享 TxSheet)───── -->
<TxSheet open={showExpense} kind="expense" onClose={() => (showExpense = false)} onSubmit={submitExpense} />
<TxSheet open={showIncome} kind="income" onClose={() => (showIncome = false)} onSubmit={submitIncome} />

<!-- ───── 自由天数科普 sheet ───── -->
<Sheet open={showExplain} title="自由天数怎么算" onClose={() => (showExplain = false)}>
  {#if orbitSky}
    <p class="ex-lead">星环外圈与下方网格一一对应，金点代表资产，蓝点代表现金。{isInf ? "被动收入已覆盖支出，因此以满环显示。" : "每个光点代表 1 " + gridUnitLabel + "。"}</p>
  {/if}
  <p class="ex-lead">「自由天数」= 如果从今天起没有工资等主动收入，按当前净值、已记日均消费和预计被动收入，还能维持多少天。数字越大,你离「不为钱工作」越近。</p>
  <div class="ex-formula">
    <span class="ex-f-line">自由天数 = 净值 ÷ (日均消费 − 日均被动收入)</span>
  </div>
  <div class="ex-nums">
    <div class="ex-num"><span class="ex-k">净值</span><span class="ex-v num">{yuan(vm.netWorth)}</span></div>
    <div class="ex-num"><span class="ex-k">日均消费</span><span class="ex-v num">{yuan(vm.dailyBurn, 1)}</span></div>
    <div class="ex-num"><span class="ex-k">日均被动</span><span class="ex-v num">{yuan(vm.dailyPassive, 1)}</span></div>
    <div class="ex-num hl"><span class="ex-k">= 自由天数</span><span class="ex-v num">{isInf ? "∞" : `${Math.floor(vm.freedomDays).toLocaleString("en-US")} 天`}{#if !isInf && vm.unit !== "day"} · ≈ {vm.freedomDaysDisplay} {unitLabel}{/if}</span></div>
  </div>
  <p class="ex-levers-t">三个能拉长它的杠杆</p>
  <ul class="ex-levers">
    <li><b>多攒净值</b> — 每存下一笔,跑道就更长。</li>
    <li><b>压低日均</b> — 少花一点,自由天数立刻变多(试试「模拟中心」)。</li>
    <li><b>加被动收入</b> — 房租/分红/利息覆盖日常,被动追平消费时即「财富自由 ∞」。</li>
  </ul>
</Sheet>

{#if showCenter}
  <SimulationCenter onClose={() => showCenter = false} onTransaction={() => showSim = true} />
{/if}
<!-- ───── 模拟一笔 sheet(只预览,不写账本)───── -->
<Sheet
  open={showSim}
  title="单笔收支"
  wide
  onClose={() => {
    showSim = false;
    resetSim();
  }}
>
  <div class="fg-field">
    <span class="fg-label">类型</span>
    <div class="fg-seg">
      <button class:on={simMode === "expense"} onclick={() => (simMode = "expense")}>模拟支出</button>
      <button class:on={simMode === "income"} onclick={() => (simMode = "income")}>模拟收入</button>
    </div>
  </div>
  <div class="fg-field">
    <label class="fg-label" for="sim-amount">{simMode === "expense" ? "假设花掉 (元)" : "假设收入 (元)"}</label>
    <input
      id="sim-amount"
      class="fg-input fg-amount"
      type="number"
      min="0"
      step="0.01"
      inputmode="decimal"
      placeholder="¥ 0.00"
      bind:value={simAmount}
    />
  </div>

  {#if simValid}
    <!-- 戴维斯三杀 / 自由增长 预览 -->
    <div class="sim-card" class:income={simMode === "income"}>
      <span class="kicker">{simMode === "expense" ? "支出影响" : "收入影响"}</span>
      <div class="kill-rows">
        {#each killRows as r (r.label)}
          <div class="kill-row">
            <span class="kicker">{r.label}</span>
            <div class="kill-body">
              <span class="kill-fromto num">{r.from} → {r.to}</span>
              <span class="kill-delta num">{r.delta}</span>
            </div>
          </div>
        {/each}
      </div>
    </div>

    <!-- 格子推演 -->
    <div class="sim-card">
      <div class="demo-head">
        <span class="kicker">格子推演</span>
        <span class="demo-range num">{simOldCount} → {simNewCount} {simGridUnitLabel}</span>
      </div>
      {#if simCellDelta === 0}
        <p class="demo-zero">
          {simMode === "expense"
            ? "不足一格 —— 还在当日预算内,这笔不削自由。"
            : "不足一格 —— 这笔还不够点亮一格自由。"}
        </p>
      {:else}
        <div class="demo-wrap">
          <SimDemoGrid
            unit={simGridUnit}
            oldCount={simOldCount}
            newCount={simNewCount}
            oldBlue={simOldBlue}
            newBlue={simNewBlue}
            phase={demoPhase}
          />
        </div>
        <div class="demo-cap">
          <span class="demo-dot" class:flame={simMode === "expense"}></span>
          {simMode === "expense"
            ? `熄灭 ${simCellDelta} 格 · 每格 1 ${simGridUnitLabel}自由`
            : `点亮 ${simCellDelta} 格 · 每格 1 ${simGridUnitLabel}自由`}
        </div>
        <button class="demo-btn" class:flame={simMode === "expense"} disabled={demoPhase === "playing"} onclick={playDemo}>
          {demoBtnLabel}
        </button>
      {/if}
    </div>
  {:else}
    <p class="sim-hint">输入金额 · 实时看决策影响</p>
  {/if}
</Sheet>

<style>
  .standalone-planet {
    position:relative;
    display:flex;
    justify-content:center;
    align-items:flex-end;
    width:100%;
    height:174px;
    margin:-10px 0 10px;
    background:none;
    padding:0;
    border:0;
    cursor:pointer;
    color:var(--sky-deep);
    font-size:13px;
  }
  .standalone-planet :global(.orbit) {right:50%;top:43%;transform:translate(50%,-50%) scale(1.06)}
  .standalone-planet span {position:relative}
  .hero .standalone-planet {z-index:1}
  .onboard,.ledger-summary {overflow:hidden}
  .ledger-summary {padding:24px}
  .ledger-summary h2 {margin:8px 0;font-size:40px;font-weight:500;overflow-wrap:anywhere}
  .ledger-summary p {color:var(--ink-muted);font-size:14px;margin:0}
  .balance-link {min-height:44px;background:none;border:0;color:var(--sky-deep);font-size:14px;cursor:pointer}
  .hero-help::after {content:"";position:absolute;inset:-9px}
  /* ── 记完顶部弹 toast ── */
  .rec-toast {
    position: fixed;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 82px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 200;
    display: flex;
    align-items: center;
    gap: var(--sp-sm);
    width: max-content;
    max-width: 92vw;
    padding: 10px 12px 10px 14px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--paper);
    box-shadow: 0 10px 30px color-mix(in srgb, #000 38%, transparent);
    animation: toastIn 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .rt-ic {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
    fill: none;
    stroke: var(--moss);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .rec-toast.income .rt-ic {
    stroke: var(--sky-deep);
  }
  .rt-msg {
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rt-undo {
    flex: 0 0 auto;
    border: 0;
    background: color-mix(in srgb, var(--paper) 18%, transparent);
    color: var(--paper);
    font-family: var(--font-rounded);
    font-size: 13px;
    font-weight: 600;
    padding: 5px 12px;
    border-radius: 999px;
    cursor: pointer;
  }
  .rt-undo:hover {
    background: color-mix(in srgb, var(--paper) 30%, transparent);
  }
  @keyframes toastIn {
    from {
      opacity: 0;
      transform: translateX(-50%) translateY(-12px);
    }
  }

  /* ── 录入:分类/来源选择器由 CatPicker 组件统一(样式在该组件内)── */

  .dash {
    display: flex;
    flex-direction: column;
    gap: var(--sp-lg);
    max-width: 1080px;
    margin: 0 auto;
  }

  .page-head h1 {font:300 28px "Alibaba PuHuiTi 2",var(--font-rounded);margin:0}
  .market-link {
    position:relative;display:flex;align-items:center;justify-content:space-between;gap:6px;
    min-height:44px;width:100%;margin-top:14px;border:1px solid var(--hairline-soft);
    padding:8px 12px;border-radius:15px;color:var(--moss);background:color-mix(in srgb,currentColor 7%,var(--paper));
    font:400 13px var(--font-rounded);cursor:pointer;flex-wrap:wrap;
  }
  .market-link strong {font-weight:500}
  .market-link.loss {color:var(--flame)}
  .hero-title {
    margin:0 0 6px;
    display:flex; align-items:center; flex-wrap:wrap;gap:10px;
    font:400 15px var(--font-rounded);
    letter-spacing:.045em;
  }
  .hero-title span,.ledger-summary .kicker {font:400 12px/1.5 var(--font-rounded);color:var(--ink-muted);letter-spacing:.02em}
  .hero-sub, .onboard-title {
    font-family: "Alibaba PuHuiTi 2", var(--font-rounded);
    font-weight: 200;
  }
  :global(:root[data-readable]) :is(.page-head h1,.hero-title, .hero-sub, .onboard-title) {
    font-family: var(--font-rounded);
    font-weight: 500;
  }
  /* ── Hero ── */
  .hero {
    display: grid;
    grid-template-columns: 1.1fr 1fr;
    gap: var(--sp-2xl);
    align-items: center;
    padding: var(--sp-2xl);
    position: relative;
    overflow: hidden;
  }
  .hero.glow::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 0;
    /* 中性轻暗角:四角朝卡片底色轻压,给景深;不带颜色,零油膜感 */
    background: radial-gradient(
      125% 95% at 50% 36%,
      transparent 55%,
      color-mix(in srgb, var(--paper) 50%, transparent) 100%
    );
  }
  .planet {
    background:
      radial-gradient(ellipse 48% 54% at 78% 21%,color-mix(in srgb,var(--sky) 15%,transparent),transparent),
      radial-gradient(ellipse 52% 45% at 64% 7%,color-mix(in srgb,#7465e3 11%,transparent),transparent),
      var(--mist);
  }
  :global(:root[data-theme="dark"]) .planet {
    background:
      radial-gradient(ellipse 52% 51% at 79% 22%,color-mix(in srgb,var(--sky) 16%,transparent),transparent),
      radial-gradient(ellipse 50% 45% at 62% 1%,#5548a52b,transparent),
      linear-gradient(156deg,#0c1422 0%,#10182a 56%,var(--mist) 91%);
  }
  .planet .hero-main {container-type:inline-size; min-width:0}
  .planet .hero-number {position:relative;font-size:min(100px,31cqw)}
  .planet .hero-number.long {font-size:min(86px,23cqw); line-height:1.3}
  .planet .hero-number.extended {font-size:min(66px,18cqw); line-height:1.65}
  .planet-seat {
    position:absolute;
    width:136px;
    height:104px;
    top:calc(50% - 52px);
    right:0;
    padding:0;
    border:0;
    border-radius:50%;
    background:transparent;
    cursor:pointer;
    transition:scale .18s;
  }
  .planet-seat:focus-visible {outline:2px solid var(--sky-deep)}
  @media (prefers-reduced-motion:no-preference) {
    .planet-seat:active {scale:.92}
  }
  .dash.navigating :global(.orbit *) {animation-play-state:paused}
  .planet .hero-sub, .planet .hero-side {position:relative}
  @container (max-width: 305px) {
    .planet-seat {transform:scale(.84); transform-origin:100% 50%}
  }
  @container (max-width: 260px) {
    .planet-seat {transform:scale(.67)}
  }
  @container (max-width: 210px) {
    .planet-seat {transform:scale(.52)}
  }
  .hero.still .stars, .hero.still .star, .hero.planet .stars, .hero.planet .star {
    animation:none;
  }
  .hero.still .star, .hero.planet .star {opacity:.45}
  /* ── 星点夜空层(深浅双主题 + 视差漂移 + 多档闪烁)── */
  .stars {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
    animation: star-drift 46s ease-in-out infinite alternate;
    will-change: transform;
  }
  @keyframes star-drift {
    from {
      transform: translate3d(0, 0, 0);
    }
    to {
      transform: translate3d(-9px, 6px, 0);
    }
  }
  .star {
    position: absolute;
    width: 1.5px;
    height: 1.5px;
    border-radius: 999px;
    /* 浅色:极淡蓝 + 微辉光,白底读作轻盈微光而非脏点 */
    background: color-mix(in srgb, var(--sky-deep) 60%, transparent);
    box-shadow: 0 0 2px color-mix(in srgb, var(--sky-deep) 35%, transparent);
    opacity: 0.5;
    animation-name: twinkle;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
    will-change: opacity, transform;
  }
  .star.s1 {
    width: 1px;
    height: 1px;
  }
  .star.s2 {
    width: 2px;
    height: 2px;
  }
  /* 每隔几颗给一颗更亮、脉冲更强的"亮星",打破单调 */
  .star:nth-child(4n) {
    animation-name: twinkle-bright;
    box-shadow: 0 0 5px color-mix(in srgb, var(--sky-deep) 55%, transparent);
  }
  :global(:root[data-theme="dark"]) .star {
    background: color-mix(in srgb, #fff 75%, var(--sky));
    box-shadow: 0 0 3px color-mix(in srgb, var(--sky) 55%, transparent);
  }
  :global(:root[data-theme="dark"]) .star:nth-child(4n) {
    box-shadow: 0 0 6px color-mix(in srgb, #fff 60%, var(--sky));
  }
  @keyframes twinkle {
    0%,
    100% {
      opacity: 0.22;
      transform: scale(0.82);
    }
    50% {
      opacity: 0.8;
      transform: scale(1.08);
    }
  }
  @keyframes twinkle-bright {
    0%,
    100% {
      opacity: 0.4;
      transform: scale(1);
    }
    45% {
      opacity: 1;
      transform: scale(1.45);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .stars {
      animation: none;
    }
    .star {
      animation: none;
      opacity: 0.5;
      transform: none;
    }
  }
  /* 流星层:深/浅双主题都显示(颜色随主题切换) */
  .meteors {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
  }
  .meteor {
    position: absolute;
    width: 92px;
    height: 1.5px;
    border-radius: 999px;
    /* 亮头在前端(右下,即运动方向),尾巴向后拖 —— 浅色用深蓝,白底可见 */
    background: linear-gradient(
      90deg,
      transparent 0%,
      transparent 52%,
      color-mix(in srgb, var(--sky-deep) 85%, transparent) 100%
    );
    opacity: 0;
    will-change: transform, opacity;
    animation-name: shoot;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  :global(:root[data-theme="dark"]) .meteor {
    background: linear-gradient(
      90deg,
      transparent 0%,
      transparent 52%,
      color-mix(in srgb, var(--sky) 92%, white) 100%
    );
  }
  @keyframes shoot {
    0% {
      opacity: 0;
      transform: translate(-60px, -38px) rotate(32deg);
    }
    12% {
      opacity: 0.85;
    }
    72% {
      opacity: 0.6;
    }
    100% {
      opacity: 0;
      transform: translate(320px, 200px) rotate(32deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .meteor {
      animation: none;
      opacity: 0;
    }
  }
  .hero-main {
    position: relative;
  }
  .hero-number {
    font-size: 132px;
    line-height: 1;
    font-weight: 100;
    letter-spacing: -0.04em;
    margin: var(--sp-sm) 0;
    color: var(--ink);
  }
  .hero-number.inf {
    color: var(--moss);
  }
  .hero-sub, .onboard-title {
    line-height: 1.55;
    letter-spacing: .055em;
    color: color-mix(in srgb, var(--ink) 78%, var(--ink-muted));
    margin: var(--sp-sm) 0 0;
  }
  .hero-sub {
    font-size: 20px;
  }
  .accent {
    color: var(--sky-deep);
  }
  .hero-caption {
    font-size: 13px;
    letter-spacing: .025em;
    line-height: 1.5;
    color: var(--ink-muted);
    margin: var(--sp-xs) 0 0;
  }
  .hero-caption.moss {
    color: var(--moss);
  }

  /* ── 求生 / 临界 hero ── */
  .health-alert { min-height:44px; color:var(--flame); font-size:13px; cursor:pointer; background:none; border:0; padding:0; }
  .recover-card {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
  }
  .recover-bar {
    height: 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--flame) 16%, transparent);
    overflow: hidden;
  }
  .recover-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--flame) 70%, #8a2c1c), var(--flame));
    transition: width 0.4s ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .recover-fill {
      transition: none;
    }
  }
  .hero-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--sp-lg);
    min-width: 0;
  }
  .trend {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: 12px;
    padding: 5px 11px;
    border-radius: 999px;
  }
  .trend .tri {
    font-size: 9px;
  }
  .trend.up {
    color: var(--sky-deep);
    background: color-mix(in srgb, var(--sky-deep) 12%, transparent);
  }
  .trend.down {
    color: var(--flame);
    background: color-mix(in srgb, var(--flame) 12%, transparent);
  }
  .spark-block {
    width: 100%;
    min-width: 0;
  }
  .spark-cap {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: var(--ink-faint);
    margin-bottom: var(--sp-sm);
  }
  .spark-cap .num {
    color: var(--ink);
  }

  /* ── card head / grid ── */
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: var(--sp-lg);
  }
  .muted {
    color: var(--ink-faint);
    font-size: 13px;
  }
  .grid-wrap {
    margin: var(--sp-sm) 0 var(--sp-lg);
  }
  .legend {
    display: flex;
    align-items: center;
    gap: var(--sp-lg);
    font-size: 13px;
    color: var(--ink-muted);
  }
  .legend .spacer {
    margin-left: auto;
  }
  .lg {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .dot {
    width: 11px;
    height: 11px;
    border-radius: 3px;
    display: inline-block;
  }
  .dot.gold {
    background: var(--income-gold);
  }
  .dot.blue {
    background: var(--asset-blue);
  }

  /* ── stats ── */
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-md);
  }
  .stat {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: var(--sp-md);
    min-width: 0;
  }
  .stat-num {
    font-size: 26px;
    font-weight: 200;
    line-height: 1;
    color: var(--ink);
    white-space: nowrap;
  }
  .stat hr {
    margin: 2px 0;
    width: 22px;
  }
  .stat-sub {
    font-size: 12px;
    color: var(--ink-muted);
  }

  /* ── actions ── */
  .actions {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
  }
  .act-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-md);
  }
  .act-sim {
    width: 100%;
  }

  /* ── 今日 vs 日均 ── */
  .today {
    padding: var(--sp-lg) var(--sp-xl);
  }
  .today-row {
    display: flex;
    align-items: center;
    gap: var(--sp-md);
  }
  .today-side {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 58px;
  }
  .today-side.right {
    align-items: flex-end;
  }
  .today-num {
    font-size: 22px;
    font-weight: 200;
    line-height: 1;
    color: var(--ink);
    white-space: nowrap;
  }
  .today-num.muted {
    color: var(--ink-muted);
  }
  .today-bar {
    position: relative;
    flex: 1;
    height: 10px;
    display: flex;
    align-items: center;
  }
  .today-bar::before {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    height: 2px;
    background: var(--mist2);
  }
  .today-fill {
    position: absolute;
    left: 0;
    height: 2px;
    background: var(--sky);
    transition: width 0.3s ease;
  }
  .today.under .today-fill {
    background: var(--moss);
  }
  .today-mark {
    position: absolute;
    width: 1.5px;
    height: 10px;
    background: var(--sky-deep);
    transform: translateX(-0.75px);
    transition: left 0.3s ease;
  }
  .today.under .today-mark {
    background: var(--moss);
  }
  .today-delta {
    margin: var(--sp-md) 0 0;
    text-align: center;
    font-size: 13px;
    color: var(--ink-muted);
  }
  .today-delta.good {
    color: var(--moss);
  }
  .vbtn {
    font-family: var(--font-rounded);
    font-size: 15px;
    padding: 14px 18px;
    border-radius: 999px;
    background: transparent;
    border: 1px solid var(--hairline);
    color: var(--ink);
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .vbtn:hover {
    background: var(--mist2);
  }
  .vbtn.flame {
    color: var(--flame);
    border-color: color-mix(in srgb, var(--flame) 55%, var(--hairline));
  }
  .vbtn.sky {
    color: var(--sky-deep);
    border-color: color-mix(in srgb, var(--sky-deep) 55%, var(--hairline));
  }
  .vbtn.ghost {
    color: var(--ink-muted);
  }

  /* ── 模拟 sheet ── */
  .sim-card {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
    background: var(--mist2);
    border: 1px solid var(--hairline);
    border-radius: 14px;
    padding: var(--sp-lg);
    margin-top: var(--sp-sm);
  }
  .kill-rows {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
  }
  .kill-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .kill-body {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--sp-md);
  }
  .kill-fromto {
    font-family: var(--font-mono);
    font-size: 14px;
    color: var(--ink);
  }
  .kill-delta {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 500;
    color: var(--flame);
    white-space: nowrap;
  }
  .sim-card.income .kill-delta {
    color: var(--sky-deep);
  }
  /* 格子推演 */
  .demo-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .demo-range {
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.04em;
    color: var(--ink-faint);
  }
  .demo-zero {
    font-size: 14px;
    color: var(--ink-muted);
    margin: var(--sp-xs) 0;
  }
  .demo-wrap {
    padding: var(--sp-xs) 0;
  }
  .demo-cap {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
    color: var(--ink-faint);
  }
  .demo-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--sky-deep);
    flex: 0 0 7px;
  }
  .demo-dot.flame {
    background: var(--flame);
  }
  .demo-btn {
    font-family: var(--font-rounded);
    font-size: 14px;
    padding: 11px 16px;
    border-radius: 999px;
    background: transparent;
    border: 1px solid color-mix(in srgb, var(--sky-deep) 55%, var(--hairline));
    color: var(--sky-deep);
    cursor: pointer;
    transition: background 0.15s ease, opacity 0.15s ease;
  }
  .demo-btn.flame {
    color: var(--flame);
    border-color: color-mix(in srgb, var(--flame) 55%, var(--hairline));
  }
  .demo-btn:hover:not(:disabled) {
    background: var(--mist);
  }
  .demo-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .sim-hint {
    text-align: center;
    font-size: 14px;
    color: var(--ink-muted);
    padding: var(--sp-xl) 0;
    margin: 0;
  }

  /* ── 空态引导 ── */
  .onboard {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--sp-md);
    padding: var(--sp-3xl) var(--sp-2xl);
  }
  .onboard-title {
    font-size: clamp(18px, 5.1vw, 22px);
  }
  .onboard-sub {
    font-size: 15px;
    line-height: 1.6;
    color: var(--ink-muted);
    max-width: 46ch;
    margin: 0;
  }
  .onboard-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-md);
    margin-top: var(--sp-sm);
  }
  .onboard-hint {
    font-size: 13px;
    color: var(--ink-faint);
    margin: var(--sp-sm) 0 0;
  }

  /* ── 自由天数 hero 帮助按钮 + 科普 sheet ── */
  .hero-help {
    position: absolute;
    top: 10px;
    right: 12px;
    z-index: 2;
    width: 26px;
    height: 26px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: color-mix(in srgb, var(--paper) 55%, transparent);
    color: var(--ink-faint);
    font-family: var(--font-rounded);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    transition: color 0.15s ease, border-color 0.15s ease;
  }
  .hero-help:hover {
    color: var(--ink);
    border-color: var(--ink-ghost);
  }
  .ex-lead {
    font-size: 15px;
    line-height: 1.65;
    color: var(--ink);
    margin: 0 0 var(--sp-lg);
  }
  .ex-formula {
    background: var(--mist2);
    border: 1px solid var(--hairline);
    border-radius: 12px;
    padding: 12px 14px;
    margin-bottom: var(--sp-lg);
  }
  .ex-f-line {
    font-size: 14px;
    color: var(--ink-muted);
  }
  .ex-nums {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: var(--sp-lg);
  }
  .ex-num {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 8px 0;
    border-bottom: 1px solid var(--hairline-soft);
  }
  .ex-num.hl {
    border-bottom: 0;
    margin-top: 2px;
  }
  .ex-k {
    font-size: 14px;
    color: var(--ink-muted);
  }
  .ex-num.hl .ex-k {
    color: var(--ink);
    font-weight: 600;
  }
  .ex-v {
    font-size: 15px;
    color: var(--ink);
  }
  .ex-num.hl .ex-v {
    font-size: 20px;
    color: var(--sky-deep);
    font-weight: 500;
  }
  .ex-levers-t {
    font-size: 13px;
    color: var(--ink-faint);
    margin: 0 0 var(--sp-sm);
  }
  .ex-levers {
    margin: 0;
    padding-left: 1.1em;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 14px;
    line-height: 1.55;
    color: var(--ink-muted);
  }
  .ex-levers b {
    color: var(--ink);
    font-weight: 600;
  }

  @media (max-width: 720px) {
    .hero {
      grid-template-columns: 1fr;
    }
    .hero-side {
      align-items: flex-start;
    }
    .hero-number {
      font-size: 100px;
    }
  }

  /* ── 布局编辑(拖动重排)── */
  .dblock {
    position: relative;
  }
  .dblock.editing {
    outline: 1.5px dashed color-mix(in srgb, var(--sky) 55%, transparent);
    outline-offset: 3px;
    border-radius: var(--radius-card);
    animation: dblock-wiggle 0.4s ease-in-out infinite alternate;
  }
  .dblock.editing > section {
    pointer-events: none;
  }
  @keyframes dblock-wiggle {
    from {
      transform: rotate(-0.35deg);
    }
    to {
      transform: rotate(0.35deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dblock.editing {
      animation: none;
    }
  }
  .dblock-handles {
    position: absolute;
    top: -10px;
    right: 8px;
    z-index: 3;
    display: flex;
    gap: 6px;
  }
  .dbh {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: 1px solid var(--sky);
    background: var(--mist);
    color: var(--sky-deep);
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    box-shadow: 0 4px 12px -4px color-mix(in srgb, #000 50%, transparent);
  }
  .dbh:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .layout-bar {
    display: flex;
    flex-direction: column;
    gap: var(--sp-md);
    padding: var(--sp-md) var(--sp-lg);
    border-radius: 14px;
    background: color-mix(in srgb, var(--sky) 10%, var(--mist2));
    border: 1px solid color-mix(in srgb, var(--sky) 30%, var(--hairline));
  }
  .layout-bar-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .layout-bar-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }
  .layout-done {
    border: 0;
    background: var(--sky-deep);
    color: #fff;
    font-family: var(--font-rounded);
    font-size: 13px;
    font-weight: 600;
    padding: 7px 16px;
    border-radius: 999px;
    cursor: pointer;
  }
  .layout-presets {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .lp-label {
    font-size: 12px;
    color: var(--ink-faint);
    margin-right: 2px;
  }
  .lp-chip {
    font-size: 13px;
    padding: 6px 13px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: var(--mist);
    color: var(--ink-muted);
    cursor: pointer;
  }
  .lp-chip.on {
    background: color-mix(in srgb, var(--sky) 18%, transparent);
    border-color: var(--sky);
    color: var(--sky-deep);
    font-weight: 600;
  }
  .layout-edit-btn {
    align-self: center;
    margin-top: var(--sp-xs);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: transparent;
    color: var(--ink-faint);
    font-family: var(--font-rounded);
    font-size: 13px;
    cursor: pointer;
    transition: color 0.15s ease, border-color 0.15s ease;
  }
  .layout-edit-btn:hover {
    color: var(--ink);
    border-color: var(--ink-ghost);
  }
</style>
