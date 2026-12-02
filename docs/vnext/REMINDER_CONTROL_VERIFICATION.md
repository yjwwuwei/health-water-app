# REM-04、REM-05、REM-07 提醒控制中心验收

三项进入 `review`。开发基线为 `main@1ff39b005b6897549feb7b446cc11f5e4751e368`，分支为 `codex/reminder-control-center`。本页记录专属 Cloud 的实测。交付 PR 正文另列最终 head、push 与 PR 各自的 attempt、设备观察及可下载附件。[派工 #20](https://github.com/yjwwuwei/health-water-app/issues/20) · [机器记录与文件摘要](evidence/reminder-control/checks.json) · [分支 CI](https://github.com/yjwwuwei/health-water-app/actions?query=branch%3Acodex%2Freminder-control-center)

## 实施与控制边界

| 任务 | 实施提交 | 入口、状态与验收 |
| --- | --- | --- |
| REM-04 | `c867b3e6ba549ff09f7447c8307e02138177023e` | 设置和首页入口、系统及渠道设置返回、同渠道主动测试、提交回执与活动通知、可选本机反馈。原生同时保留真实提醒 ID 30 和测试 ID 34。[控制中心](../../src/features/reminders/ControlCenter.tsx) · [原生诊断](../../android/app/src/main/java/com/yjwwuwei/healthwater/NotificationDiagnostics.java) |
| REM-05 | `87b4914cda86689abaa1d0eec53bd79eca4dda1d` | 暂停、提前恢复、稍后及取消使用带资料、代际、预期修订和回执的原生命令。冷却和日上限预览后保存，原生每次投递重新判定。[控制面板](../../src/features/reminders/ControlActions.tsx) · [命令持久化](../../android/app/src/main/java/com/yjwwuwei/healthwater/ReminderControls.java) · [共享向量](../../contracts/reminder-rhythm.json) |
| REM-07 | `4acf07d29186081f85c030cb03e5426c71d02aa4` | Android 在独立文件记决策，Web 在本机设置存储记录提交。7 天、200 条，按资料归属读取；导出预览与保存使用同一份不超过 64 KiB 的文本。[日志与脱敏规则](../../src/core/reminder-journal.ts) · [Android 日志](../../android/app/src/main/java/com/yjwwuwei/healthwater/ReminderJournal.java) · [导出界面](../../src/features/reminders/JournalPanel.tsx) |

Web 产品源码为 `dd05e4c43bf83935f397052d5b77d3cb14ca5a93`，此前 `35c3d4afcad08ddd7c8bc7ef6ad6fda2eff6ab48` 补充连续通知动作、取消旧动作与对话框焦点回归。`498639b905774c7053dec878933445f8313417d3` 修正旧窗口在资料切换后使新资料摘要失效的竞争；最终版本还区分了 Web 与原生桥不可用的 Android。当前 v5 及旧版账本文件均不包含控制偏好、日志或回执。旧配置沿用 30 分钟冷却、四条上限，退回旧二进制之前需先手动关闭提醒。系统重启后，一小时暂停以保存的壁钟终点和最多一小时的剩余量重新锚定。[状态权威与故障契约](../adr/0005-reminder-control.md)

## 八组场景

| 场景 | 专属 Cloud 的观察 | API 36 或人工部分 |
| --- | --- | --- |
| CTL-01 · A17/A18/A23 | 组件分别显示未授权、渠道缺失/关闭、读取未知；浏览无授权调用。主动拒绝不会循环申请，前台事件重新读取。生产 Web 明示平台限制。 | AVD 新装、系统授权窗、应用设置与原渠道开关回读见设备附件。Android 13+ 运行时授权与应用总开关在系统上可联动。 |
| CTL-02 · A17/A18 | 受控返回 `submitted` 时仍可显示活动状态未知。原生一分钟冷却只写测试回执，投递使用生产渠道。 | instrumentation 查询活动通知的 ID、渠道和标题，设备场景展开通知栏；比较医嘱和暂停下的开关、计数及原生修订。 |
| CTL-03 · A19/A20/A22 | 固定时长、纽约 23/25 小时当地日、跨年、萨摩亚跳日、DST 缺口及两次偏移、旅行换算、回拨和重启降级由 TS/JVM 测试覆盖。 | 非精确 alarm、进程回收、时区变更和真实重启由设备场景核查，原始 JSON 单列 OS delivery。 |
| CTL-04 · A19/A20/A21/A24 | TS/JVM 同跑 32 组规则，覆盖加长冷却、更低日上限、静音中的稍后和已暂停的旧事件。频率按明确记水与发送计数计算。 | 合成到点输入 Receiver，再实际发送通知的 PendingIntent；并发旧修订、重复、后续合法动作与提前恢复后医嘱仍关闭均有断言。这部分不测 alarm 交付时间。 |
| CTL-05 · A24/A37 | 两个浏览器窗口分别预览，先提交使另一预览失效。旧资料协调器在修正前误调用一次原生失效，修正后调用为零。受控迟到授权、IDB 保存/原生回读故障、基于最新偏好的补偿与 RHY-R1 六项保留。 | 真实系统路径与故障注入分别在设备和单测附件。 |
| CTL-06 · A24/A47/A48 | 独立事务裁剪、跨资料拒绝、关闭/清理及回执重放；注入日志失败后作息仍可提交。离线生产页取消零下载，导出文件与预览逐字一致，字段白名单、大小和错误导入拒绝均核查。 | Android 用系统文件选择器保存，从 Downloads 回读字节。另在 instrumentation 比较清理前后完整执行偏好，含计数、暂停、去重及控制回执。 |
| CTL-07 · A18/A22/A24 | Cloud 缺少 KVM 和系统镜像。`BLOCKED_EXTERNAL`，本地只编译设备测试、运行 JVM。 | Actions 单列真实投递、通知操作、后台进程和人工注入；厂商节电及用户强制停止后的投递无保证。 |
| CTL-08 · A47/A48/A63 | 360 px、200% 字号、键盘确认与焦点、状态播报、离线重开、引导、RHY-R1、C06-R1、C07-R1 及 v3/v4/v5 备份回归。 | 人工 TalkBack、厂商真机矩阵 `NOT_RUN`；发行阻断继续由 #6 跟踪。 |

[设备控制与文件观察](../../scripts/reminder-control-device.mjs) · [实际 alarm 和进程恢复](../../scripts/reminder-rhythm-device.mjs) · [Receiver 注入与真实通知动作](../../android/app/src/androidTest/java/com/yjwwuwei/healthwater/RhythmReceiverTest.java) · [生产浏览器回读](../../tests/vnext/reminder-control.spec.ts) · [360 px 截图](evidence/reminder-control/control-center-360.png) · [200% 截图](evidence/reminder-control/control-export-200.png) · [实际下载样例](evidence/reminder-control/reminder-diagnostics.json)

## 环境、命令与原始证据

专属工作区获取并检查了 `origin/main` 的祖先关系，接手时工作树干净，派工 Issue 无评论。按 `.nvmrc` 与当前锁文件重新 `npm ci`，安装 1003 个包，依赖文件未改变。Node 24.22.3、npm 11.19.1、Temurin JDK 21.0.13.1+2、Gradle 8.14.3、target/compile SDK 36。Playwright 1.65.2 使用锁定 Chromium 159.0.8154.6、revision 1255。系统 Chromium 156 未参与本轮断言。原有 `.tools`、仓库证据及专属机上可见的 PR #19 接手资料均保留；默认环境独有附件与日志未取得，未作迁移。

| 本地命令 | 结果 |
| --- | --- |
| `npm run check` | typecheck、ESLint、183 项单测通过。 |
| `node scripts/scan-secrets.mjs`、`npm audit --omit=dev --audit-level=high`、`node --test scripts/test-tool-argv.mjs` | 已跟踪文件扫描通过，生产审计 0，Linux 参数测试 5 项通过。Windows 专项保留在原 workflow。 |
| `npm run assets:pose`、`npm run build`、`npm run verify:release`、`npm run test:e2e` | 官方资源按仓库 SHA-256 验证，v3 生产浏览器 8 项通过。 |
| `npm run build:vnext`、`npm run test:e2e:vnext` | 锁定浏览器，29 项生产测试通过，包括物理文件、无网、双窗口及新面板。 |
| Gradle `:app:testDebugUnitTest :app:compileDebugAndroidTestJavaWithJavac` | 6 项 JVM 测试通过，含 32 个共享向量；API 36 instrumentation 已编译。模拟器由 Actions 执行。 |
| `npm run test:rules` | Cloud `BLOCKED_EXTERNAL`，原配置固定的 8085 有 Cloud 服务监听，未改动配置或进程。同 head 的 Actions Web/Rules job 执行原命令。 |

首次 REM-04 组件测试因测试替身漏导出而未进入用例，补齐后通过；首次 Gradle 离线编译缺少 AndroidX 测试依赖，按仓库声明从官方源取得后再次离线通过。初次模型下载遇到 Node DNS 错误，启用 Node 对既有代理的支持后，三个资源通过原锁 SHA-256。首次 lint 指出副作用、错误链和时间读取，已修正后复跑。历史 PR #19 的 main CI 第 1 次运行中 Windows 在下载 npm 依赖时出现 `EIDLETIMEOUT`，参数断言未进入；这次失败继续可查。[历史 Windows job](https://github.com/yjwwuwei/health-water-app/actions/runs/46847571176/job/143343669074)

首轮完整设备运行的 HEAD 为 `7f05a414e797d0fdcef2aa678e47614f4070b6b9`。push 和 PR 各 10/11，通过了 10 项 instrumentation；两台 AVD 均在 WebView 确认指定时刻暂停时失败，尚未进入真实 alarm 投递。用项目锁定的 desugar_jdk_libs 2.1.5 复现了 `UTC` 与 `Etc/UTC` 的时区规则对象不相等。原生修正 `0b93978fcff58905371fc52ec2593c59b626972f` 按 Android ICU 规范化时区标识，设备用例也校验两个别名及具有相同时差的不同地区。完整修订后的设备观察列在 PR 正文。[首次 push 失败](https://github.com/yjwwuwei/health-water-app/actions/runs/46857241401/job/143377065082) · [首次 PR 失败及附件](https://github.com/yjwwuwei/health-water-app/actions/runs/46857250302/artifacts/15591988232)

[Cloud 原始失败摘录及资料竞态复测](evidence/reminder-control/cloud-checks.txt)

最终 commit、PR 临时 merge ref、每次 Actions 结果及 artifact 链接写在本分支的 Draft PR 正文，便于在同一 head 更新设备实测而不改变被测代码。[本轮 PR](https://github.com/yjwwuwei/health-water-app/pull/21) · [发行阻断](https://github.com/yjwwuwei/health-water-app/issues/6)
