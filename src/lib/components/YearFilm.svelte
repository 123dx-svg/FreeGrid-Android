<script lang="ts">
  import { onMount } from "svelte";
  import { Capacitor } from "@capacitor/core";
  import { Filesystem, Directory } from "@capacitor/filesystem";
  import { Share } from "@capacitor/share";
  import { drawFilm, duration, yearFilm } from "../year-film";
  import type { AnnualReport } from "../annual";
  import Sheet from "./Sheet.svelte";

  let {report,onClose}:{report:AnnualReport;onClose:()=>void}=$props();
  const native=Capacitor.isNativePlatform();
  let sharing=$state(false), amounts=$state(false);
  const film=$derived(yearFilm(report,sharing && amounts));
  let canvas:HTMLCanvasElement;
  let time=$state(0), playing=$state(false), recording=$state(false), saving=$state(false);
  let fault=$state("");
  let mounted=false;
  let frame=0, last=0;
  let recorder:MediaRecorder | null=null;
  let stream:MediaStream | null=null;
  const mime=typeof MediaRecorder === "undefined" ? "" :
    ["video/mp4;codecs=avc1.42E01F","video/mp4","video/webm;codecs=vp8","video/webm"]
      .find(m=>MediaRecorder.isTypeSupported(m));
  const supported=mime && typeof HTMLCanvasElement.prototype.captureStream === "function";

  function paint() {
    if (film) drawFilm(canvas.getContext("2d")!,film,time);
  }
  function pause() {
    cancelAnimationFrame(frame);
    playing=false;
  }
  function step(now:number) {
    if (!playing) return;
    if (now-last>=1000/30 || now-last>=duration*1000-time*1000) {
      time=Math.min(duration,time+(now-last)/1000);
      last=now;
      paint();
    }
    if (time>=duration) {
      pause();
      if (recorder?.state==="recording") recorder.stop();
    } else frame=requestAnimationFrame(step);
  }
  function play() {
    pause();
    if (time>=duration) time=0;
    paint();
    playing=true;
    last=performance.now();
    frame=requestAnimationFrame(step);
  }
  function release() {
    const current=recorder;
    recorder=null;
    if (current && current.state!=="inactive") current.stop();
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    recording=false;
  }
  function shareOptions() {
    pause();
    fault="";
    amounts=false;
    sharing=true;
  }
  function abort(message="") {
    pause();
    release();
    sharing=false;
    amounts=false;
    fault=message;
    if (mounted) paint();
  }
  onMount(()=>{
    mounted=true;
    time=1.5;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) paint();
    else {time=0;play();}
    function background() {
      if (document.hidden) abort(recording ? "生成已中断，请保持前台重试" : "");
    }
    document.addEventListener("visibilitychange",background);
    return ()=>{
      mounted=false;
      document.removeEventListener("visibilitychange",background);
      abort();
    };
  });

  function record() {
    pause();
    fault="";
    time=0;
    const failed="无法生成视频，请尝试更新系统 WebView 或使用桌面浏览器";
    try {
      paint();
      stream=canvas.captureStream(24);
      const current=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3_000_000});
      recorder=current;
      const parts:Blob[]=[];
      current.ondataavailable=e=>{ if (e.data.size) parts.push(e.data); };
      current.onerror=()=>{ if (current===recorder) abort(failed); };
      current.onstop=()=>{
        if (current!==recorder) return;
        const result=new Blob(parts,{type:current.mimeType || mime});
        release();
        if (!result.size || time<duration) {abort(failed);return;}
        time=1.5;
        abort();
        void save(result);
      };
      current.start();
      recording=true;
      play();
    } catch {abort(failed);}
  }

  async function save(clip: Blob) {
    if (!film || saving) return;
    const name="FreeGrid-"+film.year+"-"+Date.now()+(clip.type.startsWith("video/mp4")?".mp4":".webm");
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

<Sheet open title={sharing ? "分享年度回看" : report.yearLabel+" · 年度回看"} onClose={()=>sharing ? abort() : onClose()}>
  <div class="film">
    <canvas bind:this={canvas} width="720" height="1280" aria-label="年度收支回看">
      {film?.scenes.flat().join(" ")}
    </canvas>
    <div class="player">
      <button disabled={recording} onclick={()=>playing ? pause():play()}>{playing?"暂停":time>=duration?"重播":"播放"}</button>
      <input aria-label="回看进度" type="range" min="0" max={duration} step=".01" value={time} disabled={recording}
        oninput={e=>{pause();time=e.currentTarget.valueAsNumber;paint();}}/>
      <span class="num">{Math.floor(time)} / {duration}s</span>
    </div>
    {#if recording}
      <button class="action" onclick={()=>abort()}>取消生成 · {Math.floor(time/duration*100)}%</button>
      <small>正在本机生成，请保持前台</small>
    {:else if sharing}
      <label><input type="checkbox" checked={amounts}
        onchange={e=>{amounts=e.currentTarget.checked;pause();time=6;paint();}}/> 显示金额</label>
      <small>{amounts?"视频将包含收支金额":"仅显示笔数、月份和比例，不含备注"}</small>
      <div class="choices">
        <button onclick={()=>abort()}>取消</button>
        <button class="action" onclick={record}>{native?"生成并分享":"生成并下载"}</button>
      </div>
    {:else if supported}
      <button class="action" disabled={saving} onclick={shareOptions}>{saving?"处理中…":"分享视频"}</button>
    {:else}
      <small>当前设备仅支持预览</small>
    {/if}
    {#if fault}<small role="status">{fault}</small>{/if}
  </div>
</Sheet>

<style>
  .film {display:grid;justify-items:center;gap:10px;font-size:14px}
  canvas {width:min(100%,28vh,310px);aspect-ratio:9/16;border-radius:18px;height:auto}
  .player {width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px}
  button {font:inherit;background:none;color:var(--sky);border:none;cursor:pointer;padding:8px 4px}
  input {accent-color:var(--sky)}
  input[type=range] {flex:1;min-width:0;width:0}
  .num,small {font-size:12px;color:var(--ink-muted)}
  label {display:flex;gap:5px;align-items:center;min-height:36px;cursor:pointer}
  .choices {display:grid;grid-template-columns:1fr 2fr;gap:10px;width:100%}
  .action {border-radius:20px;width:100%;background:var(--sky);color:#10192a;padding:12px;font-weight:600}
</style>
