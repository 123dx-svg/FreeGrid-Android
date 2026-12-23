<script lang="ts">
  import { slide } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  const motion = () => ({duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260, easing:cubicOut});
  let sourcesOpen = $state(false);
  let dividendsOpen = $state(false);
  import { passiveReceipts } from "./dividends";
  import { deriveDashboard } from "./derive";
  import AssetAllocation from "./components/AssetAllocation.svelte";
  import { assetAllocation } from "./asset-allocation";
  import type { AssetItem } from "./models";
  import DividendNotice from "./components/DividendNotice.svelte";
  import HoldingEditor from "./components/HoldingEditor.svelte";
  import Sheet from "./components/Sheet.svelte";

  import CatSelect from "./components/CatSelect.svelte";
  import { ASSET_TYPES, LIABILITY_TYPES } from "./models";
  import { assetTypeColor, liabilityTypeColor } from "./categoryColors";
  import { convertToCny, cnyPerUnit, type AssetCurrency } from "./currency";
  import { fxState, refreshDailyFxRates } from "./fx.svelte";
  import { settings, type AssetSort } from "./settings.svelte";
  import { imeSafe } from "./ime";
  import {
    store,
    saveStatus,
    updateBucket,
    addPassiveSource,
    deletePassiveSource,
    addAssetItem,
    updateAssetItem,
    removeAssetItem,
    addLiabilityItem,
    updateLiabilityItem,
    removeLiabilityItem,
  } from "./store.svelte";

  const vm = $derived(deriveDashboard(store));
  let expanded = $state<"asset" | "liability" | null>(null);
  let showHelp = $state(false);
  const gross = $derived(vm.lockedAssets + Math.max(0, vm.cash));
  const owed = $derived(vm.liabilities + Math.max(0, -vm.cash));
  const bucketSize = $derived(Math.min(...[vm.lockedAssets,vm.cash,vm.liabilities].map(n=>moneyFont(n,18))));
  const scale = $derived(Math.max(gross, owed) || 1);
  const yuan = (n:number) => (n < 0 ? "−" : "") + "¥" + Math.abs(n).toLocaleString("zh-CN", {maximumFractionDigits:2});
  // 按金额字符串长度自适应字号,防大额(如 ¥12,345,678)溢出面板
  function moneyFont(v: number, base: number, extra = 0): number {
    const len = yuan(v).length + extra;
    if (len <= 8) return base;
    if (len <= 11) return Math.round(base * 0.78);
    if (len <= 14) return Math.round(base * 0.6);
    return Math.round(base * 0.5);
  }

  // 资产更新的时间和账本日期使用相同的本地时区。
  const updatedAgo = $derived(store.assets.updatedAt.toLocaleString("zh-CN", {
    year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit", hour12:false
  }));

  // 被动覆盖率(0% 时数字 ink、% inkMuted、caption "覆盖日常消费")
  const receipts = $derived(passiveReceipts(store.incomes));
  const passivePct = $derived(Math.round(vm.passiveRatio * 100));
  const passiveCovered = $derived(vm.passiveRatio >= 1);
  const passiveSources = $derived(store.passiveSources); // 空 → 渲染空态提示

  // ── 明细排序(金额↓ / 利率↓ / 类型),持久化在 settings ──
  const ASSET_ORDER = new Map(ASSET_TYPES.map((t, i) => [t, i]));
  const LIAB_ORDER = new Map(LIABILITY_TYPES.map((t, i) => [t, i]));
  function sortItems<T extends { type: string; amount: number; rate: number }>(items: T[], mode: AssetSort, order: Map<string, number>): T[] {
    const arr = [...items];
    if (mode === "rate") arr.sort((a, b) => (b.rate || 0) - (a.rate || 0) || b.amount - a.amount);
    else if (mode === "type") arr.sort((a, b) => (order.get(a.type) ?? 99) - (order.get(b.type) ?? 99) || b.amount - a.amount);
    else arr.sort((a, b) => b.amount - a.amount);
    return arr;
  }
  const SORT_CYCLE: AssetSort[] = ["amount", "rate", "type"];
  const assetSortLabel = $derived(settings.assetSort === "rate" ? "收益" : settings.assetSort === "type" ? "类型" : "金额");
  const liabSortLabel = $derived(settings.liabilitySort === "rate" ? "利率" : settings.liabilitySort === "type" ? "类型" : "金额");
  function cycleAssetSort() {
    settings.assetSort = SORT_CYCLE[(SORT_CYCLE.indexOf(settings.assetSort) + 1) % SORT_CYCLE.length];
  }
  function cycleLiabSort() {
    settings.liabilitySort = SORT_CYCLE[(SORT_CYCLE.indexOf(settings.liabilitySort) + 1) % SORT_CYCLE.length];
  }

  // ── 资产明细项(增/改共用一个 sheet;editId=null 为新增)──
  const assetItems = $derived(sortItems(store.assets.assetItems, settings.assetSort, ASSET_ORDER));
  const allocation = $derived(assetAllocation(assetItems, vm.cash));
  let selectedGroup = $state("");
  const group = $derived(allocation.slices.find(s=>s.key===selectedGroup));
  const assetTypeOpts = $derived(ASSET_TYPES.map((t) => ({ name: t, color: assetTypeColor(t) })));
  let holdingEditor = $state<{id:string|null;fromAssets?:boolean}|null>(null);
  let showAssetSheet = $state(false);
  let assetEditId = $state<string | null>(null);
  let assetType = $state<string>(ASSET_TYPES[0]);
  let assetCurrency = $state<AssetCurrency>("CNY");
  let assetName = $state("");
  const security = $derived(assetType === "股票" || assetType === "ETF");
  let assetAmount = $state("");
  let assetRate = $state("");
  const assetCurrencyRate = $derived(cnyPerUnit(assetCurrency, fxState.rates));
  const assetRmbPreview = $derived(convertToCny(Number(assetAmount), assetCurrency, fxState.rates));
  const assetValid = $derived.by(() => {
    const v = Number(assetAmount);
    return Number.isFinite(v) && v > 0 && assetCurrencyRate != null;
  });
  function setAssetCurrency(currency: AssetCurrency) {
    assetCurrency = currency;
    if (currency !== "CNY") void refreshDailyFxRates();
  }
  const foreignAmount = (amount: number, currency: AssetCurrency) =>
    `${currency === "HKD" ? "HK$" : "US$"}${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  let usingDraft = $state(false);
  function closeAsset() {
    if (!assetEditId && assetCurrency !== "CNY" && assetCurrencyRate == null && (assetAmount || assetName)) {
      settings.foreignDraft = {type:assetType, name:assetName, amount:assetAmount, rate:assetRate, currency:assetCurrency};
    }
    showAssetSheet = false;
  }
  function openAsset(id: string | null) {
    if (id && store.assets.assetItems.find(a => a.id === id)?.holding) {
      holdingEditor = {id};
      return;
    }
    assetEditId = id;
    usingDraft = !id && !!settings.foreignDraft;
    if (id) {
      const it = store.assets.assetItems.find((x) => x.id === id);
      assetType = it?.type ?? ASSET_TYPES[0];
      assetCurrency = it?.currency ?? "CNY";
      assetName = it?.name ?? "";
      assetAmount = it ? String(it.currencyAmount ?? it.amount) : "";
      assetRate = it && it.rate > 0 ? String(it.rate) : "";
      if (assetCurrency !== "CNY") void refreshDailyFxRates();
    } else if (settings.foreignDraft) {
      const draft = settings.foreignDraft;
      assetType = draft.type;
      assetName = draft.name;
      assetAmount = draft.amount;
      assetRate = draft.rate;
      setAssetCurrency(draft.currency);
    } else {
      assetType = ASSET_TYPES[0];
      assetCurrency = "CNY";
      assetName = "";
      assetAmount = "";
      assetRate = "";
    }
    showAssetSheet = true;
  }
  function chooseAssetType(type:string) {
    assetType=type;
    if ((type==="股票" || type==="ETF") && !assetEditId && !usingDraft && !assetName && !assetAmount && !assetRate) {
      showAssetSheet=false;
      holdingEditor={id:null,fromAssets:true};
    }
  }
  function manualValue(){
    holdingEditor=null;
    showAssetSheet=true;
  }
  function saveAsset() {
    if (!assetValid) return;
    const currencyAmount = Number(assetAmount);
    const amount = convertToCny(currencyAmount, assetCurrency, fxState.rates);
    if (amount == null) return;
    const rate = Number(assetRate) || 0;
    if (assetEditId) {
      updateAssetItem(assetEditId, { type: assetType, amount, name: assetName, rate, currency: assetCurrency, currencyAmount });
    } else {
      addAssetItem(assetType, amount, assetName, rate, assetCurrency, currencyAmount);
      if (usingDraft && !saveStatus.error) settings.foreignDraft = null;
    }
    if (!saveStatus.error) showAssetSheet = false;
  }
  function delAsset() {
    if (assetEditId) removeAssetItem(assetEditId);
    showAssetSheet = false;
  }

  // ── 负债明细项(含年化利率)──
  const liabilityItems = $derived(sortItems(store.assets.liabilityItems, settings.liabilitySort, LIAB_ORDER));
  const liabTypeOpts = $derived(LIABILITY_TYPES.map((t) => ({ name: t, color: liabilityTypeColor(t) })));
  let showLiabSheet = $state(false);
  let liabEditId = $state<string | null>(null);
  let liabType = $state<string>(LIABILITY_TYPES[0]);
  let liabAmount = $state("");
  let liabRate = $state("");
  const liabValid = $derived.by(() => {
    const v = Number(liabAmount);
    return Number.isFinite(v) && v > 0;
  });
  function openLiab(id: string | null) {
    liabEditId = id;
    if (id) {
      const it = store.assets.liabilityItems.find((x) => x.id === id);
      liabType = it?.type ?? LIABILITY_TYPES[0];
      liabAmount = it ? String(it.amount) : "";
      liabRate = it && it.rate > 0 ? String(it.rate) : "";
    } else {
      liabType = LIABILITY_TYPES[0];
      liabAmount = "";
      liabRate = "";
    }
    showLiabSheet = true;
  }
  function saveLiab() {
    if (!liabValid) return;
    const rate = Number(liabRate) || 0;
    if (liabEditId) updateLiabilityItem(liabEditId, { type: liabType, amount: Number(liabAmount), rate });
    else addLiabilityItem(liabType, Number(liabAmount), rate);
    showLiabSheet = false;
  }
  function delLiab() {
    if (liabEditId) removeLiabilityItem(liabEditId);
    showLiabSheet = false;
  }

  let showEditCash = $state(false);
  let editCashAmount = $state("");
  const editCashValid = $derived.by(() => {
    if (editCashAmount.trim() === "") return false;
    const v = Number(editCashAmount);
    return Number.isFinite(v) && v >= 0;
  });
  function openEditCash() {
    editCashAmount = String(Number(store.assets.cash.toFixed(2)));
    showEditCash = true;
  }
  function saveEditCash() {
    if (!editCashValid) return;
    if (!updateBucket("cash", Number(editCashAmount))) return;
    showEditCash = false;
  }

  // ── 添加被动收入源 ──
  let showAddPassive = $state(false);
  let passiveName = $state("");
  let passiveMonthly = $state("");
  const passiveValid = $derived.by(() => {
    const v = Number(passiveMonthly);
    return passiveName.trim() !== "" && Number.isFinite(v) && v > 0;
  });
  function openAddPassive() {
    passiveName = "";
    passiveMonthly = "";
    showAddPassive = true;
  }
  function saveAddPassive() {
    if (!passiveValid) return;
    addPassiveSource(passiveName.trim(), Number(passiveMonthly));
    showAddPassive = false;
    passiveName = "";
    passiveMonthly = "";
  }
  const passiveDailyPreview = $derived.by(() => {
    const v = Number(passiveMonthly);
    return Number.isFinite(v) && v > 0 ? (v / 30).toFixed(1) : null;
  });
</script>

{#snippet assetRow(it:AssetItem)}
  <button class="item-row" onclick={() => {selectedGroup="";openAsset(it.id)}}>
    <span class="item-dot" style="background:{assetTypeColor(it.type)}"></span>
    <span class="item-type">{it.type}</span>
    <span class="item-copy">
        {#if it.name}<span class="item-name">{it.name}</span>{/if}
        {#if it.holding}
          <span class="item-currency num">{it.holding.shares.toLocaleString("zh-CN",{maximumFractionDigits:8})} 股 × {it.currency==="USD"?"$":"¥"}{it.holding.price}</span>
        {:else if it.currency === "HKD" || it.currency === "USD"}
          <span class="item-currency num">{foreignAmount(it.currencyAmount ?? it.amount, it.currency)}</span>
        {/if}
    </span>
    {#if it.rate > 0}<span class="item-rate gain num">{it.rate}%</span>{/if}
    <span class="item-amt num">{yuan(it.amount)}</span>
  </button>
{/snippet}

<div class="assets">
  <header class="page-head">
    <h1>我的资产</h1>
    <button class="how" aria-label="净值怎么算" onclick={() => showHelp = true}>?</button>
  </header>
  <section class="vault-card hi networth">
    <span class="kicker">净值</span>
    {#key vm.netWorth}
    <div class="nw-number num" style="font-size:{moneyFont(vm.netWorth, 42)}px">{yuan(vm.netWorth)}</div>
    {/key}
    <p class="nw-caption">{vm.needsBalance ? "现金只计入已记收支，点现金可校准" : "更新于 " + updatedAgo}</p>
    <div class="compare" data-active={expanded} aria-label="资产与负债对比">
      <div class="bar"><div class="fill">
        <i class="gold" style:width={vm.lockedAssets / scale * 100 + "%"}></i>
        <i class="blue" style:width={Math.max(vm.cash,0) / scale * 100 + "%"}></i>
      </div></div>
      <div class="bar"><div class="fill">
        <i class="red" style:width={vm.liabilities / scale * 100 + "%"}></i>
        {#if vm.cash < 0}<i class="blue" style:width={-vm.cash / scale * 100 + "%"}></i>{/if}
      </div></div>
    </div>
    <div class="buckets" style:--amount={bucketSize+"px"}>
    <button class="bucket" aria-expanded={expanded === "asset"} onclick={() => expanded = expanded === "asset" ? null : "asset"}>
      <i class="gold"></i>资产<span class="num">{yuan(vm.lockedAssets)}</span><b>›</b>
    </button>
    <button class="bucket" aria-label="编辑现金" onclick={openEditCash}>
      <i class="blue"></i>{vm.cash < 0 ? "现金透支" : "现金"}<span class="num">{yuan(vm.cash)}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 20l1-5L17 3l4 4L9 19Z M14 6l4 4"/></svg>
    </button>
    <button class="bucket" aria-expanded={expanded === "liability"} onclick={() => expanded = expanded === "liability" ? null : "liability"}>
      <i class="red"></i>负债<span class="num">{yuan(vm.liabilities)}</span><b>›</b>
    </button>
    </div>
    {#if fxState.status==="error" && store.assets.assetItems.some(a=>a.currency==="USD" || a.currency==="HKD")}
      <p class="sheet-hint">暂时无法更新汇率，沿用上次估值</p>
    {/if}
  </section>

  {#if expanded === "asset"}
      <!-- ───── 资产明细(定期/基金/股票…)───── -->
      <section class="vault-card detail" transition:slide={motion()}>
        <div class="detail-head">
          <span class="kicker">资产明细</span>
          {#if assetItems.length > 1}
            <button class="sort-btn" onclick={cycleAssetSort} aria-label="切换资产排序">
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 4v13l-3-3-1.4 1.4L9 20.8l5.4-5.4L13 14l-3 3V4H8Zm8 3.2 3-3 3 3L21.6 5.8 17 1.2l-4.6 4.6L13.8 7.2 16 5v13h2V7.2Z"/></svg>
              {assetSortLabel}
            </button>
          {/if}
          <button class="add-btn" aria-label="添加资产" onclick={() => openAsset(null)}>
            <svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2h6Z"/></svg>
          </button>
        </div>
        {#if assetItems.length === 0}
          <p class="detail-empty">还没有资产,点右上 + 添加(定期 / 基金 / 股票 / 房产…)</p>
        {:else}
          <div class="item-list">
            {#each assetItems as it (it.id)}
              {@render assetRow(it)}
            {/each}
          </div>
        {/if}
      </section>

  {:else if expanded === "liability"}
      <!-- ───── 负债明细(房贷/车贷…,含年化利率)───── -->
      <section class="vault-card detail" transition:slide={motion()}>
        <div class="detail-head">
          <span class="kicker">负债明细</span>
          {#if liabilityItems.length > 1}
            <button class="sort-btn" onclick={cycleLiabSort} aria-label="切换负债排序">
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 4v13l-3-3-1.4 1.4L9 20.8l5.4-5.4L13 14l-3 3V4H8Zm8 3.2 3-3 3 3L21.6 5.8 17 1.2l-4.6 4.6L13.8 7.2 16 5v13h2V7.2Z"/></svg>
              {liabSortLabel}
            </button>
          {/if}
          <button class="add-btn" aria-label="添加负债" onclick={() => openLiab(null)}>
            <svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2h6Z"/></svg>
          </button>
        </div>
        {#if liabilityItems.length === 0}
          <p class="detail-empty">暂无负债，点右上角 ＋ 添加房贷、信用卡等。</p>
        {:else}
          <div class="item-list">
            {#each liabilityItems as it (it.id)}
              <button class="item-row" onclick={() => openLiab(it.id)}>
                <span class="item-dot" style="background:{liabilityTypeColor(it.type)}"></span>
                <span class="item-type">{it.type}</span>
                {#if it.rate > 0}<span class="item-rate num">{it.rate}%</span>{/if}
                <span class="item-amt num neg">−{yuan(it.amount)}</span>
              </button>
            {/each}
          </div>
        {/if}
      </section>

  {/if}
  {#if holdingEditor}
    <HoldingEditor id={holdingEditor.id} onManual={holdingEditor.fromAssets?manualValue:undefined} onClose={()=>holdingEditor=null} />
  {/if}

      <section class="vault-card passive">
        <div class="passive-head">
          <strong>被动收入</strong>
          <button class="add-btn" aria-label="添加被动收入源" onclick={openAddPassive}>
            <svg viewBox="0 0 24 24" width="13" height="13">
              <path fill="currentColor" d="M11 11V5h2v6h6v2h-6v6h-2v-6H5v-2h6Z"/>
            </svg>
          </button>
        </div>

        <div class="received">
          <span>本月到账<strong>{yuan(receipts.actual)}</strong></span>
          {#if assetItems.some(it=>it.holding)}
            <button class="dividend-total" onclick={()=>dividendsOpen=true}>其中分红 ›<strong>{yuan(receipts.dividends)}</strong></button>
          {:else}
            <span>其中分红<strong>{yuan(receipts.dividends)}</strong></span>
          {/if}
        </div>
        <DividendNotice remindersOnly bind:open={dividendsOpen}/>
        {#if passiveSources.length}
          <button class="sources" aria-expanded={sourcesOpen} onclick={() => sourcesOpen = !sourcesOpen}>
            固定月入 {yuan(passiveSources.reduce((s,p)=>s+p.monthlyAmount,0))}
            <span>{vm.dailyBurn > 0 ? (passiveCovered ? "已覆盖支出" : "覆盖支出 "+passivePct+"%") : passiveSources.length+" 个来源"} <b>›</b></span>
          </button>
          {#if vm.dailyBurn>0}
            <div class="bar meter"><i style:width={Math.min(100,passivePct) + "%"}></i></div>
          {/if}
          {#if sourcesOpen}
          <div transition:slide={motion()}>
          {#each passiveSources as src (src.id)}
            <div class="src-row">
              <span class="glyph moss-g">
                <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                  <path fill="currentColor" d="M12 2.5S5 10 5 14.5a7 7 0 0 0 14 0C19 10 12 2.5 12 2.5Z"/>
                </svg>
              </span>
              <div class="src-info">
                <span class="src-name">{src.name}</span>
                <span class="src-meta num">¥{Math.round(src.monthlyAmount)}/月 · ¥{(src.monthlyAmount / 30).toFixed(1)}/天</span>
              </div>
              <button
                class="src-del"
                aria-label="删除被动收入源"
                onclick={() => deletePassiveSource(src.id)}
              >
                <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                  <path fill="currentColor" d="M18.3 5.71 12 12l6.3 6.29-1.42 1.42L10.59 13.4 4.29 19.7 2.88 18.3 9.17 12 2.88 5.71 4.29 4.29l6.3 6.3 6.29-6.3 1.42 1.42Z"/>
                </svg>
              </button>
            </div>
          {/each}
          </div>
          {/if}
        {/if}
      </section>

  <AssetAllocation data={allocation} onSelect={key=>selectedGroup=key} onAdd={()=>openAsset(null)}/>
  {#if group}
    <Sheet open title={group.label+"明细"} onClose={()=>selectedGroup=""}>
      <div class="group-total">
        <strong class="num" style:font-size={moneyFont(group.amount,28)+"px"}>{yuan(group.amount)}</strong>
        <span><i class="item-dot" style:background={group.color}></i>占总资产 {group.pct}</span>
      </div>
      {#if group.key==="cash"}
        <button class="fg-btn" onclick={()=>{selectedGroup="";openEditCash()}}>编辑现金</button>
      {:else}
        <div class="item-list">
          {#each group.items as item (item.id)}
            {@render assetRow(item)}
          {/each}
        </div>
      {/if}
    </Sheet>
  {/if}

  <Sheet open={showHelp} title="净值怎么算" onClose={() => showHelp = false}>
    <p class="sheet-hint">净值 = 资产 + 现金 − 负债</p>
    <p class="sheet-hint">两条色带按同一比例显示。上方是资产和可用现金，下方是负债和现金透支。</p>
    <p class="sheet-hint">资产配置按资产和可用现金合计计算占比，不含负债与现金透支。</p>
    <p class="sheet-hint">收入增加现金，支出扣减现金。外币资产按参考汇率折算为人民币，原币余额不变。</p>
    <p class="sheet-hint">自动查询行情和分红时只发送证券代码与类型。分红确认后增加现金，单次到账不计入固定月收入。</p>
    {#if fxState.date}<p class="sheet-hint">参考汇率更新于 {fxState.date}</p>{/if}
  </Sheet>

  <!-- ───── 添加 / 编辑资产项 ───── -->
  <Sheet open={showAssetSheet} title={assetEditId ? "编辑资产" : "添加资产"} onClose={closeAsset}>
    {#if usingDraft}
      <p class="sheet-hint">已恢复未计入净值的外币草稿。<button onclick={() => {settings.foreignDraft = null; openAsset(null);}}>清空草稿</button></p>
    {/if}
    <div class="fg-field">
      <span class="fg-label">类型</span>
      <CatSelect options={assetTypeOpts} value={assetType} onSelect={chooseAssetType} addLabel="类型" />
    </div>
    {#if security}
      <button class="fg-btn" onclick={() => {showAssetSheet=false; holdingEditor={id:assetEditId}}}>
        {assetEditId ? "将这笔资产转为自动估值" : "搜索代码自动估值"} ›
      </button>
    {/if}
    <div class="fg-field">
      <span class="fg-label">币种</span>
      <div class="currency-switch" role="group" aria-label="资产币种">
        <button class:on={assetCurrency === "CNY"} aria-pressed={assetCurrency === "CNY"} onclick={() => setAssetCurrency("CNY")}>人民币 CNY</button>
        <button class:on={assetCurrency === "HKD"} aria-pressed={assetCurrency === "HKD"} onclick={() => setAssetCurrency("HKD")}>港币 HKD</button>
        <button class:on={assetCurrency === "USD"} aria-pressed={assetCurrency === "USD"} onclick={() => setAssetCurrency("USD")}>美元 USD</button>
      </div>
      {#if assetCurrency !== "CNY"}
        {#if fxState.status === "checking"}
          <p class="sheet-hint">正在查询每日参考汇率…</p>
        {:else if fxState.status === "error"}
          <p class="sheet-hint">今日汇率查询失败{fxState.date ? `，暂用 ${fxState.date} 的缓存汇率` : assetEditId ? "，请明日重试" : "，关闭时将保留草稿，明日可重试"}。</p>
        {:else if fxState.rates}
          <p class="sheet-hint">ECB 参考汇率 · 数据日期 {fxState.date}</p>
        {:else}
          <p class="sheet-hint">暂无可用汇率，暂不能保存外币资产。</p>
        {/if}
      {/if}
    </div>
    <div class="fg-field">
      <label class="fg-label" for="asset-amt">{security ? "持仓总市值" : "金额"}（{assetCurrency}）</label>
      <input id="asset-amt" class="fg-input fg-amount num" type="text" inputmode="decimal" placeholder="0" bind:value={assetAmount} />
      {#if assetCurrency !== "CNY" && assetRmbPreview != null && assetAmount}
        <p class="sheet-hint moss">折合人民币 {yuan(assetRmbPreview)}</p>
      {/if}
    </div>
    <div class="fg-field">
      <label class="fg-label" for="asset-name">{security ? "名称或代码" : "备注"}（可选）</label>
          <input id="asset-name" class="fg-input" type="text" placeholder={security ? "填写证券名称或交易代码" : "如三年定期"} value={assetName} use:imeSafe={(v) => (assetName = v)} />
    </div>
    {#if !security || assetRate}
    <div class="fg-field">
      <label class="fg-label" for="asset-rate">年化收益率 %(可选)</label>
      <input id="asset-rate" class="fg-input num" type="text" inputmode="decimal" placeholder="如 2.5 / 8" bind:value={assetRate} />
      <p class="sheet-hint">{security ? "可留空。预期收益不计入现金或被动收入。" : "定期、债券等可填预期年化收益率。"}</p>
    </div>
    {/if}
    <div class="sheet-actions">
      {#if assetEditId}<button class="fg-btn ghostbtn danger" onclick={delAsset}>删除</button>{/if}
      <button class="fg-btn" disabled={!assetValid} onclick={saveAsset}>{assetEditId ? "保存" : "添加"}</button>
    </div>
  </Sheet>

  <!-- ───── 添加 / 编辑负债项 ───── -->
  <Sheet open={showLiabSheet} title={liabEditId ? "编辑负债" : "添加负债"} onClose={() => (showLiabSheet = false)}>
    <div class="fg-field">
      <span class="fg-label">类型</span>
      <CatSelect options={liabTypeOpts} value={liabType} onSelect={(n) => (liabType = n)} addLabel="类型" />
    </div>
    <div class="fg-field">
      <label class="fg-label" for="liab-amt">未还本金(元)</label>
      <input id="liab-amt" class="fg-input fg-amount num" type="text" inputmode="decimal" placeholder="0" bind:value={liabAmount} />
    </div>
    <div class="fg-field">
      <label class="fg-label" for="liab-rate">年化利率 %(可选)</label>
      <input id="liab-rate" class="fg-input num" type="text" inputmode="decimal" placeholder="如 4.9 / 18.25" bind:value={liabRate} />
      <p class="sheet-hint">标注利率后,AI 年报会优先建议先还利率最高的那笔。</p>
    </div>
    <div class="sheet-actions">
      {#if liabEditId}<button class="fg-btn ghostbtn danger" onclick={delLiab}>删除</button>{/if}
      <button class="fg-btn" disabled={!liabValid} onclick={saveLiab}>{liabEditId ? "保存" : "添加"}</button>
    </div>
  </Sheet>

  <!-- ───── 编辑现金 ───── -->
  <Sheet open={showEditCash} title="编辑现金" onClose={() => (showEditCash = false)}>
    <div class="fg-field">
      <label class="fg-label" for="edit-cash-input">新金额(元)</label>
      <input
        id="edit-cash-input"
        class="fg-input fg-amount num"
        type="text"
        inputmode="decimal"
        placeholder="0"
        bind:value={editCashAmount}
      />
      <p class="sheet-hint">可花的钱 — 活期 / 钱包余额 / 微信支付宝</p>
    </div>
    <button class="fg-btn" disabled={!editCashValid} onclick={saveEditCash}>确认</button>
  </Sheet>

  <!-- ───── 添加被动收入 ───── -->
  <Sheet open={showAddPassive} title="添加被动收入" onClose={() => (showAddPassive = false)}>
    <div class="fg-field">
      <label class="fg-label" for="passive-name-input">名称</label>
      <input
        id="passive-name-input"
        class="fg-input"
        type="text"
        placeholder="房租 / 版税…"
        bind:value={passiveName}
      />
    </div>
    <div class="fg-field">
      <label class="fg-label" for="passive-monthly-input">月入(元 / 月)</label>
      <input
        id="passive-monthly-input"
        class="fg-input fg-amount num"
        type="text"
        inputmode="decimal"
        placeholder="0"
        bind:value={passiveMonthly}
      />
      {#if passiveDailyPreview}
        <p class="sheet-hint moss">≈ ¥{passiveDailyPreview} / 天</p>
      {/if}
    </div>
    <button class="fg-btn" disabled={!passiveValid} onclick={saveAddPassive}>添加</button>
  </Sheet>
</div>

<style>
  .assets {
    display: flex;
    flex-direction: column;
    gap: var(--sp-lg);
    max-width: 1080px;
    margin: 0 auto;
  }

  .page-head {display:flex;justify-content:space-between;align-items:center}
  .page-head h1 {font:300 28px "Alibaba PuHuiTi 2",var(--font-rounded);margin:0}
  .how {background:none;border:1px solid var(--hairline-soft);border-radius:50%;width:36px;height:36px;color:var(--ink-muted);cursor:pointer}
  .networth {
    position: relative;
    overflow: hidden;
  }
  .nw-number {
    font-size: 56px;
    line-height: 1;
    font-weight: 100;
    letter-spacing: -0.03em;
    color: var(--ink);
    margin: var(--sp-md) 0 0;
    white-space: nowrap;
  }
  .nw-caption {
    font-size: 12px;
    color: var(--ink-faint);
    margin: var(--sp-md) 0 0;
  }

  /* ── 双桶 ── */
  .compare {display:grid;gap:6px;margin:24px 0 14px}
  .bar {display:flex;height:14px;gap:0;border-radius:9px;overflow:hidden;background:var(--mist2)}
  .fill {display:flex;width:100%;transform-origin:left}
  .bar i {transition:width .42s cubic-bezier(.2,.8,.2,1),opacity .2s ease}
  .compare[data-active="asset"] :is(.blue,.red),.compare[data-active="liability"] :is(.blue,.gold) {opacity:.35}
  .bucket[aria-expanded=true] i {box-shadow:0 0 0 5px color-mix(in srgb,currentColor 12%,transparent)}
  .bucket[aria-expanded=true]:has(.red) {color:var(--flame)}
  .bucket:active,.sources:active {background:var(--mist2)}
  @media (prefers-reduced-motion:no-preference) {
    .fill,.meter i {transform-origin:left;animation:fill-bar .58s cubic-bezier(.16,.8,.25,1) .06s backwards}
    .bar:nth-child(2) .fill {animation-delay:.14s}
    .meter i {animation-delay:.26s}
    .nw-number {animation:value-in .34s ease-out}
    .passive {animation:value-in .35s .09s backwards}
    .bucket i {transition:box-shadow .22s}
    .bucket,.sources {transition:color .18s,background .18s}
    .sources b {transition:transform .24s}
  }
  @keyframes value-in {from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}
  @keyframes fill-bar {from{transform:scaleX(0)}to{transform:scaleX(1)}}
  .gold {background:var(--income-gold)}
  .blue {background:var(--asset-blue)}
  .red {background:var(--flame)}
  .meter {height:5px;margin:4px 0 0}
  .meter i {background:var(--moss);border-radius:7px}
  .buckets {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:12px}
  .bucket {display:grid;grid-template-columns:auto auto 1fr;gap:5px;align-items:center;min-width:0;text-align:left;background:none;border:0;padding:4px 0;color:var(--ink-muted);font-size:13px;cursor:pointer}
  .bucket i {width:8px;height:8px;border-radius:50%}
  .bucket span {font-size:var(--amount);grid-column:1/-1;grid-row:2;color:var(--ink);overflow-wrap:anywhere;min-width:0}
  .bucket b,.bucket svg {color:var(--ink-muted);font:400 22px var(--font-rounded);width:14px;transition:transform .24s ease}
  .bucket[aria-expanded=true] b {transform:rotate(90deg)}
  .bucket[aria-expanded=true] {color:var(--income-gold)}
  .sources {display:flex;align-items:center;justify-content:space-between;cursor:pointer;color:var(--ink-muted);width:100%;font:inherit;font-size:14px;padding:9px 0 0;background:none;border:0;border-top:1px solid var(--hairline-soft);margin-top:14px;min-height:44px}
  .sources b {font-size:21px;font-weight:400}
  .sources[aria-expanded=true] b {transform:rotate(90deg)}
  @media (prefers-reduced-motion:reduce) {.bar i,.bucket b {transition:none}}
  .glyph {
    display: inline-flex;
    align-items: center;
  }
  .glyph.moss-g {
    color: var(--moss);
  }
  .sheet-hint {
    font-size: 12px;
    color: var(--ink-faint);
    margin: 6px 0 0;
    line-height: 1.5;
  }
  .currency-switch {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--hairline);
    border-radius: 8px;
    background: var(--mist2);
  }
  .currency-switch button {
    min-width: 0;
    padding: 8px 3px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-faint);
    font-family: var(--font-rounded);
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
  }
  .currency-switch button.on {
    border-color: var(--hairline);
    background: var(--paper);
    color: var(--sky-deep);
  }
  .sheet-hint.moss {
    color: var(--moss);
    font-family: var(--font-mono);
  }
  .received {display:flex;gap:10px;justify-content:space-between;padding:12px 0 0;font-size:13px;color:var(--ink-muted)}
  .dividend-total {font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:right}
  .received span:last-child {text-align:right}
  .received strong {display:block;font-size:19px;font-weight:500;color:var(--moss);margin-top:5px;overflow-wrap:anywhere}
  .passive-head strong {font-size:16px;font-weight:500}
  .passive-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .add-btn {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    background: transparent;
    border: 1px solid color-mix(in srgb, var(--sky-deep) 50%, transparent);
    color: var(--sky-deep);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
  }
  .add-btn:hover {
    background: color-mix(in srgb, var(--sky-deep) 12%, transparent);
  }
  .src-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: var(--sp-sm) 0;
  }
  .src-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .src-name {
    font-size: 14px;
    font-weight: 500;
    color: var(--ink);
  }
  .src-meta {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--ink-faint);
  }
  .src-del {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    padding: 4px;
    color: var(--ink-faint);
    cursor: pointer;
  }
  .src-del:hover {
    color: var(--flame);
  }

  /* ── 资产/负债明细 ── */
  .detail-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: var(--sp-sm);
  }
  .detail-head .kicker {
    margin-right: auto;
  }
  .sort-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: transparent;
    border: 1px solid var(--hairline-soft);
    border-radius: 999px;
    padding: 4px 11px;
    color: var(--ink-faint);
    font-family: var(--font-rounded);
    font-size: 12px;
    cursor: pointer;
    transition: color 0.15s ease, border-color 0.15s ease;
  }
  .sort-btn:hover {
    color: var(--ink-muted);
    border-color: var(--hairline);
  }
  .detail-empty {
    margin: 0;
    font-size: 13px;
    color: var(--ink-faint);
    line-height: 1.5;
  }
  @media(max-height:880px) {
    .assets {gap:12px}
    .networth,.passive {padding-block:16px}
    .nw-caption,.nw-number {margin-top:8px}
    .compare {margin:14px 0 8px}
    .buckets {margin-top:8px}
    .sources {margin-top:5px}
    .received {padding-top:6px}
  }
  @media(max-height:770px) {
    .assets {gap:9px}
    .networth,.passive {padding-block:12px}
    .compare {margin:10px 0 6px;gap:4px}
    .compare .bar {height:10px}
    .nw-caption,.nw-number {margin-top:5px}
    .buckets {margin-top:4px}
  }
  .group-total {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--hairline-soft);padding-bottom:14px;margin-bottom:8px}
  .group-total strong {font-weight:400;overflow-wrap:anywhere}
  .group-total span {display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink-muted)}
  .item-list {
    display: flex;
    flex-direction: column;
  }
  .item-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 11px 2px;
    background: transparent;
    border: 0;
    border-top: 1px solid var(--hairline-soft);
    color: var(--ink);
    font-family: var(--font-rounded);
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }
  .item-row:first-child {
    border-top: 0;
  }
  .item-dot {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex: none;
  }
  .item-type {
    font-weight: 500;
  }
  .item-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .item-name {
    color: var(--ink-faint);
    font-size: 13px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .item-currency {
    color: var(--ink-faint);
    font-size: 11px;
  }
  .item-rate {
    font-size: 12px;
    color: var(--flame);
    background: color-mix(in srgb, var(--flame) 12%, transparent);
    padding: 1px 6px;
    border-radius: 6px;
  }
  .item-rate.gain {
    color: var(--moss);
    background: color-mix(in srgb, var(--moss) 14%, transparent);
  }
  .item-amt {
    margin-left: auto;
    flex: none;
  }
  .item-amt.neg {
    color: var(--flame);
  }
  .sheet-actions {
    display: flex;
    gap: var(--sp-md);
  }
  .sheet-actions .fg-btn {
    flex: 1 1 0;
    min-width: 0;
  }
  .ghostbtn {
    background: transparent;
    border: 1px solid var(--hairline);
    color: var(--ink-muted);
  }
  .ghostbtn.danger {
    color: var(--flame);
    border-color: color-mix(in srgb, var(--flame) 40%, transparent);
  }

  /* ── 说明 ── */
</style>
