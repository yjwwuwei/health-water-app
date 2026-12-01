# CORE-07 目标计划验收

**交接状态为 review。** 设置页可创建、修改和取消未来计划，安排暂停和恢复，或保存用户自填的医嘱参考值、上限及无数值记录。首页保留快捷记杯。游客在两个独立资料之间恢复外部 v5 文件后，可按相同日期查询相同规则和记录量。[派工 #14](https://github.com/yjwwuwei/health-water-app/issues/14) · [Draft PR #15 与最终 HEAD 检查](https://github.com/yjwwuwei/health-water-app/pull/15) · [逐项证据、文件 SHA-256](evidence/core07.json)

## 被测提交

| 来源 | 完整 SHA 与覆盖 |
| --- | --- |
| 最新 main 基线、PR #13 实际合并 | `7f9bc7a3f8a6f11c460b0e3e457657f46af88c9e`。CORE-02 已对齐 done，其原报告保留。合并后 run 46644719834 为 9/10，Android 在 DocumentsUI 取消保存步骤等待输入框 30 秒超时，最后的选择器节点为空。[失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46644719834/job/142632798377) |
| 先行契约与夹具 | `8507f37f35aae88e5d5755bc0998a9dc27191887`。[ADR 0003](../adr/0003-goal-policy-timeline.md) · [数据契约](04_DATA_CONTRACTS.md) · [v3、v4、v5 夹具](../../tests/fixtures/core07) |
| 首轮 Android 证据 | `b04f273faa60718eb19a547c5b4c9a15993a0d6e`。[三台独立 CI AVD 的设备 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46651454995/job/142656457239) · [设备记录、截图、JUnit 与开发包哈希](https://github.com/yjwwuwei/health-water-app/actions/runs/46651454995/artifacts/15490726564) |
| 冻结产品与自动化 | `d0960d20a46a19ef0b38d94f848fee9c2b193da4`。在首轮设备证据后加强生效日和回拨保护、原审计顺序及跨入口文案。本机完整检查和生产包来自此 SHA。最终交接 HEAD、PR 合成检出和设备实测回读见 [PR #15](https://github.com/yjwwuwei/health-water-app/pull/15)。 |

## 八组验收

| 场景 | 结果与实际观察 |
| --- | --- |
| C07-01 · A01/A08/A09/A13 | **PASS**。首个当日目标预览列出已记录的 250 mL。生产页面按 Escape 取消后，固定时钟下两次下载的完整文件逐字节哈希相同。可修改未来计划、预览取消后的接管者、暂停并建立新 ID 恢复。旧入门入口检查接管状态。[生产页面用例](../../tests/vnext/goals.spec.ts) |
| C07-02 · A05/A09/A10/A11/A12/A15 | **PASS**。闰日、跨月年、纽约 DST、跨时区、午夜失效、回拨及已产生的较新事实均有固定用例。日期修改前后两个边界可见。历史旧目标的 ID、版本、旧 UTC 汇总及同日墓碑保留。[事务与日期用例](../../tests/unit/goal-plans.test.ts) |
| C07-03 · A12/A13/A16 | **PASS**。250 mL 白水和 200 mL 茶的总量为 450，两种新口径分别计入 250 和 450。加入 75 mL 未分类逐笔及 100 mL 旧日汇总后，白水仍计 250，175 mL 列为未知，记录总量为 625。旧目标继续按总量。日历、单笔与批量跨日预览、达标抑制复用按日求值，校验了缓存与原始事实。[按日求值](../../src/core/plans.ts) |
| C07-04 · A17/A19/A24/A57 | **PASS 自动化与 API 36**。医嘱区分参考、上限与仅记录，目标值为空，跳过进度和奖励。Android 用户授权后闹钟已排程。确认含未来医嘱的导入后，系统回读 `enabled=false`、`pendingAlarm=false`、`nextAt=0`，授权保留，09:00–21:00、间隔 90 分钟保留。医嘱日离线记 250 mL，再冷启动仍关闭。失败、提交冲突和迟到授权另由可控驱动验证。[Android 导入确认](evidence/core07-android-file-preview.png) · [Android 离线医嘱日](evidence/core07-android-medical-offline.png) |
| C07-05 · A02/A05/A08/A37/A41 | **PASS**。两个真实浏览器标签竞争同日计划，后确认者收到冲突。两条 IDB 连接验证资料代际、预览后导入、版本、相同命令重试与更换载荷。受控配额故障分别落在旧数据快照、计划修订、回执写入处，验证整库等于提交前状态并可重试。[单元及故障注入](../../tests/unit/goal-plans.test.ts) |
| C07-06 · A05/A12/A42 | **PASS**。旧 v3/v4 走原字段和校验路径，v5 覆盖全部修订。未知版本、错误摘要、非法语义、同日冲突、分叉及追改已生效日期会拒绝。独立库保留交错修订的文件顺序。定向撤回为新增计划追加取消修订，后来有修改或涉及已生效的新策略时整批拒绝。[旧目标 ADR 0002](../adr/0002-backup-goal-tombstone.md) · [备份校验](../../src/core/plan-backup.ts) |
| C07-07 · A01/A16/A60/A62/A63 | **PASS 生产 Web 与开发 Android**。Chromium 将实际下载交给独立空白资料，关闭浏览器进程后离线启动，五个日期逐日相等。Android 通过系统保存及打开文件、ADB 外部字节回读与 SHA 校验，在独立空白 AVD 恢复。源、目标各自调整 Android 系统日历并强停冷启动，四天的总量、口径、模式与进度一致。已测试六种旧构建在已有 v5 修订时显式拒绝，以及两种本地 vNext 构建正常写入。[Web 离线医嘱日](evidence/core07-medical-offline.png) · [Android 流程](../../scripts/core07-android-plans.mjs) |
| C07-08 · A47/A59/A63/A64 | **PASS 自动化**。360 CSS px、200% 根字号、Tab/Enter/Escape、控件标签、横向溢出和关闭后焦点均有生产页面验证。完整套件保留首次引导、通知权限次数、C06-R1 可控分页、备份与撤回、离线记杯与重开。[大字预览](evidence/core07-preview-200.png) · [原分页竞态回归](../../tests/unit/history-query-race.test.tsx) |

## 命令与产物

| 实际命令 | 冻结产品的本机结果 |
| --- | --- |
| `npm run check` | 类型、ESLint、Vitest 19 个文件，124/124 通过。CORE-07 新增 15 个单元场景。 |
| `npm run test:rules` | Firebase demo 模拟器 6/6 通过。 |
| `npm run build`、`npm run verify:release`、`npm run test:e2e` | v3 生产浏览器 8/8 通过。 |
| `npm run build:vnext`、`npm run verify:release`、`npm run test:e2e:vnext` | vNext 生产浏览器 25/25 通过，包括原 10 万笔历史查询。两套 E2E 均为零跳过、零 flaky。浏览器为 Chromium 156.0.8078.4。 |
| `npx vite build --mode <mode>`、`npm run verify:release`、`node scripts/scan-secrets.mjs --dist`、`node scripts/smoke-build.mjs <mode>` | web、cloud、native、native-cloud、vnext、native-vnext、legacy-import、native-legacy-import 全部通过记录、重开及兼容检查。含云能力的验证使用 demo 配置。 |
| `npm run build:apk:vnext`、`node scripts/verify-dev-identity.mjs android/app/build/outputs/apk/debug/output-metadata.json` | JDK 21，开发身份 `com.yjwwuwei.healthwater.dev`，版本 400，原生 JVM 3/3。设备 instrumentation 3/3、同开发签名覆盖升级、系统文件与闹钟结果另见 CI。 |

本机专用目录为 `artifacts/core07/test-d0960d2/`。内含两份生产 Web 包、八份变体 smoke 包、开发 APK、Playwright JSON 与测试生成的外部文件。每件构建物的来源、文件名、字节和 SHA-256 见索引。首轮 Android 系统导出的 v5 为 3514 字节，接收侧 `core07-plans.json` 的 SHA-256 与源字节同为 `05bf85391e099537e2849e04d205af9b193ce7a0902dc02afd2acbf18ab7f54e`。重导出的导出时间可变化，测试逐项比较实体、快照、杯型、恢复关联和计划修订。[文件索引](evidence/core07.json) · [首轮 Android CI 开发 APK](https://github.com/yjwwuwei/health-water-app/actions/runs/46651454995/artifacts/15492181189)

## 已保留的失败与边界

- 除基线的 DocumentsUI 超时外，首轮分支 push 的 Web job 在安装 Chromium 系统依赖时下载 Ubuntu 字体失败，退出 100，两套 Web E2E 在该 job 未运行。八个变体和 Android 在该次 push 通过。设备失败诊断现保留前台活动、选择器与应用提示。旧超时的具体成因仍未知。同一首轮 HEAD 在 PR run 的 10 个 job 全部通过。[首轮 push Web job](https://github.com/yjwwuwei/health-water-app/actions/runs/46651454995/job/142656456705) · [首轮 PR CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46652267564)
- 交接提交 `d706d8e4595dd132491fa516624a07c7e4e0e8fe` 的 push 为 10/10。独立 PR run 在新装模拟器点击“直接开始记录”前失败，按钮可见且可用，CDP 自动滚动后连续报告在视口外，18 秒超时。源设备已完成 v5 导出与跨日核查，该 PR job 的后续目标机步骤未运行。设备脚本追加实际 Android 触屏滑动与按钮中心命中检查，随后执行原来的点击、隐藏、重启和权限断言。首轮失败与同 SHA 的成功对照均保留。[失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46654947158/job/142668765702) · [失败诊断与原截图](https://github.com/yjwwuwei/health-water-app/actions/runs/46654947158/artifacts/15493105310) · [同 SHA 的 push 设备实证](https://github.com/yjwwuwei/health-water-app/actions/runs/46654935490/artifacts/15490819201)
- 开发期类型检查检出无效测试夹具的推断和私有字段访问，lint 检出缺少异常 cause。另一次本机验证的嵌套检出导致 ESLint 无法选择配置，独立构建初次缺少 JDK 路径。移出嵌套检出并显式指定现有 JDK/SDK 后完成复验。原失败留在本机本轮目录。
- 首次写入新修订时同一事务保存 `pre-goal-plans:guest` 原旧目标快照。饮水事实、旧目标 ID 与原数据库版本保留。启用当前或未来医嘱会先持久化关闭普通提醒的意愿，再取消并回读原生闹钟，最后重新校验并提交计划。如果系统取消或计划提交失败，界面报告实际状态，重开从持久偏好协调。取消医嘱或恢复普通目标后需用户手动重启提醒。
- 含新计划的完整文件为 v5。旧 v3/v4 文件继续兼容。新模型已接管后，导入旧目标如会改变现有计划则拒绝。撤回保留永久取消记录，已生效或后续修改的计划受保护。回退保留外部 v5 原件，使用支持 v5 的兼容签名版本。历史旧 APK 无法识别该模型。
- **NOT_RUN** 系统 TalkBack 人工听读、逐个事务边界的物理断电、厂商真机跨长时间后台投递。浏览器跨日使用可控时钟，Android 使用可写 CI 模拟器的实际系统日历和闹钟。
- **BLOCKED_EXTERNAL** 正式签名真机覆盖升级、既有 LevelDB 损坏与记录丢失的发行门槛仍由维护者跟踪。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
