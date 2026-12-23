<script lang="ts">
  import Sheet from "./Sheet.svelte";
  import { DIVIDEND } from "../models";
  import { localDayKey } from "../currency";
  import { fxState } from "../fx.svelte";
  import { store, addIncome, saveStatus } from "../store.svelte";
  import { payouts } from "../payouts.svelte";
  import { dividendEntry, sameDividend, type Forecast } from "../dividends";

  let {rows,received,missingFeed,onClose,onSaved}:{
    rows:Forecast[]; received:number; missingFeed:boolean;
    onClose:()=>void;onSaved:(code:string,amount:number)=>void
  }=$props();
  let editing=$state("");
  let amount=$state("");
  let day=$state("");
  let cny=$state(false);
  let error=$state("");
  let saved=false;
  const decimal=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8,useGrouping:false});
  const estimate=(p:Forecast)=>p.gross<0.01 ? decimal(p.gross) : (Math.round((p.gross+Number.EPSILON)*100)/100).toFixed(2);
  function adjust(p:Forecast){
    editing=editing===p.id?"":p.id;
    amount=estimate(p);
    day=p.pay;
    cny=false;
    error="";
  }
  function confirm(p:Forecast){
    if (saved || !p.due || !rows.some(row=>row.id===p.id) || p.pay>localDayKey()) return;
    const custom=editing===p.id;
    const currency=custom && cny ? "CNY" : p.currency;
    const entry=dividendEntry(p.code,custom?amount:estimate(p),currency,custom?day:p.pay,fxState.rates);
    if (!entry) {
      error=currency==="USD" && !fxState.rates ? "缺少汇率，可改用人民币实收金额" : "请核对日期和金额，折合至少 0.01 元";
      return;
    }
    if (sameDividend(store.incomes,entry)) {error="已有相同分红，请核对流水";return}
    saved=true;
    if (!addIncome(entry.amount,DIVIDEND,true,entry.note,entry.date,entry.date,p.id)) {
      error=saveStatus.error || "这笔分红已记录";
      saved=false;
      return;
    }
    onSaved(p.code,entry.amount);
  }
</script>
<Sheet open title="持仓分红" {onClose}>
  <div class="calendar">
    {#if received>0}<div class="spread">今年已收 <b>¥{received.toLocaleString("zh-CN",{maximumFractionDigits:2})}</b></div>{/if}
    {#if rows.length}
      <p>按持仓股数估算税前金额，请核对除息前股数。确认后按派息日计入现金和被动收入。</p>
    {/if}
    {#each rows as p (p.id)}
      {@const unit=p.currency==="USD"?"$":"¥"}
      <section>
        <div class="spread"><strong>{p.code}</strong><strong>预计 {unit}{estimate(p)}</strong></div>
        <p>{p.ex.slice(5)} 除息 · {p.pay.slice(5)} 派息 · {decimal(p.shares)} 股 × {unit}{decimal(p.perShare)}</p>
        {#if p.due}
          {#if editing===p.id}
            <div class="spread">
              实收金额（{cny?"CNY":p.currency}）
              {#if p.currency==="USD"}<button onclick={()=>{cny=!cny;amount=""}}>{cny?"用美元":"用人民币"}</button>{/if}
            </div>
            <div class="fields">
              <input aria-label="实收金额" class="fg-input" inputmode="decimal" bind:value={amount}/>
              <input aria-label="到账日期" class="fg-input" type="date" max={payouts.today} bind:value={day}/>
            </div>
          {/if}
          <div class="spread">
            <button onclick={()=>adjust(p)}>{editing===p.id?"恢复预估":"修改实收"}</button>
            <button class="fg-btn" onclick={()=>confirm(p)}>确认到账</button>
          </div>
        {:else}
          <b>待派息</b>
        {/if}
      </section>
    {:else}
      <p>{payouts.pending?"正在查询公告…":"暂无近 30 天待确认或即将派息的分红"}</p>
    {/each}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if missingFeed}<p>部分持仓暂无可用公告</p>{/if}
    {#if rows.some(p=>p.currency==="USD" && p.due)}
      <p>美元按当前参考汇率折算。扣税或延迟到账时，可修改实收金额和日期。</p>
    {/if}
  </div>
</Sheet>
<style>
  .calendar {color:var(--ink);font-size:14px}
  section {padding:16px 0;border-top:1px solid var(--hairline-soft)}
  .spread {display:flex;align-items:center;justify-content:space-between;gap:10px}
  strong {font-size:18px;font-weight:500;overflow-wrap:anywhere}
  b {color:var(--moss);font-weight:500}
  p {font-size:13px;color:var(--ink-muted);margin:8px 0 14px;line-height:1.6}
  .fields {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:8px;margin:4px 0 12px}
  input {min-width:0;width:100%;font-size:15px;padding:9px}
  button:not(.fg-btn) {cursor:pointer;color:var(--sky-deep);font:inherit;background:none;border:0;padding:0;min-height:42px}
  .fg-btn {width:auto;min-height:42px;padding:8px 20px;font-size:14px}
  p[role="alert"] {color:var(--flame)}
</style>
