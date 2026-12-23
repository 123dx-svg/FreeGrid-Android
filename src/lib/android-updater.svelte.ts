import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { compareAndroidVersions, latestChannelRelease, releaseApi, releaseUpdate, downloadPercent } from "./android-update-utils";

interface ApkInstallerPlugin {
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<void>;
  openInstaller(options: { path: string }): Promise<void>;
}

const ApkInstaller = registerPlugin<ApkInstallerPlugin>("ApkInstaller");
export const isAndroid = Capacitor.getPlatform()==="android";
export const updatePreview = import.meta.env.DEV && Capacitor.getPlatform()==="web" && !("__TAURI_INTERNALS__" in globalThis);
type Phase="idle"|"checking"|"authorizing"|"permission"|"downloading"|"verifying"|"installing"|"ready"|"uptodate"|"error";
export const androidUpdateState = $state({
  available:false, dismissed:true, current:"", version:"", notes:[] as string[],
  status:"idle" as Phase, error:"", downloadUrl:"", downloadedPath:"",
  bytes:0, total:0, expectedSize:0
});
const update=androidUpdateState;
let lastCheck=0;
let awaitingPermission=false;

export function updateLabel() {
  if (update.status==="checking") return "检查中…";
  if (update.status==="downloading") {
    const pct=downloadPercent(update.bytes,update.total);
    return pct===null ? "下载中…" : "下载中 "+pct+"%";
  }
  if (update.status==="verifying") return "校验中…";
  if (update.status==="installing") return "等待安装";
  if (update.status==="ready") return "继续安装";
  if (update.status==="error") return "重试";
  if (update.available) return "发现 v"+update.version;
  return update.status==="uptodate" ? "已是最新版本" : "检查更新";
}

export function showAndroidUpdate() {
  const wasHidden=update.dismissed;
  update.dismissed=false;
  if (wasHidden && !update.available) void checkForAndroidUpdate();
}

export async function checkForAndroidUpdate():Promise<void> {
  if ((!isAndroid && !updatePreview) || update.available || update.status==="checking") return;
  const silent=update.dismissed;
  update.status="checking";
  update.version="";
  update.error="";
  lastCheck=Date.now();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try {
    if (isAndroid) {
      const { App }=await import("@capacitor/app");
      update.current=(await App.getInfo()).version;
    } else update.current=__ANDROID_VERSION__;
    const response=await fetch(releaseApi, {
      cache:"no-store", credentials:"omit",referrerPolicy:"no-referrer",
      signal:controller.signal,headers:{Accept:"application/vnd.github+json"}
    });
    if (!response.ok) throw Error(String(response.status));
    const release=releaseUpdate(latestChannelRelease(await response.json()),update.current);
    update.version=release.version;
    update.downloadUrl=release.url;
    update.total=update.expectedSize=release.size;
    update.notes=release.notes;
    update.available=!!release.url;
    update.status=update.available ? "idle" : "uptodate";
    if (update.available && silent) update.dismissed=false;
  } catch {
    update.status="error";
    update.error="无法获取 GitHub 发布信息，请检查网络或稍后重试。";
  } finally {clearTimeout(timer)}
}

async function downloadApk() {
  const url=update.downloadUrl;
  const path="FreeGrid-Android-v"+update.version+".apk";
  const directory=Directory.Cache;
  update.status="downloading";
  update.bytes=0;
  update.total=update.expectedSize;
  const listener=await Filesystem.addListener("progress",event=>{
    if(update.status!=="downloading" || event.url!==url || !Number.isFinite(event.bytes)) return;
    update.bytes=Math.max(update.bytes,event.bytes);
    if (!update.expectedSize && event.contentLength>0) update.total=event.contentLength;
  });
  try {
    const result=await Filesystem.downloadFile({url,path,directory,progress:true,connectTimeout:15000,readTimeout:30000});
    if (!result.path) throw Error("Missing APK");
    const file=await Filesystem.stat({path,directory});
    if (!file.size || (update.total && file.size!==update.total)) throw Error("Incomplete APK");
    update.bytes=update.total=file.size;
    update.downloadedPath=result.path;
  } catch(error) {
    await Filesystem.deleteFile({path,directory}).catch(()=>{});
    throw error;
  } finally {
    await listener.remove().catch(()=>{});
  }
}

export async function installAndroidUpdate():Promise<void> {
  if (!isAndroid || !update.available || !update.downloadUrl ||
      !["idle","permission","error","ready"].includes(update.status)) return;
  update.error="";
  update.status="authorizing";
  try {
    if (!(await ApkInstaller.canInstallPackages()).allowed) {
      update.status="permission";
      awaitingPermission=true;
      await ApkInstaller.openInstallSettings();
      return;
    }
    if (!update.downloadedPath) await downloadApk();
    // 原生插件在打开安装界面前校验包名、版本号和发布签名。
    update.status="verifying";
    await ApkInstaller.openInstaller({path:update.downloadedPath});
    update.status="installing";
  } catch (error) {
    awaitingPermission=false;
    const code=(error as {code?:string}|null)?.code;
    if (code==="install_permission_required") { update.status="permission"; return }
    update.downloadedPath="";
    update.error=code==="wrong_signature" ? "APK 签名不匹配，已阻止安装。"
      : code==="old_version" ? "安装包版本过低，已停止安装。"
      : code==="wrong_package" ? "安装包不属于自由日记，已阻止安装。"
      : "更新未完成，请检查网络和可用空间后重试。";
    update.status="error";
  }
}

export function dismissAndroidUpdate() {
  update.dismissed=true;
}

export async function resumeAndroidUpdate(isActive:boolean) {
  if (!isActive || !isAndroid) return;
  if (awaitingPermission && update.status==="permission") {
    awaitingPermission=false;
    if ((await ApkInstaller.canInstallPackages().catch(()=>({allowed:false}))).allowed) await installAndroidUpdate();
    return;
  }
  if (update.status!=="installing") {
    if (!update.available && Date.now()-lastCheck>=12*3600_000) void checkForAndroidUpdate();
    return;
  }
  try {
    const { App }=await import("@capacitor/app");
    update.current=(await App.getInfo()).version;
    const diff=compareAndroidVersions(update.version,update.current);
    if (diff!=null && diff<=0) {
      update.available=false;
      update.status="uptodate";
      update.downloadedPath="";
      update.dismissed=true;
      return;
    }
  } catch { /* 可以重新调起安装器。 */ }
  update.status=update.downloadedPath ? "ready" : "idle";
}
