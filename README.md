# 自由日记 · FreeGrid Android

把现金、资产、负债和日常收支放在一起，估算按现在的生活开销，还能自由生活多少天。

**Android v2.79 · 版本号 102**　[下载 Android 版](https://github.com/123dx-svg/FreeGrid-Android/releases/tag/android-2026-v2.79) · [版本记录](CHANGELOG.md) · [完整迁移指南](docs/android-updates.md)

> [!WARNING]
> **v2.77 及更早用户请先备份，暂时不要卸载。** 新版保留包名，但更换了签名，旧版无法直接覆盖安装。请先在旧版「自检 → 设置 → 数据 · 备份与导入 → 完整备份 · 换机迁移」导出全部数据，把 `freegrid-full-*.json` 保存在应用外并核实可用，再按[迁移步骤](docs/android-updates.md)操作。AI 密钥需单独保管。

**v2.78 用户可直接覆盖升级**，打开「自检 → 软件更新」，无需卸载或重新导入。首次安装可从[发布页](https://github.com/123dx-svg/FreeGrid-Android/releases/tag/android-2026-v2.79)下载 `FreeGrid-Android-v2.79.apk`。GitHub 的 **Pre-release** 标志用于隔离新旧签名通道。**Latest** 保留给旧版。

## v2.79 更新

- **分红提醒**　可以逐笔忽略，也能一次忽略所有持仓已到期的提醒。误操作可撤销，或从「资产 → 被动收入 → 其中分红」恢复。忽略不会产生收入。新持仓默认收起录入当天及此前已除息的分红。
- **财务报告**　展开「收支构成」，点扇区或图例查看所选周期的明细，再点取消。
- **财商测试**　新测试和重测各 20 题，收入、风险、时间、决策各 5 题。保留旧结果和已开始的 50 题进度。
- **年度回看**　在「流水 → 财务报告」选择有记录的年份，生成 16 秒竖屏短片。12 月 31 日至次年 1 月 7 日，流水页也会显示快捷入口。短片在本机生成。预览只显示笔数、月份和比例，点击「分享视频」后才可勾选「显示金额」，每次分享默认关闭。支持的设备可导出 MP4 或 WebM，其余设备可预览。

## 四个页面

| 自由仪表盘 | 我的资产 | 收支总览 | 财务自检 |
| :---: | :---: | :---: | :---: |
| ![自由天数和财富星球](docs/screens/v278-dashboard.png) | ![净值和资产配置](docs/screens/v278-assets.png) | ![月度结余和分类](docs/screens/v278-history.png) | ![健康分和软件更新](docs/screens/v278-check.png) |

截图来自 Windows 手机预览，使用模拟账本。

## v2.78 新功能

- **首页**　点击财富星球快速导航。持仓涨跌折算成自由时间，方便查看对生活开支的影响。记账时无需反复填写余额。
- **资产**　按代码搜索沪深和美股股票、ETF，支持小数股和可选成本。点击资产配置图，查看各类资产及持仓明细。
- **分红**　按公开派息信息和持仓股数估算税前金额。核对券商实际到账后，一键计入现金和被动收入。实收金额和日期可以修改。
- **流水**　先看月度结余与收支占比，再点分类查看明细。切换月份时保留图表视图。
- **自检**　新增动态健康仪表和「软件更新」入口。下载时显示已传输大小与百分比，校验完成后由系统确认安装。

行情和分红可能延迟或缺失，首次录入时请核对除息前股数。估值与自由天数仅供参考。

## 数据与隐私

- 核心记账在本机完成，无需注册。卸载应用会清除本机数据，请定期导出完整备份并保存在设备之外。
- 外币估值、证券行情、分红与 GitHub 版本检查需要联网。证券查询使用代码和类型，股数、成本和资产金额在本机计算。
- AI 功能可选。启用后，相关请求会发送给所配置的服务商。完整备份不含 AI 密钥。

## Windows 预览与构建

项目使用 Svelte 5、TypeScript、Vite 和 Capacitor 8。安装 Node.js 24 后，在 Windows 双击 [preview-win.bat](preview-win.bat)，或在仓库根目录运行以下命令。

```sh
npm ci --legacy-peer-deps
npm run preview:win
```

浏览器打开 [手机预览](http://127.0.0.1:5177/tools/mobile-preview.html)。默认模拟账本只在当前标签页内保存，独立于手机数据。可切换三种屏幕高度，或在「自检 → 软件更新」演示下载进度。

运行 `npm run check` 和 `npm test` 检查源码。正式构建使用 JDK 21、Android SDK 36 和相同发布密钥，具体见[签名发布流程](docs/android-updates.md)。仓库中的 [Android unsigned APK 工作流](.github/workflows/android-unsigned.yml) 仅构建待签名文件。

## 上游与许可

Android 版基于 [FreeGrid-Web](https://github.com/coni555/FreeGrid-Web) 适配。另见 [FreeGrid-Freedom 原生项目](https://github.com/coni555/FreeGrid-Freedom)、[上游 Windows 版本](https://github.com/coni555/FreeGrid-Web/releases)和[上游网页演示](https://freegrid-web.pages.dev)。

源码沿用 [MIT License + Commons Clause](LICENSE)，不得出售本软件。阿里巴巴普惠体的来源和授权见[字体说明](src/assets/fonts/README.md)。
