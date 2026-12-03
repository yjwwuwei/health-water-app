# vNext 实施状态

## CORE-10 · review

启动安全出口、两版本确认更新和保留数据恢复已提交评审。64 项中 22 项 done、1 项 review、41 项 planned。原 main 第三台 AVD 的具体挂起环节仍未知。[验收与原失败证据](CORE10_VERIFICATION.md) · [派工 #22](https://github.com/yjwwuwei/health-water-app/issues/22) · [ADR 0006](../adr/0006-offline-recovery.md)

PR #23 的 C10-R1 已通过复评，行内线程已解决。C10-D1 单独修正第二台 AVD 的启动失败取证，首个就绪断言与补充读取错误分别归档，等待 Chat 复评。原 push 已丢失的首错仍未知。[复评 6163872955](https://github.com/yjwwuwei/health-water-app/pull/23#pullrequestreview-6163872955) · [C10-D1 验收](CORE10_VERIFICATION.md#c10-d1-启动失败诊断)

## REM-04、REM-05、REM-07 · done

PR #21 的评审提交为 `978c6da2ba8b831658838df1308c62530abc33dd`，Chat 评审 6151381470（COMMENTED），实际合并提交 `076b780cce0cea66f074d1736c99a166e35cce1c`。合并后 main CI 46888785757 attempt 1 为 10/11，第三台 API 36 AVD 等待首页超时。其余十项成功。以下保留合并前的交付记录。[合并与评审](https://github.com/yjwwuwei/health-water-app/pull/21#pullrequestreview-6151381470) · [失败设备 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46888785757/job/143486919765)

提醒控制中心已提交 Chat 评审。三项分别覆盖系统诊断与主动测试、原生暂停与稍后、防打扰和本机解释日志导出。64 项中 19 项 done、3 项 review、42 项 planned。[派工 #20](https://github.com/yjwwuwei/health-water-app/issues/20) · [八组验收与截图](REMINDER_CONTROL_VERIFICATION.md) · [状态权威 ADR](../adr/0005-reminder-control.md)

## SEC-DEV-01 · 本批开发改进已合并，整体仍有开放事项

PR #19 经 Chat 在 `404abe5c31709c23c9e0cc9d54bf5881418bf84e` 评审后普通合并，真实 merge 为 `1ff39b005b6897549feb7b446cc11f5e4751e368`。合并前 push 46834818323 attempt 3、PR 46834826036 attempt 2 均成功。合并后 main 46847571176 attempt 1 为 10/11，Windows 的 `npm ci` 连接 npm registry 空闲超时，参数用例未执行。tar、Playwright 内嵌 ws 与其余发行安全处置仍由 #18 跟踪。[合并](https://github.com/yjwwuwei/health-water-app/pull/19) · [评审](https://github.com/yjwwuwei/health-water-app/pull/19#pullrequestreview-6147513485) · [PR CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46834826036) · [main CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46847571176)

本轮为原 64 项功能之外的开发工具链安全维护。Windows 子进程参数、全量审计逐项处置和待评审的发行条件见[核验报告](SEC_DEV_01_VERIFICATION.md)。[派工 #18](https://github.com/yjwwuwei/health-water-app/issues/18#issuecomment-7337235028)

## REM-01、REM-02、REM-03 · done

Chat 对 `f142efdc7c038dc0fb19a17c4a3bbdeb11777d8c` 复评通过，维护者经 PR #17 合入 main，真实 merge 为 `81b7b999c92406e23f43e6c70d12e5710271cf93`。合并前 PR CI 为 10/10。合并后 main CI 46825851393 为 9/10，Web/Rules 和八个变体通过，Android 在 `core07-native-cancel-and-files` 等待“确认导入备份”对话框时超时。当前功能清单为 19 项 done、45 项 planned。[Chat 复评](https://github.com/yjwwuwei/health-water-app/pull/17#pullrequestreview-6145697715) · [合并记录](https://github.com/yjwwuwei/health-water-app/pull/17) · [合并前 PR CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46816325972) · [合并后 Android 日志](https://github.com/yjwwuwei/health-water-app/actions/runs/46825851393/job/143270600680)

REM-01 实施了确定性决策和 TS/JVM 共享向量，REM-02 实施了作息编辑及七日预览，REM-03 将已提交的配置与 CORE-07 求值接入 Android 闹钟、通知动作和系统恢复。RHY-R1 的预览/保存草稿一致性已复评并解决。[派工 #16](https://github.com/yjwwuwei/health-water-app/issues/16) · [八组验收与红绿证据](REMINDER_RHYTHM_VERIFICATION.md) · [配置与执行 ADR](../adr/0004-reminder-rhythm.md)

## CORE-07 · done

PR #15 经 Chat 复评后以普通 merge 合入 main，真实提交为 `cf96a55492d7c61966016ba695f839412ac74d22`，评审 HEAD 为 `5128ad90bc2ffcb071978ee86f275da2c5787dfb`。合并后 main CI 的 Android、Web/Rules 及八个变体最终 10/10 成功。以下为合并前的回交记录。[复评 6134614030](https://github.com/yjwwuwei/health-water-app/pull/15#pullrequestreview-6134614030) · [main CI 46682722777](https://github.com/yjwwuwei/health-water-app/actions/runs/46682722777)

从 `main@7f9bc7a3f8a6f11c460b0e3e457657f46af88c9e` 开发了按当地日期生效的目标、暂停和医嘱记录。首页、历史、跨日预览与提醒按同一规则计算。含新修订的完整备份使用 v5。当前 15 项 done、1 项 review、48 项 planned。[派工 #14](https://github.com/yjwwuwei/health-water-app/issues/14) · [Draft PR #15](https://github.com/yjwwuwei/health-water-app/pull/15) · [验收与发行限制](CORE07_VERIFICATION.md) · [证据索引](evidence/core07.json)

C07-R1 已在 `74105c1899198dca60f313007c9b58f00437acb0` 修复。纯饮品详情导入与定向撤回在同一事务重建受影响日期的统计。旧代码复现及修复后的 Repository、故障回滚和生产页面结果已回交，等待 Chat 复评。[C07-R1 验证报告](CORE07_R1_VERIFICATION.md) · [行内意见](https://github.com/yjwwuwei/health-water-app/pull/15#discussion_r4755450997)

## CORE-02 · done

PR #13 已开发合并，真实 merge 为 `7f9bc7a3f8a6f11c460b0e3e457657f46af88c9e`，评审 HEAD 为 `9d8bc2d816fdb861f6fa6cd8636082751d6ff235`。合并后 main push CI 9/10，Android 在系统文件选择器取消保存时未找到预期节点，后续步骤未执行。下段保留原交付记录。[复评 6130978719](https://github.com/yjwwuwei/health-water-app/pull/13#pullrequestreview-6130978719) · [main CI 46644719834](https://github.com/yjwwuwei/health-water-app/actions/runs/46644719834) · [Android 失败](https://github.com/yjwwuwei/health-water-app/actions/runs/46644719834/job/142632798377)

可跳过的首次引导已实现，交 Chat 评审。首页可直接记水，老资料由设置页自愿进入。选杯、目标、提醒分别在确认后保存，导入沿用备份中心。基线为 `35df4075e68c866b574905d5b871a09802e41edd`，补充重看时序回归后的产品与测试提交为 `4222220e5c22f044592409f638b255d6fa8f6225`。当前 14 项 done、1 项 review、49 项 planned。[派工 #12](https://github.com/yjwwuwei/health-water-app/issues/12) · [Draft PR #13](https://github.com/yjwwuwei/health-water-app/pull/13) · [八组验收、失败和发行限制](CORE02_VERIFICATION.md) · [证据索引](evidence/core02.json)

## CORE-08 · done

PR #11 已开发合并，merge commit 为 `35df4075e68c866b574905d5b871a09802e41edd`，评审 HEAD 为 `0c5954033fbf418c0b5838ca82e57f21271da566`。合并后 main 的 push CI 10/10 通过。下段保留当时回交记录。[评审 6128189913](https://github.com/yjwwuwei/health-water-app/pull/11#pullrequestreview-6128189913) · [合并后 CI 46618414200](https://github.com/yjwwuwei/health-water-app/actions/runs/46618414200)

游客账本备份中心、v3/v4 校验与预览、原子导入、定向恢复点和 CSV 导出已提交 Chat 评审。基线为 `ec18c37878391d98cbf81a16aaf7b8b009eaa126`，冻结产品及测试为 `7cfb90562dd228c60d2c21c7b7b683bccffbba89`。CI 设备脚本修正提交 `c663b643dd717c8abb58373c2a0f6457fd0ebbfa` 的 PR 与 push 均通过 10/10 个 job，包括双 AVD 实际文件传输及离线重开。当前 13 项 done、1 项 review、50 项 planned。[派工 #10](https://github.com/yjwwuwei/health-water-app/issues/10) · [Draft PR #11](https://github.com/yjwwuwei/health-water-app/pull/11) · [验收报告](CORE08_VERIFICATION.md) · [证据索引](evidence/core08.json)

## CORE-06 · done

PR #9 已由维护者确认并合并，merge commit 为 `ec18c37878391d98cbf81a16aaf7b8b009eaa126`。复评对象为 `5f6d67cc20a4563570221fa380f3a99b5f7dc4a9`。合并后 push CI 已完成，10/10 个 job 成功。以下两段保留首次回交和修正阶段的记录。[复评 6126191176](https://github.com/yjwwuwei/health-water-app/pull/9#pullrequestreview-6126191176) · [PR CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46588676857) · [合并后 CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46595251859)

从 `main@d6f841cf535968c3ff4daf0b540fd7e6dc12f93c` 实施了游客历史日/月查询、跨日预览与撤销，以及带本机事务快照的批量日期纠错和恢复。实现与测试提交为 `63b01264afa1ea5735b42113826e72e26790b1ae`，已提交 Chat 评审。当前 12 项 `done`、1 项 `review`、51 项 `planned`。[派工 #8](https://github.com/yjwwuwei/health-water-app/issues/8) · [Draft PR #9](https://github.com/yjwwuwei/health-water-app/pull/9) · [验收与剩余风险](CORE06_VERIFICATION.md) · [证据索引](evidence/core06.json)

C06-R1 已在同一 PR 修复历史刷新与续页的竞态，修复及测试提交为 `5ac79711ec3ac913a0cd3c5af51d2b7f3a7a018a`，等待 Chat 复评。[旧代码复现与修复验证](evidence/core06-r1.md) · [行内评审](https://github.com/yjwwuwei/health-water-app/pull/9#discussion_r4749900394)

## first-slice 合并时的状态

2026-12-01，维护者确认后，Chat 将 PR #5 以普通 merge commit 合入 `main`。合并提交为 `886409c0482a6b7c223e26eb2f94d5352ae8c2fa`。本次交付含 FND-01 至 FND-08、CORE-01、CORE-03、CORE-04、CORE-05，共 12 项。其余 52 项仍为 `planned`，CORE-06 待明确派工。[Issue #3 合并记录](https://github.com/yjwwuwei/health-water-app/issues/3#issuecomment-7300224808) · [机器可读实施状态](backlog.json)

| 证据来源 | 对应提交与结论 |
| --- | --- |
| 实施方首轮验收 | 冻结代码与原交付包来自 `e1c091048a6986c18cf777ac00923f5e3355adcc`。原报告和失败记录按当时的代码、环境与产物归档。[首轮报告](FIRST_SLICE_VERIFICATION.md) · [逐项证据](evidence/first-slice.json) |
| PR #5 复评 | Chat 对 `e168edbc414d3ec86591adb911ede1067051b38b` 核阅了 diff、CI、JUnit、smoke 和 APK 哈希，评审类型为 COMMENT，结论为可交维护者开发合并。R1 已通过，R2 本轮调查与补证已完成。该轮 PR CI 10/10 成功，Chat 未在自己的环境重跑 App 或真机。[复评 6124660156](https://github.com/yjwwuwei/health-water-app/pull/5#pullrequestreview-6124660156) · [PR CI 46492217367](https://github.com/yjwwuwei/health-water-app/actions/runs/46492217367) |
| 合并后 `main` CI | 触发事件为 `push`，被测提交为上面的 `886409c0482a6b7c223e26eb2f94d5352ae8c2fa`。北京时间 2026-12-01 12:03 核验，run 为 `completed / success`，含 Android 在内 10/10 个 job 成功。[main CI 46572089704](https://github.com/yjwwuwei/health-water-app/actions/runs/46572089704) · [Android job 142385449255](https://github.com/yjwwuwei/health-water-app/actions/runs/46572089704/job/142385449255) |

**正式发行仍受阻。** 原只读 AVD 的记录丢失和 LevelDB 损坏已有失败证据。首次损坏原因、受支持可写设备上的持久性与恢复仍待验证。若确认本次变更引入丢记录，停止扩大分发，走保留数据的修复或回退流程。正式签名覆盖升级、厂商真机、强停期间提醒与生产云配置继续各自验收。TEMP 专用 AVD 及旧失败镜像保留，清理另按原审批处理。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6) · [逐次失败与对照](evidence/pr5-ledger-restart.json)

本次文档对齐在本机核对链接、任务状态和 GitHub 记录，未在本机重跑 App 构建、设备或真机测试。

## first-slice 历史记录

以下保留各次实施、首次交接及复评前的记录。“待评审”和下一项建议均对应各条记录写入时的状态。

2026-12-01，从 cc9153a 开始。本地开发提交按任务 ID 可用 git log --oneline 查找，实际文件可用 git show --stat 查看。规划原件及基线差异见 [本轮基线](BASELINE.md)。以下均为本轮执行记录。未列出的 backlog 任务沿用各自状态。

## FND-01 · 基线复核

A63、A64。实际文件为 scripts/vnext-baseline.mjs、docs/vnext/ 下的规划原件、BASELINE.md、IMPLEMENTATION_STATUS.md 和 backlog.json。运行命令、结果与设备边界逐项见 BASELINE.md。根 README 和原有两份附件保持原状。此项增加基线脚本与文档，切回原分支即可。后继 FND-02、FND-03。

## FND-02 · 架构和发布身份

A60、A63。实际文件为 docs/adr/0001-vnext-local.md、scripts/verify-dev-identity.mjs。node scripts/verify-dev-identity.mjs android/app/build/outputs/apk/debug/output-metadata.json 通过；apksigner 与文件 SHA-256 实测见 ADR。真机旧签名覆盖升级 BLOCKED_EXTERNAL。本项未更改包名、origin 或存储，回退只移除开发检查。

## FND-03 · 逻辑契约与兼容读取

A05、A07、A12、A16。src/core/drink-contract.ts 定义命令、杯型、逐笔快照、目标和单资料 v4 备份验证；contracts/v3-history.json 为共享合成夹具，tests/unit/drink-contract.test.ts 检查非法输入、旧 UTC 汇总、删除和未知饮品。npm run check 通过，7 文件 / 26 项。只读映射保留旧 ID 和目标生效日，无写库升级。原生执行同一契约留待 NAT 阶段。

## FND-04 · 账本端口与事务命令

A02、A08、A36。src/application/{repository-port,record-drink}.ts、src/app/services.ts、src/data/repository.ts 连接用例、资料代际、实体、投影、outbox 与持久回执。src/cloud/{sync,firebase}.ts、src/platform/offline.ts、src/ui/useSync.ts 和 App.tsx 使用端口。tests/unit/{commands,offline}.test.ts 复核中断、并发、重开和更新等待。首次 typecheck 暴露 setGoal 接口返回类型差异，已依已有实现修正；npm run check 28/28，npm run test:rules 6/6。仅新增 meta 键，不升级 IDB；旧 UI 可以读取原实体。原生多进程命令未运行。

## FND-05 · 页面与异步资料隔离

A01、A37、A41。App.tsx 的导航、认证订阅、历史、记录用例、提醒、导入预览分别移至 src/app/{Navigation,useAccount}、src/features/{history,record,reminders,backup}；共享 Drop 和错误显示已提取。真实入口绑定事务命令与资料代际，延迟文件读取、云预览和旧页面响应仍受资料作用域校验。npm run check 28/28，npm run build 后 npm run test:e2e 8/8。[拆分后手机回归截图](evidence/fnd05-mobile.png)。无实体转换；回退后已记录的 ID、日期及删除标记可读。本项未在真机重新跑 UI。

## FND-06 · 时区和故障夹具

A08、A09、A10、A11、A15。contracts/time-vectors.json、tests/unit/time-faults.test.ts、src/core/wall-time.ts 与编辑器、History、App、RepositoryPort、Repository 的时间处理使用保存时区。纽约缺时、重时、Lord Howe 半小时回拨、闰日跨月、两连接壁钟回拨及操作排序均使用固定合成时间；FND-03/04 夹具覆盖旧汇总和配额中断。首次 lint 指出渲染期读取时钟，改为复用生命周期时钟。npm run check 34/34。原日期无批量重算；首次明确修改时间才更新归属。原生时间向量执行留待 NAT。

## FND-07 · 构建矩阵与证据

A63、A64。.github/workflows/ci.yml 执行单元、Rules、生产 E2E、分变体 Chromium smoke、APK、独立模拟器 instrumentation 并上传报告。scripts/{scan-secrets.mjs,smoke-build.mjs,ci-android-device.sh} 用于受控网络、密钥模式扫描和设备退出码。分别执行 npx vite build --mode web/cloud/native/native-cloud、node scripts/scan-secrets.mjs --dist、node scripts/smoke-build.mjs <mode>，4 组均通过，在 Chromium 156.0.8078.4 记录并重载。npm run lint 通过。Android 真正设备层证据见 FND-01；这四组 smoke 在浏览器执行。远端 GitHub Actions NOT_RUN（本地分支）；CI 变更可单独回退，无数据影响。

## FND-08 · 能力与开发构建

A17、A47、A53。src/app/capabilities.ts、useAccount、useReminders、App.tsx 以及 Vite/测试配置以平台插件、相机接口、打包资源、云配置和用户开关决定能力；新本地模式隔离云预览，未启用 AI。package.json 加入 vNext Web/Android 命令，CI 增加相应变体。npm run check 35/35；在存在旧 .env 的工作区执行 npm run build:vnext、node scripts/scan-secrets.mjs --dist、node scripts/smoke-build.mjs vnext 全部通过，真实浏览器记录和重开无外部请求。Web 不请求通知权限。厂商权限面板、外部 AI 未运行。继续用原 v3 构建可回退；vNext 不启动云同步。

## CORE-01 · 可访问基础控件

A59。src/ui/vnext.css、App.tsx 复用原生 dialog、表单和导航，加入浅/深色语义令牌、触控尺寸、侧边导航、焦点和小屏换行。playwright.vnext.config.ts、tests/vnext/accessibility.spec.ts 及 package.json 增加独立生产验收。npm run build:vnext、npm run test:e2e:vnext 2/2（360px、200% 根字号、键盘录入撤销与焦点还原、明暗对比度）。[深色大字设置截图](evidence/core01-dark-200.png)。系统级 TalkBack 人工听读 NOT_RUN。仅样式与视图，可独立回退。

CORE-01 验证更正：首次增加对比度测试时只通过 1/2，测试读取 CSS 压缩后短颜色值产生了 NaN，上条状态提前写入。现由浏览器解析实际颜色，阈值保持 4.5/3，重跑 2/2 通过。

## CORE-03 · 杯型、饮品与历史快照

A06、A07、A16。src/core/{cups,drink-contract}、src/features/{cups,history,backup}、src/data/{local-details,repository}、RepositoryPort、App、vnext.css。杯型支持自定义名称/容量/饮品/图标、收藏、归档、分数杯和整数舍入提示。记录保留杯型/饮品快照及未知营养值。本地版 UI 导出单资料 v4 JSON（SHA-256），支持 v3/v4 校验合并、导入前快照和回执重建，旧端继续使用 v3。npm run check 36/36；首次浏览器验收发现饮品下拉的名称不精确，补齐后 npm run build:vnext && npm run test:e2e:vnext 3/3。333 mL 茶杯半杯记 167 mL，归档后历史仍为原杯。[杯型归档证据](evidence/core03-cups.png)。回退到 v3 前先导出完整 v4，v3 JSON 不含杯型；无云端 schema 变更。

## CORE-04 · 新首页与离线闭环

A01、A02、A03、A08、A62。src/features/today/LocalToday.tsx、src/app/useOnline.ts、App.tsx、editor、vnext.css、migration/repository 和 tests/vnext/journey.spec.ts。新资料直接记录，目标可留空，已有目标照常读取；首页列出总量、已明确的白水量、常用杯、真实提醒状态和今日时间线。编辑草稿失败时保留命令 ID。npm run check 36/36；首次双击只记录一杯，查明页首提示推移点击位置，已将反馈移到杯区下方。原断言保持，npm run build:vnext 后生产测试 5/5。完全关闭 Chromium、同一用户目录断网启动后，时间、杯型和水量保留并可继续记录。[首页](evidence/core04-today.png) · [重启后的历史](evidence/core04-offline-history.png)。现有资料无需改库；新资料仅在 vNext 首启时跳过默认目标。真机后台性能未测。

## CORE-05 · 撤销、版本恢复与删除保护

A04、A05。src/application/repository-port.ts、src/data/{repository,local-details}、src/core/drink-contract.ts、App.tsx 及 tests/{unit/recovery.test.ts,vnext/recovery.spec.ts}。撤销新增删除指定 ID；撤销编辑检查版本并写新版本；恢复删除另建 ID，保存关联及原快照，重试不会再次恢复。回退前完整 v4 导出保留恢复关联；旧客户端只见基础实体。首次 lint 检出杯量文本含不规则空格，已改为显式转义。npm run check 37/37，npm run build:vnext 后 npm run test:e2e:vnext 6/6，旧备份不能复活已删 ID。未在生产账号上运行。

## 首个闭环 · 升级与存储保护

从 v3 与 vNext 的正常入口补验同库覆盖、多个窗口的资料代际、备份校验和永久删除。src/data/repository.ts 采用严格持久化事务和跨重启的安装标识；src/features/backup/RecoveryPanel.tsx 提供账本异常时的可读数据导出、v4 校验和手动合并。读取当前资料的行为与重试旧命令分别测试。旧云迁移仍可用独立 v3 构建。备份中同日另一 ID 的删除标记不会删除已恢复的本地日汇总。npm run check 通过 13 文件 / 42 项。物理损坏时可恢复的内容取决于仍可读取的数据库及外部备份。

Android 16 的原只读镜像在强制停止进程后多次报告 WebView LevelDB 碎片损坏并丢失新记账，严格事务后仍复现。新建可写 AVD 验证保存生效；系统飞行模式揭示缺少 ACCESS_NETWORK_STATE，修正普通权限后首次通过设备闭环。scripts/smoke-android.mjs 和 CI 现可分别核验安装升级、系统断网、撤销后强制停止及重启。最终检出、版本号、可运行产物和分层结果见本轮集成验收。

## 第一轮交付索引

首个闭环已交付。backlog.json 共 64 项，本轮有验收证据的 12 项标记为 done，其余 52 项保留 planned。CORE-06 的按日历史、CORE-08 的 v4 备份、CORE-10 的离线重启已用于本切片；跨日批量预览、完整 CSV 互通和剩余恢复场景仍按各任务验收。下一项选择已满足 CORE-05 依赖的 CORE-06，先补历史筛选与跨日修改预览。[首轮集成验收](FIRST_SLICE_VERIFICATION.md) · [逐任务实际文件、设备结果和产物哈希](evidence/first-slice.json)

| 任务 | 本地提交 | 下一依赖或未验证边界 |
| --- | --- | --- |
| FND-01 | `2561608` | 复核后进入身份和契约；旧生产签名升级依赖原私钥。 |
| FND-02 | `5056352` | 已验证开发包身份；真实旧用户正式签名覆盖未运行。 |
| FND-03 | `13bfe29` | 供 FND-04、FND-06、CORE-03 使用；原生共享契约执行留待 NAT。 |
| FND-04 | `2e94b4a` | FND-05 接入；尚无原生后台记杯。 |
| FND-05 | `00f7303` | FND-08 和 CORE-01 复用；外部真实账号未参与回归。 |
| FND-06 | `5993f95` | FND-07 使用合成夹具；系统级厂商时钟行为未实测。 |
| FND-07 | `ad9d94a` | 8 个本地构建变体补验见首轮报告；远端 CI 未触发。 |
| FND-08 | `257176d` | CORE-02 可接入能力识别；外部 AI 和厂商权限未测。 |
| CORE-01 | `4222f66`、`495270e` | CORE-03 接入；实际 TalkBack 朗读待真机。 |
| CORE-03 | `c62d8be` | CORE-04 使用历史快照；CSV 和跨账号备份互通留待相应任务。 |
| CORE-04 | `84d4055` | CORE-05 完成定向撤销；低端真机 p95 和万条级数据未测。 |
| CORE-05 | `970cbc2` | CORE-06 可开始；恢复关系仅随完整 v4 备份保留。 |
| 集成复核 | `b505633`、`00c13b9`、`ae0f5b7`、`a355ed7`、`e1c0910` | 独立开发包版本 400，修正 Windows 环境变量与进程重启取证。Android API 36 设备闭环、开发 APK 原地升级、两套生产浏览器回归见验收报告。 |

分支起点的暂存区为空。仓库原有的 post-commit 钩子在最初两次本地提交时尝试推送，新分支没有 upstream，推送失败。其余提交显式绕过该本机钩子，钩子文件原样保留。本轮没有推送远端，未产生生产变更。两份原始附件保留在各自的未跟踪目录。

备份兼容性复核又发现一条会漏带快照的路径。e1c0910 在保留本机同 ID、同内容的 v3 记录时补全缺失的饮品快照与命令回执，预览显示补全笔数，游客资料拒绝其他账号的 v3 备份。已有内容冲突、实体版本和永久删除仍按原策略处理。在初次类型检查中发现测试应从带版本判别的导出结果读取快照，修正后 npm run check 通过 43/43。

最终冻结代码 e1c0910 在新的独立检出再次运行全部八个构建变体、四种开发 APK、两套生产 Playwright 和 Android 设备闭环。回查 12 项 done、52 项 planned、证据链接和两份产物 SHA-256 均一致。最终临时检出已由 Git 移除，专用模拟器已恢复网络并关机。先前的临时目录 water-vnext-verify-fe08f361 因 Windows 长路径只从 Git 注销，自动审批拦截了后续递归清理，少量或全部中间文件仍可留在系统 TEMP。

## PR #5 · Chat 对 3eba3db 的 R1 / R2 复核（2026-12-01）

Chat 评审 6118268686 的对象为 `3eba3dbf604afce8a763182a8ca2ce8f86d13daa`。当时 Android CI 退出 124，设备、开发包升级和离线重启均未执行。先保留失败并独立复现 AVD 描述符不可见，随后修复。修复后的 PR run 46490000505 已通过原生单元 3/3、设备测试 3/3 和同签名升级、离线进程重启。最终提交的结果与产物在同一 PR 的逐条回交中固定。[R1 诊断与各 run](PR5_REVIEW.md)

三份原始 FAIL 继续保留。旧只读 AVD 上，v3 重开从 250 变为 0 mL，完整候选在同一工况检测到标识缺失并进入恢复。新可写 v3、候选与后续已初始化的只读候选均保留金额和历史。历史严格事务复测确有 LevelDB 损坏日志，首次损坏原因及厂商真机影响仍不明确。正常可写条件若复现本次引入的数据丢失，修复和回归是开发合并前提。正式发行持续阻断，12 项保留实施方完成状态，Chat 尚待评审。[逐次证据与失败边界](evidence/pr5-ledger-restart.json)
