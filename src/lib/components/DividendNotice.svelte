<script lang="ts">
  import { untrack } from "svelte";
  import DividendSheet from "./DividendSheet.svelte";
  import { payouts, refreshPayouts } from "../payouts.svelte";
  import { dividendSchedule, passiveReceipts } from "../dividends";
  import { signed } from "../holdings";
  import { store } from "../store.svelte";

  let { remindersOnly=false,open=$bindable(false) }:{ remindersOnly?:boolean;open?:boolean }=$props();
  let receipt=$state("");
  const positions=$derived(store.assets.assetItems.filter(a=>a.holding));
  const schedule=$derived(dividendSchedule(positions.map(a=>a.holding!),payouts.rows,store.incomes,payouts.today));
  const rows=$derived(schedule.filter(p=>!p.hidden));
  const hidden=$derived(schedule.filter(p=>p.hidden));
  const due=$derived(rows.filter(p=>p.due).length);
  const missingFeed=$derived(positions.some(a=>payouts.unavailable[a.holding!.code]));
  const received=$derived(passiveReceipts(store.incomes).yearDividends);
  $effect(()=>{
    const items=positions;
    untrack(()=>refreshPayouts(items));
  });
</script>

{#if receipt}<p role="status">{receipt}</p>{/if}
{#if rows.length || !remindersOnly}
  <button class="calendar" class:reminder={remindersOnly} onclick={()=>{receipt="";open=true}}>
    <span>{remindersOnly ? "分红提醒" : "分红"}</span>
    <span>
      {#if due}{due} 笔待确认
      {:else if rows.length}{rows[0].pay.slice(5)} 预计派息
      {:else if received}今年已收 ¥{received.toLocaleString("zh-CN",{maximumFractionDigits:2})}
      {:else}{payouts.pending?"查询中…":"查看公告"}{/if} ›
    </span>
  </button>
{/if}
{#if open}
  <DividendSheet {rows} {hidden} {missingFeed} {received} onClose={()=>open=false} onSaved={(code,amount)=>{
    receipt=code+" 分红 "+signed(amount)+"，已计入被动收入";
    open=false;
  }}/>
{/if}

<style>
  p {color:var(--moss);margin:6px 0;font-size:13px}
  .calendar {display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;min-height:44px;background:none;border:0;border-top:1px solid var(--hairline-soft);padding:0;font:inherit;font-size:14px;color:var(--ink-muted);cursor:pointer}
  .calendar span:last-child {color:var(--sky-deep)}
  .reminder {margin-top:6px}
  @media(max-height:880px) { .reminder {margin-top:4px;min-height:40px} }
</style>
