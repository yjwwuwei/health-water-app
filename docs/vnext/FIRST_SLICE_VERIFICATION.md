# 首个离线闭环验收

2026-12-01，北京时间。开发分支 `codex/vnext-first-slice`，冻结代码 `e1c0910`。本轮从 `cc9153a` 增量实施。FND-01 至 FND-08、CORE-01、CORE-03、CORE-04、CORE-05 已完成，各任务对应提交、实际文件、命令及回退影响可从实施状态追溯。[实施状态](IMPLEMENTATION_STATUS.md) · [机器可读结果与产物 SHA-256](evidence/first-slice.json)

## 可复现的用户路径

| 场景 | 操作及实际结果 |
| --- | --- |
| 首次使用 | 游客直接打开今天页，不设目标也能选杯。首页显示记录总量、已知白水量和当天逐笔时间线。 |
| 连续记杯与撤销 | 在离线页面双击 250 mL，显示两笔、500 mL。撤销最后一笔后，首页和历史只剩原来的 250 mL。相同命令回执只产生一个实体，独立点击各算一笔。 |
| 自定义与故障 | 333 mL 茶杯的半杯显示并保存为 167 mL，归档后仍可在历史看到原快照。模拟回执写入失败时总量不变、草稿保留，重试只保存一笔。 |
| Web 冷启动 | 完全关闭持久化 Chromium，使用同一用户目录断网重开。时间、杯型、水量一致，随后再记 100 mL，离线历史出现两条有效记录。两代 service worker 更新另有生产构建用例。 |
| Android 覆盖升级 | 飞行模式下用基线 v3 开发 APK 新增 250 mL，使用 `adb install -r` 原地升到 vNext。启动前后的每条实体、outbox 及原始备份均作深比较。本轮设备样本有 2 条实体、0 条 outbox、1 份备份，非空账号队列另由仓库升级用例核对。 |
| Android 进程重启 | 确认系统飞行模式已开、无默认网络。连续两杯、撤销一杯、打开历史，随后 `am force-stop` 并启动新进程。离线标识、总量和历史全文逐项核验。同一安装再独立执行一次。 |
| 恢复 | 区分撤销编辑与恢复删除，后者保留旧 ID 的删除标记，使用新 ID。浏览器实际下载完整 v4 备份，模拟安装标识丢失，损坏的备份被拒绝，用户确认合并合法备份后原记录只出现一次。匹配的 v3 基础记录可从 v4 备份补全缺失的杯型、饮品和命令回执；游客导入会拒绝属于其他账号的记录。 |

[离线首页](evidence/core04-today.png) · [浏览器冷启动后的历史](evidence/core04-offline-history.png) · [Android 重启后的系统截图](evidence/android-offline-restart.png) · [深色大字布局](evidence/core01-dark-200.png)

## 干净检出验证

独立临时工作树使用 Node 24.15.0、npm 11.12.1、JDK 21.0.12.1、SDK 36。未复制工作目录的 Firebase 环境文件。云及旧云导入变体使用合成 demo 配置，Rules 只访问本机 Firestore 模拟器。完整模型构建从基线缓存取回三份文件，逐一核对锁定的 SHA-256，再由准备脚本复制 WASM。浏览器使用 Chromium 156.0.8078.4，Android 使用可写的 Google APIs x86_64 AVD、Android 16、WebView 133.0.6943.137、1080 × 2340。

| 实际命令 | 结果 |
| --- | --- |
| `npm ci --no-audit --no-fund`、`npx playwright install chromium`、`npm run assets:pose` | 依 lockfile 安装 1003 个包，3 个模型文件通过校验。冻结代码另以 `npm ci --no-audit --no-fund --prefer-offline` 复跑。 |
| `npm run check` | 类型检查、ESLint、13 个文件的 43 项单元与组件测试通过。 |
| `npm run test:rules` | `demo-health-water` 模拟器权限测试 6/6 通过。 |
| `npm run build`、`npm run verify:release`、`npm run test:e2e` | v3 生产构建通过，8/8，含真实姿势推理和 service worker 更新。首屏 JS gzip 88,556 字节。 |
| `npm run build:vnext`、`npm run verify:release`、`npm run test:e2e:vnext` | vNext 生产构建通过，8/8，含离线冷启动和恢复。首屏 JS gzip 88,591 字节，预算 153,600 字节。 |
| 未准备模型时执行 `npm run build:vnext`、`npm run verify:release`、`node scripts/smoke-build.mjs vnext` | 资源缺失的独立样本也能构建、记杯并重载。姿势能力关闭。 |
| `npm run build:cloud` 及八个变体分别执行 `npx vite build --mode <mode>`、`npm run verify:release`、`node scripts/scan-secrets.mjs --dist`、`node scripts/smoke-build.mjs <mode>` | web、cloud、native、native-cloud、vnext、native-vnext、legacy-import、native-legacy-import 均构建并通过真实 Chromium 记杯重载。离线和手动导入变体无自动外部请求。 |
| `npm run build:apk`、`npm run build:apk:cloud`、`npm run build:apk:legacy-import`、`npm run build:apk:vnext` | 4 个调试 APK 变体编译通过。交付物为 vNext 400，独立开发包名，WebView origin 为 `https://localhost`。 |
| `node scripts/android-build.mjs :app:testDebugUnitTest --rerun :app:connectedDebugAndroidTest --rerun '-PwaterVersionCode=400' '-PwaterVersionName=4.0.0-dev.1'` | 原生单元 3/3、API 36 instrumentation 3/3，JUnit XML 中失败、错误和跳过均为零。 |
| `node scripts/smoke-android.mjs emulator-5584 <证据目录> <基线v3开发.apk> <本轮vNext开发.apk>`，再省略两个 APK 参数运行一次 | 从原地升级到断网重启的安装版闭环通过，已有安装重复执行通过。可传入自己的专用模拟器序列号。 |
| `npm audit --omit=dev --audit-level=high`、`node scripts/scan-secrets.mjs`、`node scripts/verify-dev-identity.mjs android/app/build/outputs/apk/debug/output-metadata.json`、`apksigner verify --print-certs` | 本次生产依赖审计返回 0 个漏洞，源码和构建扫描通过。APK 使用本机调试证书，SHA-256 为 `325d6e10a3c0b60b116b84ede5200264a8d3e4c2d938a386ecc655d646d84b41`。 |

构建日志有 Vite 懒加载大块提示、npm 工具链弃用提示和 Gradle 兼容性提示。日志、完整 Playwright JSON 和设备测试原始输出在本机 `artifacts/vnext/verified/`。本轮设备测试与 API 36 模拟器绑定，厂商真机和系统读屏器人工验收为 NOT_RUN。

## 本地产物

文件位于仓库的 `artifacts/vnext/`。Web ZIP 可部署到 `/health-water-app/`，用 HTTPS 或 localhost 打开即可安装离线缓存。本机源码预览运行 `npm run build:vnext` 和 `npm run preview`。两份实物均已重新打开校验，模型分片哈希、许可文本和 ZIP 完整性通过。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `health-water-vnext-dev.apk` | 10,372,569 | `b92368a7bd1ee925eff6388e497a95ce94f7a5b2e79b9f935064a0822b08f458` |
| `health-water-vnext-web.zip` | 5,231,916 | `b76e793dbc08b610cde9ee251428cbed90d6f79fe3138a1cd102c9364d1cb649` |

独立构建产物与日志位于本机忽略目录，代码、校验值和归档证据随开发分支提交。

## 失败记录与数据边界

- 原有只读 AVD 在进程重启时报告 LevelDB 的 `missing start of fragmented record`，丢失此前新增记录。采用严格持久化事务后该镜像仍能复现。保留两次失败结果。可写 AVD 在相同 API 级别通过，两者的结果分别记录。检测到账本安装标识不一致时，应用保留可读数据，提供 v4 校验及显式合并；底层物理损坏或系统同时清除全部站点存储仍可能需要外部备份。
- 新 AVD 初测时水量能够持久化，飞行模式下的 WebView 却显示在线。增加 `ACCESS_NETWORK_STATE` 普通权限后，系统断网状态与应用标识一致。
- 独立检出最初的 Rules 测试因 Windows 将 JDK 环境名保存为 `Java_Home` 失败。修正环境变量读取后 6 项通过。第一次直接从 PowerShell 调 Gradle 时未引用带点版本参数，重跑使用上表中的字面参数。
- 安装包切换时，Playwright 先连上旧进程；随后一次 WebView 截图遇到 ADB 短时断连。验收脚本按实际 PID 连接、核对包名，并从 Android 系统屏幕取证。相同的升级、撤销、水量和历史断言全部保留。
- 开发包沿用 `.dev`，基线 v3 与 vNext 共用已有账本。物理 IDB 版本仍为 1，逻辑 v4 元数据与基础事实同事务提交。v3 界面可读原 ID、水量、日期、目标和删除标记。回退前导出完整 v4 JSON，并保留原库及原始备份。Android 同签名回退构建需使用不低于 400 的开发版本号；旧生产包与开发包可并存。
- 正式旧签名覆盖升级为 BLOCKED_EXTERNAL。生产 Firebase、商店发布、付费服务、远端 GitHub Actions、厂商真机、TalkBack 人工听读以及万条/十万条压力测试均未执行。第一个交付包含本地开发版和模拟器证据。
