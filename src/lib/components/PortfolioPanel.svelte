<script lang="ts">
  import DividendNotice from "./DividendNotice.svelte";
  import { slide } from "svelte/transition";
  import { payouts } from "../payouts.svelte";
  import { store } from "../store.svelte";
  import { deriveDashboard } from "../derive";
  import { market,refreshMarket } from "../market.svelte";
  import { portfolio, dayImpact, impactText, signed, pnl } from "../holdings";
  let {edit}:{edit:(id:string|null)=>void}=$props();
  let expanded=$state(true);
  const vm = $derived(deriveDashboard(store));
  const book = $derived(portfolio(store.assets.assetItems));
  let basis = $state<"previous"|"cost">("previous");
  const total = $derived(basis==="previous"?book.change:book.profit);
  const impact = $derived(dayImpact(vm,total));
  const maximum = $derived(Math.max(.01,...book.positions.map(i=>Math.abs(pnl(i,basis) ?? 0))));
  const missing = $derived(book.positions.filter(item=>item.holding.cost==null).length);
</script>

<section class="vault-card investments">
  <header>
    {#if book.positions.length}
      <button class="overview" aria-expanded={expanded} onclick={()=>expanded=!expanded}>
        <strong>投资持仓 <b>›</b></strong>
        <span>¥{book.total.toLocaleString("zh-CN")}</span>
      </button>
    {:else}
      <strong>投资持仓</strong>
    {/if}
    <button class="add" aria-label="添加持仓" onclick={()=>edit(null)}>＋</button>
  </header>
  {#if book.positions.length}
    {#if !expanded}
      <button class="brief" onclick={()=>expanded=true}>较昨收
        <span class:loss={book.change<0}>{signed(book.change)} · {impactText(dayImpact(vm,book.change))}</span>
      </button>
    {/if}
    <DividendNotice remindersOnly={!expanded}/>
    {#if expanded}
    <div transition:slide={{duration:window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:220}}>
    <div class="toggle">
      <button aria-pressed={basis==="previous"} onclick={()=>basis="previous"}>较昨收</button>
      <button aria-pressed={basis==="cost"} onclick={()=>basis="cost"}>较成本</button>
    </div>
    <div class="values" class:loss={total!=null && total<0}>
      <div><small>{basis==="previous"?"价格变动":"持仓浮盈亏"}</small>{total==null?"—":signed(total)}</div>
      <div><small>自由时间</small>{impactText(impact)}</div>
    </div>
    {#if total==null}<p>还有 {missing} 笔未填成本，补齐后显示合计。</p>
    {:else if impact==null}<p>{vm.ready?"被动收入已覆盖支出，暂不折算。":"确认余额并记录支出后可折算。"}</p>{/if}
    <div class="holdings">
      {#each book.positions as item (item.id)}
        {@const h=item.holding}
        {@const move=pnl(item,basis)}
        <button class="line" onclick={()=>edit(item.id)}>
          <span><b>{h.code}</b><small>{h.shares.toLocaleString("en-US",{maximumFractionDigits:8})} × {item.currency==="USD"?"$":"¥"}{h.price}</small></span>
          <span class="track" aria-hidden="true">
            {#if move}<i class:down={move<0} style:width={Math.abs(move)/maximum*50+"%"}></i>{/if}
          </span>
          <span class:loss={move!=null && move<0}>{move==null?"补成本":signed(move)}<small>¥{item.amount.toLocaleString("zh-CN")}</small></span>
        </button>
      {/each}
    </div>
    <button class="sync" disabled={market.busy || !!payouts.pending} onclick={()=>refreshMarket(true)}>{market.busy || payouts.pending ? "更新中…" : "刷新行情与分红"}</button>
    </div>
    {/if}
  {:else}
    <button class="empty" onclick={()=>edit(null)}>股票与 ETF · 按份额自动估值 <span>›</span></button>
  {/if}
  {#if market.message && book.positions.length}<p class="notice">{market.message}</p>{/if}
</section>
<style>
  .overview,.brief {display:flex;gap:6px;align-items:center;justify-content:space-between;width:100%;min-height:40px}
  .overview {color:var(--ink);min-width:0;flex:1}
  .overview b {font:400 21px var(--font-rounded);color:var(--ink-muted);display:inline-block;transition:transform .22s}
  .overview[aria-expanded=true] b {transform:rotate(90deg)}
  .overview strong {white-space:nowrap}
  .overview span {font-size:18px;overflow-wrap:anywhere}
  .brief span:not(.loss) {color:var(--moss)}
  .investments {padding:15px 24px 10px}
  header,.empty {display:flex;align-items:center;justify-content:space-between;gap:10px}
  header strong {margin-right:auto;font-size:16px;font-weight:500}
  button {font:inherit;font-size:14px;color:var(--ink-muted);background:none;border:none;cursor:pointer;padding:0}
  .sync,.add {color:var(--sky-deep);min-height:36px;min-width:36px}
  .add {border:1px solid color-mix(in srgb,var(--sky-deep) 50%,transparent);border-radius:50%;font-size:17px;min-width:24px;min-height:24px}
  .toggle,.values {display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .toggle {border-radius:16px;padding:4px;background:var(--paper);margin:14px 0}
  .toggle button {min-height:38px;border-radius:12px}
  .toggle button[aria-pressed=true] {background:var(--mist2);color:var(--ink)}
  .values {font-size:clamp(17px,5.5vw,25px);color:var(--moss);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
  .values div:last-child,.line span:last-child {text-align:right}
  .holdings {margin-top:12px}
  .line {display:grid;grid-template-columns:1.15fr 1fr 1fr;width:100%;gap:6px;align-items:center;text-align:left;border-top:1px solid var(--hairline-soft);min-height:56px;color:var(--ink);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
  .line span:last-child {color:var(--moss)}
  .line:active {background:var(--mist2)}
  .loss,.line span.loss {color:var(--flame)}
  small,p,.empty {font-size:12px;color:var(--ink-muted);line-height:1.65}
  small {display:block}
  .track {height:6px;background:var(--hairline);border-radius:5px;position:relative}
  .track:before {content:"";position:absolute;top:-4px;bottom:-4px;left:50%;width:1px;background:var(--ink-ghost)}
  i {position:absolute;left:50%;background:var(--moss);height:100%;border-radius:4px}
  i.down {left:auto;right:50%;background:var(--flame)}
  @media(prefers-reduced-motion:no-preference){i {transition:width .32s ease}}
  .notice {color:var(--income-gold)}
  .empty {width:100%;min-height:44px;text-align:left;font-size:14px}
  .empty span {font-size:22px}
</style>
