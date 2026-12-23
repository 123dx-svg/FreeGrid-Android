import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { latestChannelRelease, releaseUpdate, releaseApi, downloadPercent } from "./android-update-utils";

const native=vi.hoisted(()=>({
  canInstallPackages:vi.fn(),openInstallSettings:vi.fn(),openInstaller:vi.fn(),getInfo:vi.fn(),
  addListener:vi.fn(),remove:vi.fn(),downloadFile:vi.fn(),stat:vi.fn(),deleteFile:vi.fn()
}));
vi.mock("@capacitor/core",()=>({Capacitor:{getPlatform:()=>"android"},registerPlugin:()=>native}));
vi.mock("@capacitor/app",()=>({App:native}));
vi.mock("@capacitor/filesystem",()=>({Directory:{Cache:"CACHE"},Filesystem:native}));

const url="https://github.com/123dx-svg/FreeGrid-Android/releases/download/android-2026-v2.79/app-release.apk";
const apk={name:"app-release.apk",browser_download_url:url,size:5000};
const release={tag_name:"android-2026-v2.79",draft:false,prerelease:true,body:"- 新版本",assets:[apk]};
const fetchRelease=vi.fn();

describe("GitHub 正式更新",()=>{
  beforeEach(()=>{
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubGlobal("fetch",fetchRelease.mockResolvedValue({ok:true,json:async()=>[release]}));
    native.getInfo.mockResolvedValue({version:"2.78"});
    native.canInstallPackages.mockResolvedValue({allowed:true});
    native.addListener.mockResolvedValue({remove:native.remove.mockResolvedValue(undefined)});
    native.downloadFile.mockResolvedValue({path:"/cache/update.apk"});
    native.stat.mockResolvedValue({size:5000});
    native.deleteFile.mockResolvedValue(undefined);
  });
  afterEach(()=>vi.unstubAllGlobals());

  it("迁移通道独立选择最高版本，不混入原签名或其他平台的发布",()=>{
    const old={...release,prerelease:false,tag_name:"v9.99"};
    const list=[old,{...release,tag_name:"android-2026-v2.8"},release,
      {...release,draft:true,tag_name:"android-2026-v3.00"},{...release,tag_name:"desktop-v5.0"}];
    expect(latestChannelRelease(list)).toBe(release);
    expect(()=>latestChannelRelease([old])).toThrow();
  });

  it("仅允许指定仓库、对应标签、已发布的安装包",()=>{
    expect(releaseUpdate(release,"2.78")).toMatchObject({url,size:5000,version:"2.79"});
    expect(releaseUpdate(release,"2.80").url).toBe("");
    for (const bad of [{tag_name:"v2.79"},{draft:true},{assets:[]},{assets:[{...apk,state:"new"}]},
      {assets:[{...apk,name:"app-debug.apk",browser_download_url:url.replace("release.apk","debug.apk")}]},
      ...["http://github.com","https://elsewhere.com","https://github.com/other"].map(host=>({assets:[{...apk,browser_download_url:url.replace("https://github.com",host)}]})),
      {assets:[{...apk,browser_download_url:url.replace("v2.79","v2.78")}]}]) {
      expect(()=>releaseUpdate({...release,...bad},"2.78")).toThrow();
    }
    expect(downloadPercent(20,0)).toBeNull();
    expect(downloadPercent(60,50)).toBe(100);
  });

  it("仅匹配当前 APK 下载事件，防止连点，关闭后进度可恢复，系统取消后复用安装包",async()=>{
    const api=await import("./android-updater.svelte");
    const s=api.androidUpdateState;
    await api.checkForAndroidUpdate();
    expect(fetchRelease).toHaveBeenCalledWith(releaseApi,expect.anything());
    expect(s).toMatchObject({available:true,dismissed:false,version:"2.79"});
    const steps:string[]=[];
    native.downloadFile.mockImplementationOnce(async()=>{
      const emit=native.addListener.mock.calls[0][1];
      emit({bytes:3000,contentLength:4000,url:"other"});
      steps.push(api.updateLabel());
      emit({bytes:1700,contentLength:0,url});
      api.dismissAndroidUpdate();
      api.showAndroidUpdate();
      steps.push(api.updateLabel());
      return {path:"/cache/update.apk"};
    });
    await Promise.all([api.installAndroidUpdate(),api.installAndroidUpdate()]);
    expect(steps).toEqual(["下载中 0%","下载中 34%"]);
    expect(native.downloadFile).toHaveBeenCalledWith(expect.objectContaining({url,progress:true,directory:"CACHE"}));
    expect(native.remove).toHaveBeenCalledOnce();
    expect(s).toMatchObject({status:"installing",bytes:5000,total:5000});
    await api.resumeAndroidUpdate(true);
    expect(s.status).toBe("ready");
    await api.installAndroidUpdate();
    expect(native.downloadFile).toHaveBeenCalledOnce();
    expect(native.openInstaller).toHaveBeenCalledTimes(2);
    native.getInfo.mockResolvedValue({version:"2.79"});
    await api.resumeAndroidUpdate(true);
    expect(s).toMatchObject({available:false,status:"uptodate",dismissed:true});
  });

  it("权限被拒绝时不下载，授权后自动继续",async()=>{
    const api=await import("./android-updater.svelte");
    native.canInstallPackages.mockResolvedValue({allowed:false});
    await api.checkForAndroidUpdate();
    await api.installAndroidUpdate();
    await api.resumeAndroidUpdate(true);
    expect(native.openInstallSettings).toHaveBeenCalledOnce();
    expect(native.downloadFile).not.toHaveBeenCalled();
    await api.installAndroidUpdate();
    native.canInstallPackages.mockResolvedValue({allowed:true});
    await api.resumeAndroidUpdate(true);
    expect(native.openInstaller).toHaveBeenCalledOnce();
  });

  it("清理不完整文件并释放监听，签名错误不会复用无效下载",async()=>{
    const api=await import("./android-updater.svelte");
    await api.checkForAndroidUpdate();
    native.stat.mockResolvedValueOnce({size:237});
    await api.installAndroidUpdate();
    expect(native.deleteFile).toHaveBeenCalledOnce();
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.openInstaller).not.toHaveBeenCalled();
    native.openInstaller.mockRejectedValueOnce({code:"wrong_signature"});
    await api.installAndroidUpdate();
    expect(api.androidUpdateState.error).toContain("签名");
    expect(api.androidUpdateState.downloadedPath).toBe("");
    await api.installAndroidUpdate();
    expect(native.downloadFile).toHaveBeenCalledTimes(3);
    expect(api.androidUpdateState.status).toBe("installing");
  });

  it("传输中断时停止监听，重新下载从零开始",async()=>{
    const api=await import("./android-updater.svelte");
    await api.checkForAndroidUpdate();
    native.downloadFile.mockImplementationOnce(async()=>{
      native.addListener.mock.calls[0][1]({url,bytes:4900,contentLength:5000});
      throw Error("connection reset");
    });
    await api.installAndroidUpdate();
    expect(api.androidUpdateState.status).toBe("error");
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.openInstaller).not.toHaveBeenCalled();
    native.downloadFile.mockImplementationOnce(async()=>{
      expect(api.androidUpdateState.bytes).toBe(0);
      return {path:"/cache/update.apk"};
    });
    await api.installAndroidUpdate();
    expect(native.openInstaller).toHaveBeenCalledOnce();
  });

  it("自动检查失败不弹窗，用户点击后可重试",async()=>{
    const api=await import("./android-updater.svelte");
    fetchRelease.mockRejectedValueOnce(Error("offline"));
    await api.checkForAndroidUpdate();
    expect(api.androidUpdateState).toMatchObject({dismissed:true,status:"error"});
    api.showAndroidUpdate();
    await vi.waitFor(()=>expect(api.androidUpdateState.available).toBe(true));
    expect(api.androidUpdateState.dismissed).toBe(false);
  });
});
