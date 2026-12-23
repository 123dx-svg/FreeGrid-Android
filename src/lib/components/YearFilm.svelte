<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Capacitor } from "@capacitor/core";
  import { Filesystem, Directory } from "@capacitor/filesystem";
  import { Share } from "@capacitor/share";
  import { popOverlay, pushOverlay } from "../overlay";
  import { drawPage, secondsPerPage } from "../year-film";
  import { yearReview } from "../year-review";
  import type { AnnualReport } from "../annual";
  import { activeProvider, aiReady } from "../ai/config.svelte";
  import { chat } from "../ai/llm";
  import { store } from "../store.svelte";

  let {report,onClose}:{report:AnnualReport;onClose:()=>void}=$props();
  const native=Capacitor.isNativePlatform();
  let sharing=$state(false), amounts=$state(false);
  // 行情刷新时不改变正在翻看的页数，也不改变导出中的持仓统计。
  const assets=untrack(()=>$state.snapshot(store.assets));
  const base=$derived(yearReview(report,{assets,expenses:store.expenses,incomes:store.incomes},sharing,amounts));
  let writing=$state(false), consent=$state(false), lines=$state<string[]>([]), useAI=$state(false);
  const review=$derived.by(()=>{
    if (!base || sharing || !useAI || !lines.length || !aiReady("annual")) return base;
    return {...base,pages:base.pages.map(p=>p.graphic.kind==="letter"
      ? {...p,label:"AI 寄语",graphic:{kind:"letter" as const,lines}} : p)};
  });

  async function writeNote() {
    if (!base || !consent || !aiReady("annual") || writing || sharing) return;
    writing=true;
    consent=false;
    fault="";
    try {
      const r=await chat({messages:[
        {role:"system",content:"写给记账人的年末小笺。只依据给出的生活片段，挑一件小事，用第二人称说一句具体的体谅，再送上一句祝福。中文纯文本，分为三到四行，每行不超过十七个字。不要标题、数字、日期、金额、收益、评价投资水平或投资建议。不要杜撰人物和经历。"},
        {role:"user",content:base.facts.join("。")}
      ],maxTokens:160,temperature:.7});
      if (!mounted) return;
      if (!r.ok || !r.content) {fault="暂时没写好，已保留本机寄语";return;}
      const note=r.content.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean);
      if (note.length<2 || note.length>5 || note.some(s=>s.length>19 || /[0-9¥￥$%<>#*]|收益|盈利|亏损|买入|卖出|加仓|减仓|回报率/.test(s))) {
        fault="寄语格式不合适，已保留本机寄语";
        return;
      }
      lines=note;
      useAI=true;
    } catch {
      fault="暂时无法生成，已保留本机寄语";
    } finally {writing=false;}
  }
  let index=$state(0);
  const total=$derived(review?.pages.length ?? 0);
  const page=$derived(review?.pages[index]);
  const last=$derived(index===total-1);
  let dialog:HTMLDialogElement;
  let canvas=$state<HTMLCanvasElement>();
  let fault=$state(""), recording=$state(false), saving=$state(false), progress=$state(0);
  const active=$derived(recording ? Math.min(total-1,Math.floor(progress*total/100)) : index);
  let mounted=false, frame=0;
  let recorder:MediaRecorder | null=null;
  let stream:MediaStream | null=null;
  const mime=typeof MediaRecorder === "undefined" ? "" :
    ["video/mp4;codecs=avc1.42E01F","video/mp4","video/webm;codecs=vp8","video/webm"]
      .find(m=>MediaRecorder.isTypeSupported(m));
  const supported=mime && typeof HTMLCanvasElement.prototype.captureStream === "function";

  // 入场后静止。只有用户显式导出整段视频时才连续绘制。
  $effect(()=>{
    const deck=review, current=index;
    if (!deck || !canvas || recording) return;
    const ctx=canvas.getContext("2d")!;
    const start=performance.now();
    let anim=0;
    if (sharing || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawPage(ctx,deck,current,1.25);
      return;
    }
    function enter(now:number) {
      const t=Math.min(1.25,Math.max(0,(now-start)/1000));
      drawPage(ctx,deck!,current,t);
      if (t<1.25) anim=requestAnimationFrame(enter);
    }
    enter(start);
    return ()=>cancelAnimationFrame(anim);
  });

  function go(to:number) {
    if (recording || saving || to<0 || to>=total) return;
    if (to!==index && canvas && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.animate?.([
        {opacity:.45,transform:"translateX("+(to>index?14:-14)+"px) scale(.985)"},
        {opacity:1,transform:"none"}
      ],{duration:260,easing:"cubic-bezier(.2,.7,.25,1)"});
    }
    consent=false;
    index=to;
    fault="";
  }
  function advance() { if(total===1) back(); else go(last ? 0 : index+1); }

  let origin:number|null=null, swiped=false;
  function startSwipe(e:PointerEvent) {
    if (!e.isPrimary) return;
    origin=e.clientX;
    swiped=false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function endSwipe(e:PointerEvent) {
    if (!e.isPrimary || origin===null) return;
    const delta=e.clientX-origin;
    origin=null;
    swiped=Math.abs(delta)>36;
    if (swiped) go(index+(delta<0?1:-1));
  }
  function back() {
    if (consent) consent=false;
    else if (sharing) cancelShare();
    else onClose();
  }
  $effect(()=>{
    if (!sharing && !consent) return;
    const id=pushOverlay(back);
    return ()=>popOverlay(id);
  });
  onMount(()=>{
    mounted=true;
    const id=pushOverlay(onClose);
    dialog.showModal();
    dialog.focus();
    function key(e:KeyboardEvent) {
      if (!dialog.open || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key==="Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        back();
      } else if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
        e.preventDefault();
        go(index+(e.key==="ArrowRight"?1:-1));
      }
    }
    function background() {
      if (document.hidden && sharing) cancelShare(recording?"生成已中断，请保持前台重试":"");
    }
    window.addEventListener("keydown",key,true);
    document.addEventListener("visibilitychange",background);
    return ()=>{
      mounted=false;
      window.removeEventListener("keydown",key,true);
      document.removeEventListener("visibilitychange",background);
      popOverlay(id);
      dialog.close();
      release();
    };
  });

  function release() {
    cancelAnimationFrame(frame);
    const current=recorder;
    recorder=null;
    if (current && current.state!=="inactive") current.stop();
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    recording=false;
  }
  function cancelShare(message="") {
    release();
    sharing=false;
    amounts=false;
    fault=message;
  }
  function savePage() {
    if (!review || !canvas || !sharing || saving) return;
    saving=true;
    // 在调用 toBlob 时固定当前页，随后立即收起金额。
    drawPage(canvas.getContext("2d")!,review,index,1.25);
    canvas.toBlob(blob=>{
      if (!mounted) return;
      saving=false;
      if (blob) void save(blob);
      else fault="图片生成失败，请重试";
    },"image/png");
    cancelShare();
  }
  function record() {
    const deck=review;
    if (!deck || !canvas || !sharing || recording || saving) return;
    const duration=deck.pages.length*secondsPerPage;
    const ctx=canvas.getContext("2d")!;
    const failed="视频生成失败，仍可分享单页图片";
    try {
      progress=0;
      drawPage(ctx,deck,0,0);
      stream=canvas.captureStream(24);
      const current=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3_000_000});
      recorder=current;
      const parts:Blob[]=[];
      current.ondataavailable=e=>{ if (e.data.size) parts.push(e.data); };
      current.onerror=()=>{ if (current===recorder) cancelShare(failed); };
      current.onstop=()=>{
        if (current!==recorder) return;
        const result=new Blob(parts,{type:current.mimeType || mime});
        if (!result.size || progress<100) {cancelShare(failed);return;}
        cancelShare();
        void save(result);
      };
      current.start();
      recording=true;
      const start=performance.now();
      let previous=start;
      function step(now:number) {
        const t=(now-start)/1000;
        if (now-previous>=1000/30 || t>=duration) {
          previous=now;
          const slide=Math.min(deck!.pages.length-1,Math.floor(t/secondsPerPage));
          drawPage(ctx,deck!,slide,t-slide*secondsPerPage);
          progress=Math.min(100,Math.floor(t/duration*100));
        }
        if (t>=duration) current.stop();
        else frame=requestAnimationFrame(step);
      }
      frame=requestAnimationFrame(step);
    } catch {cancelShare(failed);}
  }

  async function save(clip: Blob) {
    if (!review || saving) return;
    const extension=clip.type==="image/png"?".png":clip.type.startsWith("video/mp4")?".mp4":".webm";
    const name="FreeGrid-"+review.year+"-"+Date.now()+extension;
    saving=true;
    fault="";
    try {
      if (native) {
        const blob=clip;
        const data=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(",")[1]);
          reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const file=await Filesystem.writeFile({directory:Directory.Cache,path:name,data});
        if (!mounted) return;
        await Share.share({files:[file.uri],dialogTitle:"分享年度回看"});
      } else {
        const link=document.createElement("a");
        link.href=URL.createObjectURL(clip);
        link.download=name;
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }
    } catch {fault="未完成分享，可再次尝试";}
    finally {saving=false;}
  }
</script>

<dialog bind:this={dialog} aria-label="年度回看" oncancel={e=>{e.preventDefault();back();}}>
  {#if review && page}
    <div class="deck">
      <header>
        <button aria-label={sharing?"取消分享":"关闭回看"} onclick={back}>
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <div class="steps" role="group" aria-label={"第 "+(active+1)+" 页，共 "+total+" 页"}>
          {#each review.pages as item,i}
            <button class:seen={i<=active} aria-label={"第 "+(i+1)+" 页，"+item.label}
              aria-current={i===active?"step":undefined} disabled={recording} onclick={()=>go(i)}></button>
          {/each}
        </div>
        <span class="counter">{recording ? progress+"%" : (index+1)+" / "+total}</span>
      </header>
      <div class="viewport">
        <button class="slide" aria-label={total===1?"查看完毕":last?"再看一遍":"点击画面翻页"} disabled={recording || saving}
          onpointerdown={startSwipe} onpointerup={endSwipe} onpointercancel={()=>{origin=null;swiped=false}}
          onclick={e=>{if (!swiped || !e.detail) advance();swiped=false;}}>
          <canvas bind:this={canvas} width="720" height="1280"></canvas>
        </button>
      </div>
      <span class="sr" aria-live="polite">{page.label}。{page.title}{page.value}。{page.subtitle}。{page.detail}。{page.graphic.kind==="letter"?page.graphic.lines.join(" "):""}</span>
      {#if recording}
        <button class="primary" onclick={()=>cancelShare()}>取消生成 · {progress}%</button>
        <small>正在生成完整视频，请保持前台</small>
      {:else if sharing}
        <label><input type="checkbox" bind:checked={amounts}/> 显示金额</label>
        <small>{amounts?"分享内容将包含金额":"已隐藏金额、分类名和备注"}{useAI?" · 分享使用本机寄语":""}</small>
        <div class="options">
          <button class="primary" onclick={savePage}>{native?"分享本页":"下载本页"}</button>
          {#if supported}<button class="secondary" onclick={record}>{native?"分享全片":"下载全片"} · {total*secondsPerPage} 秒</button>{/if}
        </div>
      {:else if consent && aiReady("annual")}
        <small>将以下概括发给 {activeProvider().name}，调用一次模型</small>
        <small>{review.facts.join(" · ")}</small>
        <div class="options">
          <button onclick={back}>取消</button>
          <button class="primary" onclick={writeNote}>生成寄语</button>
        </div>
      {:else}
        {#if page.graphic.kind==="letter" && review.facts.length && aiReady("annual")}
          <button class="write" disabled={writing} onclick={()=>{if(lines.length) useAI=!useAI; else consent=true;}}>
            {writing?"正在写寄语…":lines.length ? (useAI?"查看本机寄语":"查看 AI 寄语") : "✦　请 AI 写一封寄语"}
          </button>
        {/if}
        <footer>
          <button disabled={index===0} onclick={()=>go(index-1)}>上一页</button>
          <button class="primary" onclick={advance}>{total===1?"完成":last?"再看一遍":"下一页　→"}</button>
          <button onclick={()=>{fault="";sharing=true;}} disabled={saving}>{saving?"处理中":"分享"}</button>
        </footer>
        {#if fault}<small role="status">{fault}</small>{/if}
      {/if}
    </div>
  {/if}
</dialog>

<style>
  dialog {inset:0;margin:auto;width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;
    color:#f5f7ff;background:#080c16;overscroll-behavior:contain;overflow:hidden}
  dialog::backdrop {background:#080c16}
  .deck {box-sizing:border-box;display:flex;flex-direction:column;gap:10px;margin:auto;width:min(100%,520px);
    height:100%;padding:max(8px,env(safe-area-inset-top)) 14px max(16px,env(safe-area-inset-bottom));}
  button {color:inherit;font:inherit;cursor:pointer;border:0;background:transparent;min-height:44px;padding:0;
    -webkit-tap-highlight-color:transparent;touch-action:manipulation}
  button:focus-visible {outline:2px solid #8dd5ff;outline-offset:2px}
  button:disabled:not(.slide) {opacity:.34;cursor:default}
  header,footer,.options,.steps {display:flex;align-items:center}
  header {gap:6px}
  header>button {width:44px;display:grid;place-items:center}
  .counter {width:44px;text-align:center;font-size:13px;color:#cad4e8;font-variant-numeric:tabular-nums}
  header svg {width:22px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .steps {flex:1}
  .steps button {flex:1;padding:0 2px}
  .steps button::after {display:block;content:"";border-radius:3px;height:3px;background:#333b51}
  .steps .seen::after {background:#99bfe9}
  .steps [aria-current]::after {background:#ffdb9e}
  .viewport {flex:1;min-height:0;display:grid;grid-template:100% / 100%;place-items:center;container-type:size}
  .slide {height:100%;max-height:177.7778cqw;aspect-ratio:9/16;max-width:100%;touch-action:pan-y;user-select:none;
    padding:0;display:block;border-radius:24px;overflow:hidden;position:relative}
  canvas {position:absolute;inset:0;width:100%;height:100%}
  .slide::after {content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px #ffffff1c}
  .write {color:#f9d69f;background:#ffffff0b;font-size:14px;border-radius:20px}
  footer,.options {justify-content:space-between;gap:10px;font-size:15px}
  footer button:not(.primary) {flex:1;color:#d7dfef}
  .primary,.secondary {padding:0 15px;border-radius:24px;font-weight:600}
  .primary {background:#f9d69f;color:#1b1c27}
  footer .primary {flex:1.6}
  .options button {flex:1;white-space:nowrap}
  .secondary {background:#232c42;color:#f0f4ff}
  label {display:flex;align-items:center;justify-content:center;gap:6px;min-height:36px;cursor:pointer}
  input {accent-color:#f9d69f;width:18px;height:18px}
  small {text-align:center;color:#bcc9de}
  .sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
</style>
