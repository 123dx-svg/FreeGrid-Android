export function compareAndroidVersions(left: string, right: string): number | null {
  const parse = (version: string) => {
    const match = version.trim().match(/^v?(\d+(?:\.\d+){1,3})$/i);
    return match?.[1].split(".").map(Number) ?? null;
  };

  const leftParts = parse(left);
  const rightParts = parse(right);
  if (!leftParts || !rightParts) return null;

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

export function findReleaseApkAsset<T extends { name: string }>(assets: T[], tag: string): T | null {
  const apkAssets = assets.filter(asset=>/\.apk$/i.test(asset.name));
  const versionedName = ("FreeGrid-Android-"+tag+".apk").toLowerCase();
  const named=apkAssets.find(asset=>asset.name.toLowerCase()===versionedName);
  if (named) return named;
  const single=apkAssets.length===1 ? apkAssets[0] : null;
  if (single && /(?:^|[-_.])(?:debug|unsigned)(?:[-_.]|$)/i.test(single.name)) return null;
  return single;
}

export const releaseRepo = "123dx-svg/FreeGrid-Android";
export const releaseApi = "https://api.github.com/repos/"+releaseRepo+"/releases?per_page=50";
// 旧版只读 releases/latest。迁移通道的独立标签和预发布标志让两个签名互不影响。
const channelTag=/^android-2026-v(\d+(?:\.\d+){1,3})$/;

export interface GitHubRelease {
  tag_name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  assets: Array<{ name: string; browser_download_url: string; size?:number; state?:string }>;
}

export function latestChannelRelease(releases:GitHubRelease[]):GitHubRelease {
  if (!Array.isArray(releases)) throw Error("发布列表异常");
  let best:GitHubRelease | undefined;
  let version="0.0";
  for(const release of releases) {
    const match=channelTag.exec(release?.tag_name);
    if(!match || release.draft || (compareAndroidVersions(match[1],version) ?? 0)<=0) continue;
    best=release;
    version=match[1];
  }
  if(!best) throw Error("尚未发布迁移通道版本");
  return best;
}

export function releaseUpdate(release:GitHubRelease, current:string) {
  const tag=release?.tag_name;
  const version=channelTag.exec(tag)?.[1];
  if (!version || release.draft) throw Error("版本信息异常");
  const diff=compareAndroidVersions(version,current);
  if (diff===null) throw Error("无法比较版本");
  if (diff<=0) return {version,url:"",size:0,notes:[]};
  const asset=findReleaseApkAsset(release.assets,tag);
  if (!asset || (asset.state && asset.state!=="uploaded")) throw Error("发布页缺少可安装的 APK");
  const url=new URL(asset.browser_download_url);
  const prefix="/"+releaseRepo+"/releases/download/"+tag+"/";
  if (url.origin!=="https://github.com" || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith(prefix) || /[\\/]/.test(asset.name) ||
      decodeURIComponent(url.pathname.slice(prefix.length))!==asset.name) throw Error("下载地址异常");
  return {version,url:url.href,size:asset.size && asset.size>0 ? asset.size : 0,notes:formatReleaseNotes(release.body ?? "")};
}

export function downloadPercent(bytes:number,total:number) {
  return total>0 ? Math.min(100,Math.max(0,Math.floor(bytes/total*100))) : null;
}

export function formatReleaseNotes(body: string): string[] {
  const updateSection = body.split(/^\s*##\s*(?:安装|Installation)(?:\s|$)/im)[0] ?? "";
  return updateSection
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*]\s+/, "").replace(/^\s*#{1,6}\s+/, "").trim())
    .filter(Boolean)
    .slice(0, 8);
}