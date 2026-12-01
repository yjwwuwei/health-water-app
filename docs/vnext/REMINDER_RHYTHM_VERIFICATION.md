# REM-01～03 作息提醒验收

三项状态均为 **review**。工作分支为 `codex/reminder-rhythm`，目标分支为 `main`，基线为 `cf96a55492d7c61966016ba695f839412ac74d22`。CORE-07 已经 Chat 复评并普通合并，合并后的 main CI 最终 10/10 成功，包括 Android。较早的 CORE-02 main CI 9/10，其文件选择器失败保留在原 run。[派工与八组场景](https://github.com/yjwwuwei/health-water-app/issues/16) · [CORE-07 复评](https://github.com/yjwwuwei/health-water-app/pull/15#pullrequestreview-6134614030) · [CORE-07 main CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46682722777) · [CORE-02 历史 CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46644719834)

| 任务 | 首个实施提交 | 评审入口 |
| --- | --- | --- |
| REM-01 | `75ecce12de2f047510390acf58dfe9df7b79da28` | [决策、原因码和时刻](../../src/core/reminder-rhythm.ts) · [共享向量](../../contracts/reminder-rhythm.json) · [Java 求值](../../android/app/src/main/java/com/yjwwuwei/healthwater/RhythmRule.java) |
| REM-02 | `bf1eb6c6b092dee7b3271bbbf0ee163e80ebe44f` | [作息编辑与预览](../../src/features/reminders/RhythmEditor.tsx) · [偏好、修订及七日摘要](../../src/data/reminder-rhythm.ts) |
| REM-03 | `dd314b53124e4d95ed30ee5cb9f11ebb58c0e0e0` | [协调与回读](../../src/application/reminder-execution.ts) · [Android 执行](../../android/app/src/main/java/com/yjwwuwei/healthwater/RhythmAlarms.java) · [配置与失败恢复 ADR](../adr/0004-reminder-rhythm.md) |

## RHY-R1

Chat 在 `55a52c11101d60165f248accb76400091f027a24` 提出七日预览与保存草稿错配。Cloud 通过 Testing Library 挂载实际 RhythmEditor，用可控 Promise 分别暂停账本读取、原生状态读取和保存。账本及桥接在组件测试中受控，生产页面另行验证实际持久化。[主评审 6141762479](https://github.com/yjwwuwei/health-water-app/pull/17#pullrequestreview-6141762479) · [行内 RHY-R1](https://github.com/yjwwuwei/health-water-app/pull/17#discussion_r4762257558)

| 检查 | 观察结果 |
| --- | --- |
| 旧实现 | 首个纯测试提交 `a2aee9d9ee4a2ebe065f0639c42a328590962c44` 在原源码上复现。用最终相同的六条测试再测评审 SHA，4 失败、2 通过。两个读取分别延迟时，屏幕都列出 09:00、10:00、11:00、12:00，保存实参却为 22:00 起、30 分钟。禁用绘制前的编辑可使旧确认重新出现，保存等待时的编辑会随对话框关闭而丢失。 |
| 修正后组件 | `./node_modules/.bin/vitest run tests/unit/reminder-rhythm-editor.test.tsx --reporter=verbose`，6/6 通过。预览携带生成它的草稿对象，渲染确认和提交使用同一对象。测试覆盖预设、星期、起止、区间增删和间隔在读取及保存期间的禁用，另覆盖同批次编辑、重新预览、取消零写入和资料切换。[组件回归](../../tests/unit/reminder-rhythm-editor.test.tsx) |
| 生产页面 | 离线编辑夜班和跨午夜静音，间隔改为 60 分钟。断言周一候选 22:00、23:00，周二从 01:00 起。保存后离线重开，逐项核对配置，并比较七行完整预览。新截图为 `rhythm-r1-reopened.png`。原跨窗口冲突、草稿保留、大字与焦点断言继续执行。[生产页面测试](../../tests/vnext/reminder-rhythm.spec.ts) |

Cloud 对修正源码 `7500f61e4258c2c304cb3ff836525cf2a87a327f` 实测单元 168/168、生产 v3 8/8、生产 vNext 27/27。生产用例使用 Debian Chromium 156.0.8078.79。可逐项核对同一测试文件在两版源码上的断言，以及保存后离线重开的页面。[六项红绿对照](evidence/reminder-rhythm/rhy-r1.json) · [离线重开截图](evidence/reminder-rhythm/rhythm-r1-reopened.png)

评审与修正源码的锁文件相同，`npm audit --omit=dev --audit-level=high` 均报告 `websocket-driver@0.7.5` 的 critical 漏洞。Cloud 的 Rules emulator 启动时 8085 已被占用。最终提交的独立 push、PR 检出和设备验证结果见[本 PR 回交记录](https://github.com/yjwwuwei/health-water-app/pull/17)。以下八组保留首轮证据。

## 八组验收

| 场景 | 已实现与可核查的证据 |
| --- | --- |
| RHY-01 · A19/A20/A24 | 28 组固定输入同时比较操作、原因、代际、事件身份和完整下一时刻。覆盖医嘱、授权、渠道、已达标、未知、冷却、每日上限、无计划、未知版本、重复及过期。[TS 测试](../../tests/unit/reminder-rhythm.test.ts) · [JVM 测试](../../android/app/src/test/java/com/yjwwuwei/healthwater/RhythmContractTest.java) |
| RHY-02 · A14/A20 | 生产页面实测工作日/休息日、午休、多窗口、跨午夜静音、取消预览、冲突时保留草稿和断网保存后重开。清醒和静音均以开始星期归属，每类最多八段。[生产页面场景](../../tests/vnext/reminder-rhythm.spec.ts) · [修订与幂等](../../tests/unit/reminder-preferences.test.ts) |
| RHY-03 · A14/A22 | 共享向量覆盖纽约缺时与重时、Lord Howe 半小时缺时、加德满都年末、闰日、回拨及跨午夜重叠。回拨期间拒绝在途旧事件，原生可独立安排超过既有投递时钟的下一次有效提醒。以当地自然日求解，账目仍按记录日期查询。设备自动化单独观察时区广播和重启前后代际及下一时刻。[时间契约](../../contracts/reminder-rhythm.json) · [设备观察脚本](../../scripts/reminder-rhythm-device.mjs) |
| RHY-04 · A19/A20/A21/A24 | 设备 instrumentation 调用真实 Receiver，检查陈旧代际、旧稍后动作、重复、过期、静音、未知版本、原生写入屏障及实际通知对象。每次 OS 回调读取当前权限、渠道、作息与资料。注入回调和自然投递分别出证。[Receiver 测试](../../android/app/src/androidTest/java/com/yjwwuwei/healthwater/RhythmReceiverTest.java) |
| RHY-05 · A19/A20 | 实际 Repository 写入 250 mL 白水和 200 mL 茶。白水口径触发冷却，已知饮品口径达到目标并顺延到次日。定向撤销后重算，详情导入、替换及撤回与 CORE-07 同一日期统计一致。原设备场景继续验证医嘱导入实际撤销 alarm 和离线重开。[目标与摘要测试](../../tests/unit/goal-plans.test.ts) · [Android 文件与医嘱场景](../../scripts/core08-android-files.mjs) |
| RHY-06 · A19/A24 | 两个窗口用相同基线竞争，过期草稿被拒，命令重放幂等。故障注入涵盖 IDB、原生持久化、回读不一致、补偿失败及重开恢复。引导用例覆盖迟到授权。写账前使旧执行摘要静默，提交后才从账本重建。[协调故障](../../tests/unit/reminder-execution.test.ts) · [引导授权](../../tests/unit/onboarding-permission.test.tsx) |
| RHY-07 · A21/A22/A23/A24 | 设备套件从基线真实源码构建开发 APK，保留签名、开关、起止与间隔，再覆盖安装。API 36 专用 AVD 保存新作息，对照原生回读与系统 alarm。回收后台进程、改变设备时间和时区、真实重启。只在观察到持久投递时刻及活动系统通知时记录自然投递 PASS。每次 run 把实际结果写入 `reminder-rhythm-device.json`，同时记录测试注入和强停边界。[升级路径](../../scripts/smoke-android.mjs) · [系统观察](../../scripts/reminder-rhythm-device.mjs) |
| RHY-08 · A23/A59/A62/A64 | Cloud 实测 360px、200% 字号、键盘及焦点、原引导授权、C06-R1 分页、C07-R1 统计、v3/v4/v5 导入撤回及断网冷启动。八个构建变体、原 Rules 和 Android 完整作业沿用既有工作流。[生产场景](../../tests/vnext) · [Actions 定义](../../.github/workflows/ci.yml) |

## 实测环境与复现

Cloud 使用仓库 `.nvmrc` 的 Node 24 和现有 npm 锁文件。本轮为 Node 24.22.3、npm 11.19.1、Playwright 1.64.1、Debian Chromium **156.0.8078.79**。Actions 的 Playwright Chromium 为 **156.0.8078.4**，Android 使用对应设备系统 WebView。

| 检查 | Cloud 实测 |
| --- | --- |
| `npm run check` | `8eb94cec86c03de20a0ef81896f6435bf410e518`，类型、lint、22 文件共 161 项通过。 |
| `npm run assets:pose`、两版生产构建及 `npm run verify:release` | `4820ef1251475619132ee5e63728970881ace6b3`，三个模型文件校验通过。v3 和 vNext 均通过本地资源与体积检查。源码和 dist 扫描通过，生产依赖审计零漏洞。 |
| `npm run test:e2e`、`npm run test:e2e:vnext` | 同一 `4820ef1` 上使用 Cloud 现有 Playwright 配置及 `/usr/bin/chromium`，v3 8/8，vNext 27/27。原断言保留，无跳过。 |
| JVM | 同一 `4820ef1` 上使用 OpenJDK 21、ECJ 3.42、JUnit 4.13.2 实际编译运行，4/4 方法通过，含全部 27 组共享向量。 |
| Firestore Rules | Cloud **BLOCKED_EXTERNAL**。固定版本模拟器 JAR 下载返回 HTTP 403，配置端口 8085 已被 Cloud 服务占用。独立 Actions 作业在隔离的 demo 模拟器中执行六项规则断言。 |
| Android 完整设备矩阵 | Cloud **NOT_RUN**。由同一提交的 GitHub Actions 专用模拟器运行。人工 TalkBack、厂商真机、强停期间自然投递与正式签名覆盖升级均为 **NOT_RUN**。 |

`de442175a54290fa5f55b9a93be6192db7392e59` 的 Cloud 和 Actions Web 回归均通过。后续补入回拨后的自动重排及第 28 组向量。最终 PR 正文记录此修正的完整交接及被测 HEAD、Cloud 实测数量、PR 合成检出、直接 push 与 PR 的 run/job、开发 APK 摘要及自然投递观察值。检查入口为 [分支 Actions](https://github.com/yjwwuwei/health-water-app/actions?query=branch%3Acodex%2Freminder-rhythm)。

## 合成截图

三个截图来自 `4820ef1251475619132ee5e63728970881ace6b3` 的同一个 Cloud 生产页面场景，视口宽 360px，时区为 Asia/Kathmandu。图像为原尺寸对话框。

| 截图 | SHA-256 |
| --- | --- |
| [工作日和休息日编辑](evidence/reminder-rhythm/rhythm-editor.png) | `96609afcd4a090319945d3be46f92a662407784e6307d2aacb98f5694289d2f5` |
| [七日候选和静音原因](evidence/reminder-rhythm/rhythm-seven-days.png) | `7a5bb687dbcec39aa510cb328b06a805f299936f493347e019a32f577028da6a` |
| [200% 字号预览](evidence/reminder-rhythm/rhythm-week-200.png) | `72017cd0c95200298d10bb219eee051ed6a9fa6e4bb5ed3707e0cb063ef7c516` |

## 首轮失败与运行边界

首轮分支 CI 的 v3 通过，vNext 26/27，作息对话框在 Actions 字体与 200% 字号下横向溢出。修正窄屏按钮换行、时间控件宽度及区间内边距，保留可视宽度断言。Cloud 另一次运行在时钟恰好跨分钟时无法保存 185 mL，trace 显示记录时间超过旧表单的 max 一分钟。现于打开编辑器时刷新时钟，并固定复现该边界。较早的 ICU 时区别名断言改为同时核对实际时区名与 UTC+05:45。插件合并注册后，首次引导测试替身缺少原模块导出，已保留真实导出与授权计数断言。[首轮 Web 失败](https://github.com/yjwwuwei/health-water-app/actions/runs/46689335920/job/142792061351)

原生只存配置代际、资料标识、七个日期的执行状态、最近记录时刻和有限的发送回执。日期超出摘要、配置未知或写后未确认均保守静默。医嘱取消后由用户重新开启。作息不随账本备份跨设备恢复。回退历史二进制前先手动关闭提醒。Android 的非精确闹钟可能延迟，跨系统中断也可能少投一次。发行阻断继续独立跟踪。[Android 闹钟文档](https://developer.android.com/develop/background-work/services/alarms) · [发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
