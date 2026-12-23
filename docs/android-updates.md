# 自由日记 Android 更新发布

应用从 [GitHub Releases](https://github.com/123dx-svg/FreeGrid-Android/releases) 的 [最新正式版 API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) 获取版本与附件。普通提交、仅推送标签、草稿和预发布版不会触发提示。

## 发布步骤

1. 在 `android/app/build.gradle` 中将 `versionCode` 加一并提高 `versionName`。保持包名 `com.freegrid.app`、原发布签名和账本存储键不变。
2. 在已配置 JDK 21、SDK 和原签名的 Windows 工程目录运行 `npm run release:android`。等待签名校验通过，取出 `android/app/build/outputs/apk/release/app-release.apk`。
3. 新建 GitHub Release，标签使用与 `versionName` 一致的数字版本，前面加 v。例如版本为 `2.79` 时，标签为 `v2.79`，附件建议命名为 `FreeGrid-Android-v2.79.apk`。只有一个 APK 时也可保留 `app-release.apk`。
4. 上传签名包并等上传完成，将简要更新说明放在发布正文前八行。将该 Release 作为最新正式版发布。不要上传签名文件或口令。
5. 从旧版安卓应用打开「自检 → 软件更新」，核对新版本和包大小。点击下载，确认进度随传输变化，按系统提示确认安装。升级后核对版本、资产和流水。无需卸载。

## 检测与安装

- 安卓冷启动检查一次。距上次检查至少 12 小时且没有待处理的更新时，应用回到前台会再次检查。也可从自检页或个人中心手动检查。
- 下载前若缺少安装权限，应用会打开系统授权页。下载期间可收起弹窗，在自检页查看百分比。没有总大小时显示已传输容量。下载失败可重试，重新下载从头开始。
- 进度条表示 APK 下载进度。文件大小校验通过后，安卓插件检查包名、递增的版本号和发布签名，再交给系统安装器。取消安装后可在当前会话内重新打开安装器。
- Windows 本地预览连接真实发布接口，使用工程中的 Android 版本比较。进度演示不会下载安装包。新进度界面从包含此次改动的版本开始生效。
