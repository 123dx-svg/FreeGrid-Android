<script lang="ts">
  import { onMount } from "svelte";
  import Sheet from "./Sheet.svelte";
  import { foreignCodes, foreignTotal, valueCash, type CashCode } from "../cash";
  import { store, setCashBalances, saveStatus } from "../store.svelte";
  import { fxState, refreshDailyFxRates } from "../fx.svelte";

  let { onClose }: { onClose: () => void } = $props();
  const previous = store.assets.foreignCash ?? [];
  const initial = store.assets.cash - foreignTotal(previous);
  const first = store.assets.balanceConfirmed === false;
  const names = { USD: "美元", HKD: "港币" };
  const yuan = (n:number) => "¥" + n.toLocaleString("zh-CN", {minimumFractionDigits:2, maximumFractionDigits:2});
  let cny = $state(first ? "" : String(Number(initial.toFixed(2))));
  let fields = $state<Partial<Record<CashCode,string>>>(Object.fromEntries(previous.map(r=>[r.currency,String(r.balance)])));
  const validAmount = (s:string) => /^-?(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(s) && Math.abs(Number(s)) < 1e13;
  const active = $derived(foreignCodes.filter(code => fields[code] != null));
  const valid = $derived((validAmount(cny) || (cny==="" && active.length>0 && first)) &&
    active.every(code => validAmount(fields[code]!) && Number(fields[code]) >= 0));
  const balances = $derived(Object.fromEntries(active.map(code=>[code,Number(fields[code])])));
  const rows = $derived(valueCash(balances, fxState.rates, previous));
  const total = $derived(valid && rows ? Number(cny) + foreignTotal(rows) : null);
  onMount(() => { if (previous.length) void refreshDailyFxRates(); });
  function save() {
    if (total != null && setCashBalances(Number(cny), balances, fxState.rates)) onClose();
  }
</script>

<Sheet open title={first ? "设置当前余额" : "编辑现金"} {onClose}>
  <div class="cash-editor">
    <label><span>人民币</span><input class="fg-input num" aria-label="人民币余额" inputmode="decimal" placeholder="0" bind:value={cny} /></label>
    {#each active as code (code)}
      <div>
        <label><span>{names[code]}</span><input class="fg-input num" aria-label={names[code]+"余额"} inputmode="decimal" placeholder="0" bind:value={fields[code]} /></label>
        <button class="remove" aria-label={"移除"+names[code]} onclick={()=>delete fields[code]}>×</button>
      </div>
    {/each}
    {#if active.length < foreignCodes.length}
      <div>
        {#each foreignCodes.filter(code=>fields[code]==null) as code}
          <button onclick={()=>{fields[code]="";void refreshDailyFxRates(true)}}>＋ {names[code]}</button>
        {/each}
      </div>
    {/if}
    {#if active.length}
      <div class="summary">折合人民币 <strong class="num">{total == null ? "—" : yuan(total)}</strong></div>
      {#if fxState.rates}
        <small>{fxState.status==="error" ? "沿用 " : ""}{fxState.date} · {active.map(code=>names[code]+" "+fxState.rates![code].toFixed(4)).join(" / ")}</small>
      {:else if fxState.status==="checking"}
        <small>查询汇率中…</small>
      {:else}
        <small>{rows ? "沿用已存估值" : "需要汇率才能修改外币余额"} <button onclick={()=>refreshDailyFxRates(true)}>重试</button></small>
      {/if}
    {/if}
    <small>{first ? "填收支后的余额，已记收支不会重复扣减。" : ""}日常收支只调整人民币。外币按参考汇率折算。</small>
    {#if saveStatus.error}<small>{saveStatus.error}</small>{/if}
    <button class="fg-btn" disabled={total == null} onclick={save}>确认余额</button>
  </div>
</Sheet>

<style>
  .cash-editor { display:grid; gap:14px }
  .cash-editor div,label {display:flex;gap:10px;align-items:center}
  label {flex:1;white-space:nowrap;font-size:15px}
  label span {width:3em}
  input {min-width:0; flex:1;text-align:right;font-size:19px}
  button:not(.fg-btn) {border:1px solid var(--hairline);border-radius:22px;color:var(--ink);background:var(--mist);padding:9px 15px;cursor:pointer}
  button.remove {font-size:21px;padding:0;width:40px;height:40px}
  small {color:var(--ink-muted);line-height:1.6}
  .summary {justify-content:space-between;border-top:1px solid var(--hairline);padding-top:14px}
  strong {font-size:21px;font-weight:500}
</style>
