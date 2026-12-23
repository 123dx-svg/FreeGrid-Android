<script lang="ts">
  import Sheet from "./Sheet.svelte";
  import { androidUpdateState as update, checkForAndroidUpdate, dismissAndroidUpdate,
    installAndroidUpdate, isAndroid, updatePreview } from "../android-updater.svelte";
  import { downloadPercent } from "../android-update-utils";

  // 只在本地开发预览中提供演示。演示值不进入安卓下载状态。
  let demo=$state<number|null>(null);
  const bytes=$derived(demo===null ? update.bytes : 81920*demo);
  const size=$derived(demo===null ? update.total : 8192000);
  const percent=$derived(downloadPercent(bytes,size));
  const mb=(n:number)=>(n/1048576).toFixed(2)+" MB";
  const downloading=$derived(update.status==="downloading" || demo!==null);
  const busy=$derived(["checking","authorizing","downloading","verifying","installing"].includes(update.status));
  $effect(()=>{
    if (!updatePreview || demo===null || demo>=100) return;
    const id=setTimeout(()=>{if(demo!==null) demo=Math.min(100,demo+2)},120);
    return ()=>clearTimeout(id);
  });
  function close(){ demo=null; dismissAndroidUpdate() }
  function actionLabel() {
    switch (update.status) {
      case "checking":return "检查中…";
      case "authorizing":return "正在检查权限…";
      case "permission":return "允许安装";
      case "downloading":return "正在下载…";
      case "verifying":return "校验安装包…";
      case "installing":return "等待系统确认";
      case "ready":return "继续安装";
      case "error":return "重试";
      default:return update.available ? "下载并安装" : "重新检查";
    }
  }
</script>

<Sheet open={!update.dismissed} title="软件更新" onClose={close}>
  <div class="update-prompt">
    {#if demo!==null}
      <strong>下载进度演示</strong>
      <p>仅演示进度条，不会下载或安装 APK。</p>
    {:else}
      <strong>{update.status==="checking" ? "正在检查 GitHub 发布版本…" : update.available ? "发现新版本 v"+update.version : update.status==="error" ? "检查未完成" : "已是最新版本"}</strong>
      {#if update.current}
        <p>{updatePreview?"安卓预览版本":"当前版本"} v{update.current}{update.version && !update.available ? " · GitHub v"+update.version : ""}</p>
      {/if}
      {#if update.notes.length && !busy}
        <ul>{#each update.notes as note}<li>{note}</li>{/each}</ul>
      {/if}
    {/if}

    {#if downloading || update.status==="verifying" || update.status==="installing" || update.status==="ready"}
      <div class="figures">
        <span>{mb(bytes)}{size>0?" / "+mb(size):""}</span>
        <b>{percent===null ? "下载中" : percent+"%"}</b>
      </div>
      <progress aria-label="下载进度" max="100" value={percent ?? undefined}></progress>
    {/if}
    {#if demo===100}
      <p>演示完成。安卓端会校验安装包，再打开系统安装界面。</p>
    {:else if demo===null}
      {#if update.status==="error"}
        <p role="alert">{update.error}</p>
      {:else if updatePreview}
        <p>Windows 仅供预览，安装请在安卓端进行。</p>
      {:else if update.status==="permission"}
        <p>请允许自由日记安装此来源的应用，授权后返回继续。</p>
      {:else if update.status==="installing" || update.status==="ready"}
        <p>安装包校验通过，请在 Android 系统界面确认安装。</p>
      {:else if update.status==="verifying"}
        <p>正在核对包名、版本和签名…</p>
      {:else if update.status==="downloading"}
        <p>下载完成后将校验安装包，请保持应用运行。</p>
      {:else if update.available}
        <p>从 GitHub 下载{size ? " "+mb(size) : ""}，安装前需系统确认。</p>
      {/if}
    {/if}

    <div class="update-actions" class:demoing={demo!==null}>
      {#if updatePreview && update.status!=="checking" && demo===null}
        <button class="fg-btn" onclick={()=>demo=0}>演示下载进度</button>
      {/if}
      {#if demo===null && (isAndroid || update.status==="error")}
        <button class="fg-btn" disabled={busy} onclick={()=>update.available ? installAndroidUpdate() : checkForAndroidUpdate()}>{actionLabel()}</button>
      {/if}
      <button class="ghostbtn" onclick={close}>{update.status==="downloading"?"收起": demo!==null?"结束演示":update.available?"稍后":"完成"}</button>
    </div>
  </div>
</Sheet>

<style>
  strong {color:var(--sky-deep);font-size:19px;font-weight:500}
  p,ul {color:var(--ink-muted);font-size:13px;line-height:1.65;overflow-wrap:anywhere}
  ul {display:grid;gap:6px;padding-left:18px}
  [role=alert] {color:var(--flame)}
  .figures,.update-actions {display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:20px}
  .figures {font-size:13px;color:var(--ink-muted);font-variant-numeric:tabular-nums}
  b {font-size:16px;color:var(--sky-deep)}
  progress {display:block;width:100%;height:9px;accent-color:var(--sky);margin-top:9px}
  progress[value] {appearance:none;background:var(--mist2);border:0;border-radius:9px;overflow:hidden}
  progress::-webkit-progress-bar {background:var(--hairline)}
  progress::-webkit-progress-value {background:linear-gradient(90deg,#9389f9,#79c8ff,#77dabb);border-radius:9px}
  .demoing {justify-content:flex-end}
  .fg-btn {flex:1;min-width:0;font-size:15px}
  .ghostbtn {background:none;border:none;color:var(--ink-muted);font:inherit;cursor:pointer;min-height:44px}
  @media(prefers-reduced-motion:no-preference){progress::-webkit-progress-value {transition:width .12s linear}}
</style>
