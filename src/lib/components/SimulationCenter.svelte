<script lang="ts">
  import Sheet from "./Sheet.svelte";
  import SpendSimSheet from "./SpendSimSheet.svelte";
  import InvestSimSheet from "./SimSheet.svelte";
  import LifeSimSheet from "./LifeSimSheet.svelte";
  import { store } from "../store.svelte";
  import { deriveDashboard } from "../derive";
  import { availableYears, buildAnnualReport } from "../annual";

  let { onClose, onTransaction }: { onClose: () => void; onTransaction: () => void } = $props();
  let tool = $state<"save" | "invest" | "life" | null>(null);
  const vm = $derived(deriveDashboard(store));
  const dailyNetBurn = $derived(Math.max(0, vm.dailyBurn - vm.dailyPassive));
  const avgMonthlyIncome = $derived(store.incomes.reduce((s,i) => i.isPassive ? s : s+i.amount, 0) / Math.max(1, vm.trackDays / 30.44));
  const years = $derived(availableYears(store.expenses, store.incomes));
  let year = $state<number | "all" | null>(null);
  const scope = $derived(year ?? years[0] ?? "all");
  const report = $derived(buildAnnualReport(store, scope));
  const categories = $derived(report.expenseSlices.filter(s => s.value > 0).slice(0,5)
    .map(s => ({ name:s.name, monthly:s.value / report.monthsSpan })));
  const tools = [
    {key:"once", label:"单笔收支", hint:"自由天数的变化", icon:"M3 7h17m-4-4 4 4-4 4M21 17H4m4 4-4-4 4-4"},
    {key:"save", label:"省钱模拟", hint:"每月目标与复利", icon:"M12 21v-8Q3 14 3 5q9-1 9 8 0-10 9-10 0 9-9 10M6 21h12"},
    {key:"invest", label:"投资与月供", hint:"实际收益与利息", icon:"M3 19h18M5 15l5-6 4 3 6-8M14 4h6v6"},
    {key:"life", label:"跳槽与创业", hint:"收入变化与储备", icon:"M3 7h18v13H3ZM8 7V4h8v3M3 12q9 5 18 0M12 13v3"}
  ] as const;
</script>

<Sheet open title="模拟中心" {onClose}>
  <div class="tools">
    {#each tools as item}
      {@const needLedger = !vm.ready && (item.key === "once" || item.key === "life")}
      <button disabled={needLedger} onclick={() => item.key === "once" ? onTransaction() : tool = item.key}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon}/></svg>
        {item.label}
        <span>{needLedger ? "需先记录余额和支出" : item.hint}</span>
      </button>
    {/each}
  </div>
  <p>模拟不会修改账本。月目标只在你确认后保存。</p>
  {#if years.length}
    <label>省钱模拟参考
      <select value={scope} onchange={e => year = e.currentTarget.value === "all" ? "all" : Number(e.currentTarget.value)}>
        {#each years as y}<option value={y}>{y} 年月均支出</option>{/each}
        <option value="all">全部年份月均支出</option>
      </select>
    </label>
  {/if}
</Sheet>

<SpendSimSheet open={tool === "save"} {dailyNetBurn} {categories} onClose={() => tool = null} />
<InvestSimSheet open={tool === "invest"} {dailyNetBurn} onClose={() => tool = null} />
<LifeSimSheet open={tool === "life"} {dailyNetBurn} netWorth={vm.netWorth} {avgMonthlyIncome} onClose={() => tool = null} />

<style>
  .tools {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  button {display:grid;justify-items:start;gap:7px;text-align:left;padding:17px 13px;border-radius:18px;border:1px solid var(--hairline-soft);background:var(--mist2);font:500 16px var(--font-rounded);color:var(--ink);cursor:pointer}
  button:disabled {opacity:.6;cursor:default}
  button:hover:not(:disabled) {border-color:var(--sky)}
  button svg {width:26px;margin-bottom:6px;fill:none;stroke:var(--sky-deep);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
  button:nth-child(2) svg {stroke:var(--moss)}
  button:nth-child(3) svg {stroke:var(--income-gold)}
  button:nth-child(4) svg {stroke:#ad9cff}
  span,p,label,select {font:400 13px/1.6 var(--font-rounded);color:var(--ink-muted)}
  label {display:flex;align-items:center;justify-content:space-between;gap:4px}
  select {border:none;background:var(--mist);color:var(--sky-deep);min-height:42px;min-width:0}
</style>
