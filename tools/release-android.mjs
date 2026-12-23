// 只生成签名包，不连接设备、不安装。先用 preview-win.bat 验收界面。
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const env = process.env;
const portable = "F:/AIGenerate/APP/tools/jdk-21.0.11+10";
if (existsSync(portable)) env.JAVA_HOME = portable;
const java = join(env.JAVA_HOME ?? "", "bin/java.exe");
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || join(env.LOCALAPPDATA ?? "", "Android/Sdk");
const missing = [];
if (!existsSync("android/keystore.properties")) missing.push("2026 迁移版签名配置 android/keystore.properties");
if (!existsSync(java) || !/version "21[."]/.test(spawnSync(java, ["-version"], {encoding:"utf8"}).stderr ?? "")) missing.push("JDK 21 (JAVA_HOME)");
if (!existsSync(join(sdk, "platforms/android-36/android.jar"))) missing.push("Android SDK 36 (ANDROID_HOME)");
const builds = join(sdk, "build-tools");
const tools = existsSync(builds) && readdirSync(builds).sort((a,b) => b.localeCompare(a, "en", {numeric:true}))
  .find(v => existsSync(join(builds, v, "lib/apksigner.jar")));
if (!tools) missing.push("Android SDK Build Tools");
if (missing.length) {
  console.error("未开始打包，缺少以下发布环境，禁止用 debug 签名替代。\n" + missing.join("\n"));
  process.exit(1);
}
if (process.argv.includes("--check")) {
  console.log("基础环境已找到。正式打包后还会校验证书。");
  process.exit(0);
}
env.ANDROID_HOME = sdk;
if (existsSync("F:/g")) env.GRADLE_USER_HOME = "F:/g";
function run(command, cwd = ".", attempts = 1) {
  for (let i = 0; i < attempts; i++) {
    const result = spawnSync("cmd.exe", ["/d", "/c", command], { cwd, stdio:"inherit" });
    if (result.status === 0) return;
  }
  process.exit(1);
}
run("npm run check");
run("npm test");
run("node_modules\\.bin\\vite.cmd build --mode android");
run("node_modules\\.bin\\cap.cmd sync android");
run("gradlew.bat :app:assembleRelease --no-parallel --max-workers=1", "android", 3);
const apk = "android/app/build/outputs/apk/release/app-release.apk";
const verify = spawnSync(java, ["-jar", join(builds, tools, "lib/apksigner.jar"), "verify", "--print-certs", apk], {encoding:"utf8"});
if (verify.status !== 0 || !verify.stdout.toLowerCase().includes("747c8e50896309a3afc7c61dd84813d0924e03ded1ebb27c2272e90d5cef0c3e")) {
  console.error("签名验证未通过，请勿使用生成物。");
  process.exit(1);
}
console.log("签名校验通过", apk);
