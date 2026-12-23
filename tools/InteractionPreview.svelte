<script>
  import { sampleLedger } from './sample-ledger.mjs';
  import { freedomDays, daysBetween } from '../src/lib/freedom-math';
  import { EXPENSE_CATEGORIES, INCOME_SOURCES } from '../src/lib/models';

  const today = new Date();
  const sample = sampleLedger(today);
  const dateKey = (offset=0) => {
    const d = new Date(today.getFullYear(),today.getMonth(),today.getDate()+offset);
    return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  };
  const day = s => s===dateKey() ? '今天' : s===dateKey(-1) ? '昨天' : s.slice(5).replace('-',' 月 ')+' 日';
  const money = n => (n<0?'−':'')+'¥'+(Math.abs(n)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const initial = [...sample.expenses,...sample.incomes].map((r,id)=>({
    id, date:r.date, title:r.note, cat:r.category || r.source, value:Math.round(r.amount*100)*(r.category?-1:1), stamp:+new Date(r.created_at)
  }));
  const sum = list => list.reduce((n,t)=>n+t.value,0);
  const opening = Math.round((sample.assets.total-12000)*100)-sum(initial);
  let rows = $state(initial);
  let cash = $derived(opening+sum(rows));
  let worth = $derived(cash+1200000-50000);
  let spent = $derived(-sum(rows.filter(t=>t.value<0)));
  let span = $derived(Math.max(60,...rows.map(t=>daysBetween(new Date(t.date+'T12:00:00'),today)+1)));
  let days = $derived(freedomDays(worth,spent/span,1000));
  const paths={
    assets:'M3 7h18v13H3z M3 7l14-4v4 M21 11h-6v5h6 M17 13.5h.1',
    history:'M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h6',
    check:'M12 2l9 5-2 10-7 5-7-5L3 7z M8 12l3 3 5-6',
    add:'M12 5v14 M5 12h14',close:'M6 6l12 12 M6 18L18 6',
    right:'M9 5l7 7-7 7', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
    tick:'M5 12l4 4L19 6', back:'M21 5H8l-6 7 6 7h13z M11 9l6 6 M11 15l6-6',
    hide:'M3 3l18 18 M9 5a11 11 0 0 1 12 7l-3 4 M5 7l-3 5q5 9 14 6',
    show:'M2 12q10-15 20 0-10 15-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    pen:'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
  };
  const sections = [
    ['资产','看钱在哪里','点资产、现金或负债，星环和明细一起变化。右上角可隐藏金额。'],
    ['流水','从异常支出找到那一笔','点近七天的柱子查当天流水。也可以搜「机场」，点记录改金额，再撤销。'],
    ['自检','每周只做三件事','核对现金、复查最大支出、预演备份。完成一项，就点亮一颗星。'],
    ['记账','单手连记两笔','试着输入 32.8，选「饮食」，点「再记一笔」。下一笔会沿用分类和日期。']
  ];
  let tab=$state(0), bucket=$state(-1), masked=$state(false), main;
  let filter=$state(0), query=$state(''), focusDay=$state(''), limit=$state(20);
  let editor=$state(false), editing=$state(null), removing=$state(false);
  let replaceAmount=$state(false), amount=$state(''), income=$state(false), note=$state(''), date=$state(dateKey()), category=$state('饮食'), more=$state(false);
  let notice=$state(''), undo=$state(null), timeout;
  let done=$state([false,false,false]), task=$state(-1);
  let progress=$derived(done.filter(Boolean).length);
  let largest=$derived(rows.filter(t=>t.value<0 && t.date>=dateKey(-6)).sort((a,b)=>a.value-b.value)[0]);
  let tasks=$derived([
    ['核对现金',money(cash),'试着核对这笔模拟余额。正式版可在此进入现金校准。','金额一致'],
    ['复查近 7 天最大支出',largest ? largest.title+' · '+money(-largest.value) : '近七天暂无支出',largest ? day(largest.date)+' · '+largest.cat+'，金额和分类是否正确？' : '本周还没有消费记录。','已核对'],
    ['检查备份','本机备份演练','模拟账本有 '+rows.length+' 笔流水。正式版从这里进入完整备份，本次演练不会写入文件。','完成演练']
  ]);
  let buckets=$derived([
    ['资产',1200000,'#f1c773','一年期定期','年化 1.8% · 未计入现金'],
    ['现金',cash,'#83cfff','可用现金','每笔收入和支出都会更新余额'],
    ['负债',-50000,'#f29986','信用卡','已从净值中扣除']
  ]);
  let ratio=$derived(1200000/(1200000+Math.max(0,cash)));
  const shown = n=>masked?'••••••':money(n);
  let visible=$derived(rows.filter(t=>(!focusDay || t.date===focusDay) && (!filter || (filter===1?t.value<0:t.value>0)) &&
    (t.title+t.cat+money(t.value).replaceAll(',','')).toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date)||b.stamp-a.stamp||b.id-a.id));
  let week=$derived(Array.from({length:7},(_,i)=>{
    const date=dateKey(i-6);
    return {date,total:-sum(rows.filter(t=>t.date===date&&t.value<0))};
  }));
  let peak=$derived(Math.max(1,...week.map(t=>t.total)));
  let cats=$derived(income?INCOME_SOURCES:['饮食','交通','购物','日用',...EXPENSE_CATEGORIES.filter(c=>!['饮食','交通','购物','日用'].includes(c))]);
  let value=$derived(Math.round(Number(amount)*100)*(income?1:-1));
  let impact=$derived.by(()=>{
    const after=freedomDays(worth+value-(editing?.value??0),(spent+Math.max(0,-value)-Math.max(0,-(editing?.value??0)))/span,1000);
    return Math.trunc(after)-Math.trunc(days);
  });
  function go(i) {
    if(i===3){if(!editor)open();return}
    editor=false;tab=i;main.scrollTop=0;
  }
  function open(row=null) {
    editor=true;editing=row;replaceAmount=!!row;removing=false;more=false;
    amount=row?(Math.abs(row.value)/100).toFixed(2):'';
    income=row?row.value>0:false;note=row?.title??'';category=row?.cat??'饮食';date=row?.date??dateKey();
  }
  function key(k){
    if(replaceAmount){amount='';replaceAmount=false;if(k==='退格')return}
    if(k==='退格'){amount=amount.slice(0,-1);return}
    const next=(amount+k).replace(/^0(?=\d)/,'');
    if(/^\d{0,7}(\.\d{0,2})?$/.test(next))amount=next==='.'?'0.':next;
  }
  function report(text,previous){
    const checks = done.slice();
    done[0]=done[1]=false;
    clearTimeout(timeout);notice=text;
    undo=()=>{rows=previous;done=checks;notice='';editor=false};
    timeout=setTimeout(()=>notice='',4500);
  }
  function save(again=false){
    if(!value || !date || date>dateKey() || date<sample.first_record_date)return;
    const old=rows;
    const entry={id:editing?.id??Date.now(),date,value,cat:category,title:note.trim()||category,stamp:editing?.stamp??Math.max(Date.now(),...old.map(t=>t.stamp+1))};
    const previous=editing;
    rows=editing ? old.map(t=>t.id===entry.id?entry:t) : [entry,...old];
    if(again){open();income=entry.value>0;category=entry.cat;date=entry.date}
    else {editor=false;if(!previous){query='';filter=0;focusDay='';go(1)}}
    report((previous?'已修改':'已记入')+' · '+money(entry.value),old);
  }
  function remove(){
    const old=rows;rows=old.filter(t=>t.id!==editing.id);
    editor=false;report('已删除 · '+editing.title,old)
  }
  function shortcuts(e){
    if(!editor||e.target instanceof HTMLInputElement)return;
    if(e.key==='Escape'){editor=false;return}
    if(removing)return;
    if(e.key==='Enter' && !(e.target instanceof HTMLButtonElement))save();
    if(/^[\d.]$/.test(e.key)||e.key==='Backspace')key(e.key==='Backspace'?'退格':e.key)
  }
</script>
<svelte:window onkeydown={shortcuts}/>
{#snippet icon(name,size=20)}
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
{/snippet}
<div class="stage">
  <aside>
    <div class="brand"><span>✦</span> 自由日记　/　交互提案</div>
    <h1>记得快，也查得清。</h1>
    <p class="intro">四个可操作的场景，共用一份模拟账本。<br/>所有改动仅在本页有效，刷新即可还原。</p>
    {#each sections as s,i}
      <button class="choice" class:active={editor?i===3:tab===i} onclick={()=>go(i)}>
        <span class="index">0{i+1}</span><strong>{s[0]}</strong><span>{s[1]}</span>{@render icon('right',15)}
      </button>
    {/each}
    <div class="tip">{editor&&editing?'直接输入新金额，保存后可在提示条里撤销。删除记录需要再次确认。':sections[editor?3:tab][2]}</div>
    <a href="./mobile-preview.html">返回现有版本预览 ↗</a>
  </aside>
  <div class="preview-label">模拟账本 · 刷新还原<a href="./mobile-preview.html">返回现有版本 ↗</a></div>
  <div class="phone">
    <main bind:this={main} inert={editor}>
      {#if tab===0}
        <header><div><small>ASSETS</small><h2>我的资产</h2></div><button class="round" aria-label={masked?'显示金额':'隐藏金额'} onclick={()=>masked=!masked}>{@render icon(masked?'hide':'show')}</button></header>
        <section class="cosmos">
          <div class="disc">
            <svg class="rings" viewBox="0 0 300 270" aria-hidden="true">
              <circle cx="150" cy="135" r="127" stroke="#6783ab70" stroke-dasharray="1 6"/>
              <circle cx="150" cy="135" r="117" stroke="#98cbff32"/>
              <g transform="rotate(-90 150 135)" stroke-width="8" stroke-linecap="round">
                <circle cx="150" cy="135" r="105" stroke="#f1c773" opacity={bucket===-1||bucket===0?1:.2} pathLength="100" stroke-dasharray={Math.max(0,ratio*100-2)+' 100'}/>
                <circle cx="150" cy="135" r="105" stroke="#83cfff" opacity={bucket===-1||bucket===1?1:.2} pathLength="100" stroke-dashoffset={-100*ratio} stroke-dasharray={Math.max(0,98-100*ratio)+' 100'}/>
                <circle cx="150" cy="135" r="93" stroke="#f29986" opacity={bucket===-1||bucket===2?1:.22} stroke-width="4" pathLength="100" stroke-dasharray={Math.min(100,50000/(1200000+Math.max(0,cash))*100)+' 100'}/>
              </g>
              <g class="sat"><circle cx="267" cy="135" r="3" fill="#ddf4ff"/></g>
            </svg>
            {#key bucket}
              <button class="core" onclick={()=>bucket=bucket===-1?0:-1}>
                <span>{bucket<0?'当前净值':buckets[bucket][0]}</span>
                <b>{shown(bucket<0?worth:buckets[bucket][1])}</b>
                <span>{bucket<0?(masked?'已隐藏':'约 '+Math.trunc(days)+' 天自由'):'返回净值 ↗'}</span>
              </button>
            {/key}
          </div>
          <div class="parts">
            {#each buckets as b,i}
              <button class:selected={bucket===i} style={'--c:'+b[2]} onclick={()=>bucket=bucket===i?-1:i}>
                <span><i></i>{b[0]}</span><strong>{shown(b[1])}</strong>
              </button>
            {/each}
          </div>
          <p class="legend">外环显示资产与现金占比，内环显示负债占总资产的比例</p>
        </section>
        <section class="panel">
          <h3>{bucket<0?'净值构成':buckets[bucket][0]+'明细'}</h3>
          {#each buckets as b,i}
            {#if bucket<0||bucket===i}
              <button class="row" onclick={()=>bucket=bucket===i?-1:i}><span class="tag" style={'color:'+b[2]}>{@render icon(['assets','history','check'][i])}</span><span class="grow">{b[3]}<em>{b[4]}</em></span><b>{shown(b[1])}</b>{@render icon('right',14)}</button>
            {/if}
          {/each}
        </section>
      {:else if tab===1}
        <header><div><small>HISTORY</small><h2>收支流水</h2></div><span class="muted">{visible.length} 笔</span></header>
        <section class="panel">
          <div class="spread"><h3>{focusDay?day(focusDay):'近 7 天'}支出</h3><b>{money(week.filter(t=>!focusDay||t.date===focusDay).reduce((s,r)=>s+r.total,0))}</b></div>
          <div class="bars">
            {#each week as d}
              <button aria-label={d.date+' 支出 '+money(d.total)} class:dim={focusDay&&d.date!==focusDay} onclick={()=>{focusDay=focusDay===d.date?'':d.date;filter=0;query='';limit=20}}>
                <span class="bar" style={'height:'+Math.max(3,d.total/peak*57)+'px'}></span>{d.date===dateKey()?'今':Number(d.date.slice(-2))}
              </button>
            {/each}
          </div>
        </section>
        <label class="search">{@render icon('search',17)}<input placeholder="搜索备注、分类或金额" type="search" bind:value={query} oninput={()=>limit=20}/></label>
        <div class="chips">{#each ['全部','支出','收入'] as f,i}<button class:on={filter===i} onclick={()=>{filter=i;limit=20}}>{f}</button>{/each}{#if focusDay}<button onclick={()=>focusDay=''}>{day(focusDay)} ×</button>{/if}</div>
        {#each visible.slice(0,limit) as r,i (r.id)}
          {#if i===0||visible[i-1].date!==r.date}<div class="day">{day(r.date)}</div>{/if}
          <button class="row" onclick={()=>open(r)}><span class="tag" class:gold={r.value>0}>{r.cat[0]}</span><span class="grow">{r.title}{#if r.title!==r.cat}<em>{r.cat}</em>{/if}</span><b class:gold={r.value>0}>{r.value>0?'+':''}{money(r.value)}</b>{@render icon('right',13)}</button>
        {:else}<p class="muted">没有匹配的流水</p>{/each}
        {#if visible.length>limit}<button class="more" onclick={()=>limit+=30}>显示更多</button>{/if}
      {:else}
        <header><div><small>CHECKLIST</small><h2>每周自检</h2></div><span class="muted">近 7 天</span></header>
        <section class="cosmos flight">
          <div class="chart">
            <svg viewBox="0 0 320 145" aria-hidden="true">
              <path d="M36 108L158 78L280 28" fill="none" stroke="#617894" stroke-dasharray="3 4"/>
              <path class="lit" d="M36 108L158 78L280 28" fill="none" stroke="#ffc976" stroke-width="2" pathLength="2" stroke-dasharray="2" stroke-dashoffset={progress===3?0:progress===2?1:2}/>
              {#each [[36,108],[158,78],[280,28]] as pt,i}
                <g transform={'translate('+pt.join(' ')+')'} class:shine={progress>i}>
                  <circle r="18" stroke="currentColor" fill="#162438"/>
                  <path d="M0-13 Q1-1 12 0 Q1 1 0 13 Q-1 1-12 0 Q-1-1 0-13" fill="currentColor"/>
                </g>
              {/each}
            </svg>
          </div>
          <div class="spread"><h3>{progress===3?'本周自检完成':'已完成 '+progress+' 项'}</h3><b class="gold">{progress} / 3</b></div>
        </section>
        <section class="panel">
          {#each tasks as t,i}
            <button class="row" aria-expanded={task===i} onclick={()=>task=task===i?-1:i}>
              <span class="tag" class:gold={done[i]}>{#if done[i]}{@render icon('tick')}{:else}0{i+1}{/if}</span>
              <span class="grow">{t[0]}<em>{t[1]}</em></span>{@render icon('right',15)}
            </button>
            {#if task===i}
              <div class="task"><p>{t[2]}</p><button class="primary" onclick={()=>{done[i]=!done[i];task=-1}}>{done[i]?'撤销完成':t[3]}</button></div>
            {/if}
          {/each}
        </section>
        <p class="muted">本次只演示自检流程，不会创建真实备份。</p>
      {/if}
    </main>
    <nav inert={editor}>
      {#each ['assets','history','check'] as name,i}
        <button class:current={tab===i} onclick={()=>go(i)}>{@render icon(name)}{sections[i][0]}</button>
      {/each}
      <button class="new" onclick={()=>open()}>{@render icon('add')}记一笔</button>
    </nav>
    {#if editor}
      <button aria-label="关闭面板" class="shade" onclick={()=>editor=false}></button>
      <section class="sheet" role="dialog" aria-label={editing?'修改流水':'记一笔'}>
        <div class="spread">
          <div class="chips">{#each ['支出','收入'] as kind,i}<button class:on={income===!!i} disabled={!!editing} onclick={()=>{income=!!i;category=income?'工资':'饮食'}}>{kind}</button>{/each}</div>
          <button class="round" aria-label="关闭" onclick={()=>editor=false}>{@render icon('close',17)}</button>
        </div>
        <div class="amount"><span>¥</span><strong class:highlight={replaceAmount}>{amount||'0'}</strong>{#if amount && !removing}<button aria-label="清空金额" onclick={()=>{amount='';replaceAmount=false}}>{@render icon('close',16)}</button>{/if}</div>
        <div class="impact">{replaceAmount?'直接输数字替换金额，也可以只改分类或备注':!value?'输入金额，预览自由时间变化':!impact?'预计自由天数不变':'预计自由时间 '+(impact>0?'+':'')+impact+' 天'}</div>
        {#if removing}
          <p>确认删除这笔{category}记录？现金将变为 {money(cash-editing.value)}。</p>
          <div class="actions"><button onclick={()=>removing=false}>取消</button><button class="primary" onclick={remove}>确认删除</button></div>
        {:else}
          <div class="chips cats">
            {#each more?cats:cats.slice(0,4) as c}<button class:on={category===c} onclick={()=>category=c}>{c}</button>{/each}
            <button onclick={()=>more=!more}>{more?'收起':cats.slice(0,4).includes(category)?'更多':category+' ▾'}</button>
          </div>
          <div class="inputs"><input aria-label="备注" placeholder="＋ 备注" bind:value={note}/><input aria-label="日期" type="date" bind:value={date} min={sample.first_record_date} max={dateKey()}/></div>
          <div class="pad">{#each ['1','2','3','4','5','6','7','8','9','.','0','退格'] as k}
            <button aria-label={k} onclick={()=>key(k)}>{#if k==='退格'}{@render icon('back')}{:else}{k}{/if}</button>
          {/each}</div>
          <div class="actions">
            {#if editing}<button class="danger" onclick={()=>removing=true}>删除</button>{:else}<button disabled={!value||!date||date>dateKey()||date<sample.first_record_date} onclick={()=>save(true)}>再记一笔</button>{/if}
            <button class="primary" disabled={!value||!date||date>dateKey()||date<sample.first_record_date} onclick={()=>save()}>{editing?'保存修改':'记好了'}</button>
          </div>
        {/if}
      </section>
    {/if}
    {#if notice}<div class="toast" class:high={editor} role="status">{notice}<button onclick={undo}>撤销</button></div>{/if}
  </div>
</div>

<style>
  @import './interaction-preview.css';
</style>
