<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Sheet from "./Sheet.svelte";
  import { localDayKey } from "../currency";
  import { store, saveStatus, saveHolding, removeAssetItem, updateAssetItem } from "../store.svelte";
  import { market, lookupSecurity } from "../market.svelte";
  import { fxState, refreshDailyFxRates } from "../fx.svelte";
  import { securities, valuation, instrument, normalizeCode, shareAmount, type Quote } from "../holdings";

  let {id, onClose, onManual}:{id:string|null;onClose:()=>void;onManual?:()=>void}=$props();
  const original = untrack(()=>store.assets.assetItems.find(a=>a.id===id));
  const old = original?.holding;
  let query = $state(original && !old ? normalizeCode(original.name) : "");
  let selected = $state<Quote|null>(old ? {...old} : null);
  const inputNumber = (n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:8,useGrouping:false});
  let shares = $state(old ? inputNumber(old.shares) : "");
  let cost = $state(old?.cost ? inputNumber(old.cost) : "");
  const lastChange = old?.changes?.at(-1);
  const todayChange = lastChange?.day===localDayKey() ? lastChange : undefined;
  let recurring = $state(!!todayChange?.recurring);
  let confirmRemove = $state(false);
  let err = $state("");
  let busy = $state(false);
  let sequence = 0;
  onDestroy(()=>{sequence++});

  const quote = $derived.by(()=>{
    if (!selected) return null;
    const fresh = market.prices[selected.code];
    return fresh && fresh.asOf >= selected.asOf ? fresh : selected;
  });
  const s = $derived(quote && instrument(quote.code,quote.kind));
  const units = $derived(shareAmount(shares));
  const increasing = $derived(!!old && !!units && units>(todayChange?.before??old.shares));
  const price = $derived(cost.trim() ? shareAmount(cost) : undefined);
  const candidate = $derived(quote && units && price!==null ? {
    code:quote.code,kind:quote.kind,label:quote.label,price:quote.price,previous:quote.previous,
    asOf:quote.asOf,shares:units,cost:price
  } : null);
  const value = $derived(candidate ? valuation(candidate,fxState.rates) : null);
  const duplicate = $derived(s && store.assets.assetItems.some(a=>a.id!==id && a.holding?.code===s?.code));

  function reset(){
    sequence++;
    selected=null;
    shares=""; cost=""; err=""; busy=false;
  }
  async function search(input:string){
    const code=normalizeCode(input);
    reset();
    if (!code) {err="请输入沪深六位代码或美股代码，如 510300、AAPL。"; return}
    const request=sequence;
    query=code;
    busy=true;
    try {
      const match=await lookupSecurity(code);
      if (request!==sequence) return;
      if (!match) {err="未查到可用报价，请核对代码或改用手动市值。";return}
      selected=match;
      if (instrument(code)?.currency==="USD") void refreshDailyFxRates(true);
    } catch {
      if (request===sequence) err="查询失败，请检查网络后重试。";
    } finally { if (request===sequence) busy=false }
  }
  function save(){
    if (!candidate || !value || duplicate || !s) return;
    const name = original?.name || s.code+" · "+(candidate.label || s.name);
    if (saveHolding(id,candidate,fxState.rates,name,increasing ? recurring : undefined)) onClose();
    else err=saveStatus.error || "保存失败，请检查估值和持仓";
  }
  function stop(){
    if (!original) return;
    updateAssetItem(original.id,{amount:original.amount});
    if (!saveStatus.error) onClose();
    else err=saveStatus.error;
  }
</script>
<Sheet open title={old ? "编辑持仓" : original ? "关联持仓" : "添加持仓"} {onClose}>
  <div class="editor">
    {#if !old && !selected}
      <form onsubmit={e=>{e.preventDefault();void search(query)}}>
        <input class="fg-input" aria-label="证券代码" type="search" placeholder="沪深或美股代码" maxlength="12" autocomplete="off"
          spellcheck="false" autocapitalize="characters" enterkeyhint="search" value={query}
          oninput={e=>{query=e.currentTarget.value;reset()}} />
        <button class="lookup" disabled={busy || !query.trim()}>{busy?"查询中":"搜索"}</button>
      </form>
      <div class="symbols">
        {#each securities as item}
          <button onclick={()=>search(item.code)}>{item.code}</button>
        {/each}
      </div>
    {/if}
    {#if !selected && onManual}
      <button onclick={onManual}>手动填写市值</button>
    {/if}
    {#if quote && s}
      <div class="quote">
        <div><strong>{s.code}</strong><small>{quote.label || s.name} · {s.type}</small></div>
        <div><strong>{s.currency==="CNY"?"¥":"US$"}{quote.price}</strong>
          <small>{s.currency==="USD"?"纽约":s.ticker.startsWith("sz")?"深圳":"上海"} {quote.asOf.slice(5,16)}</small></div>
      </div>
      {#if !old}
        <button class="change" onclick={reset}>换一个代码</button>
      {/if}
      {#if duplicate}
        <p class="warn">已持有 {s.code}，点持仓列表里的这笔即可修改股数。</p>
      {:else}
        <div class="inputs">
          <label class="field">股数
            <input class="fg-input qty" aria-label="股数" inputmode="decimal" placeholder="0" bind:value={shares}/>
          </label>
          <label class="field">每股成本（选填）
            <input class="fg-input" aria-label="每股成本" inputmode="decimal" placeholder={s.currency==="USD"?"US$":"¥"} bind:value={cost}/>
          </label>
        </div>
        {#if increasing}
          <label class="recurring"><input type="checkbox" bind:checked={recurring}/>今日增持属于定投</label>
        {/if}
        <div class="estimate">折合市值<strong>{value ? value.amount===0 ? "不足 ¥0.01" : "¥"+value.amount.toLocaleString("zh-CN",{maximumFractionDigits:2}) : "—"}</strong></div>
        {#if original && !old}
          <small>替换「{original.name || original.type}」的手动估值，现金不变。</small>
        {/if}
        {#if s.currency==="USD" && !fxState.rates}
          <p class="warn">{fxState.status==="checking"?"美元汇率查询中…":"暂缺美元汇率"} {#if fxState.status!=="checking"}<button onclick={()=>refreshDailyFxRates(true)}>重试</button>{/if}</p>
        {:else if shares && !units}<p class="warn">股数须大于零，最多保留 8 位小数。</p>
        {:else if price===null}<p class="warn">每股成本请填写正数或留空。</p>
        {:else if units && !value}<p class="warn">请检查股数及金额是否在有效范围内。</p>{/if}
        <button class="fg-btn" disabled={!value || busy || market.busy} onclick={save}>保存持仓</button>
      {/if}
    {/if}
    {#if err}<p class="warn" role="alert">{err}</p>{/if}
    {#if old}
      {#if confirmRemove}
        <p>删除会从净值移除该持仓，不会自动增加现金。</p>
        <div class="actions"><button onclick={()=>confirmRemove=false}>取消</button><button class="warn" onclick={()=>{
          if (id) removeAssetItem(id);
          if (!saveStatus.error) onClose(); else err=saveStatus.error;
        }}>确认删除</button></div>
      {:else}
        <div class="actions"><button onclick={stop}>转为手动市值</button><button class="warn" onclick={()=>confirmRemove=true}>删除持仓</button></div>
      {/if}
    {/if}
  </div>
</Sheet>
<style>
  .editor {display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
  button:not(.fg-btn) {border:none;background:none;font:inherit;color:var(--ink-muted);cursor:pointer;min-height:42px;font-size:14px}
  form,.symbols,.quote,.estimate,.actions {display:flex;align-items:center;justify-content:space-between;gap:8px}
  input {min-width:0;width:100%;font-size:17px}
  button.lookup:not(.fg-btn) {background:var(--sky-deep);color:var(--paper);padding:0 15px;border-radius:16px;flex:none}
  button:disabled {opacity:.55}
  .symbols {flex-wrap:wrap;gap:5px}
  .symbols button:not(.fg-btn) {padding:0 6px;background:var(--paper);border-radius:13px;flex:1;font-size:13px}
  .quote {align-items:flex-start}
  .quote div {min-width:0;overflow-wrap:anywhere}
  .quote div:last-child {text-align:right;flex:none}
  .quote strong {font:500 20px var(--font-rounded)}
  small,p,.field,.estimate {display:block;color:var(--ink-muted);font-size:13px;line-height:1.6;margin:0}
  .estimate {display:flex}
  .estimate strong {color:var(--sky-deep);font-size:21px;overflow-wrap:anywhere}
  .inputs {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .inputs input {margin-top:6px;font-size:19px}
  button.change:not(.fg-btn) {text-align:left;color:var(--sky-deep);padding:0;margin:-8px 0}
  .recurring {display:flex;align-items:center;gap:8px;font-size:14px;min-height:38px;cursor:pointer}
  .recurring input {width:18px;height:18px;accent-color:var(--sky-deep)}
  .actions button {flex:1;min-width:0}
  .warn {color:var(--flame)!important}
</style>
