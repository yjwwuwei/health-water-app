# CORE-08 验收 · 游客账本备份与恢复

开发基线 `ec18c37878391d98cbf81a16aaf7b8b009eaa126`，冻结的产品代码与测试 `7cfb90562dd228c60d2c21c7b7b683bccffbba89`。本机结果均按下列来源记录。PR 正文另列追加证据后的完整 HEAD 和该 HEAD 的 CI。[派工 #10](https://github.com/yjwwuwei/health-water-app/issues/10) · [Draft PR #11](https://github.com/yjwwuwei/health-water-app/pull/11) · [机器可读证据](evidence/core08.json)

## 交付与兼容

设置页的备份中心可以保存游客 v4 JSON、选择 v3/v4 文件、比较本机与文件内容、确认导入，或预览并撤回指定导入。CSV 先冻结导出范围、笔数和内容，再交给系统保存。Web 显示“已发起下载”，Android 在输出流成功关闭后显示“系统文件已保存”。用户取消、解析失败、写入失败各有独立反馈。[备份中心](../../src/features/backup/BackupCenter.tsx) · [文件适配器](../../src/platform/files.ts) · [Android 系统文档选择器](https://developer.android.com/training/data-storage/shared/documents-files)

- 外部 JSON 包含实体 ID、版本、日期与保存时区、目标历史、墓碑、杯型、逐笔快照、恢复关联。提醒、操作日志、凭证和本机逐批快照不随文件导出。v4 延用原有规范化内容的 SHA-256，提供完整性检查，不提供签名或加密。v3 保留原 UTC 日汇总的粒度、未知饮品及既有云导入路径。
- 读取文件前限 32 MiB；每集合最多 20,000 项，嵌套最多 8 层，通用字符串最多 512 字符，实体、容量、时区、命令、日期与关联另做业务校验。超限整批拒绝。只允许当前游客导入本地账本。文件 UID 不构成登录授权。
- 导入以命令 ID、原文件摘要、资料代际、账本标识和策略绑定预览。严格事务内重新读取受影响数据，写入定向快照、实体、详情、杯型、关联、投影及回执。相同命令返回原回执。独立的无变化操作只留小回执。保留本机冲突值时，导入的墓碑仍能删除有效饮水记录。已删除 ID 一直受保护。[计划](../../src/data/backup-plan.ts) · [事务与恢复](../../src/data/backup-transactions.ts)
- 恢复会核对涉及的版本、内容、关联和回执，整批提交。导入新增的有效项形成墓碑，修改写回原值并遵守版本规则；被导入删除的饮水记录使用预览中所示的新 ID，保留原墓碑和关联。未涉及的后来记录及杯型保留。记录命令的回执持续保留，防止旧命令重放。v4 的固定目标 ID 无法表示“原墓碑和同日新目标并存”，因此预览会明确拒绝会删除本机有效同日目标的整批文件。空资料可以导入目标历史及其墓碑。[固定目标 ID 的兼容决策](../adr/0002-backup-goal-tombstone.md)
- CSV 提供全部有效记录或包含起止日期的范围。输出 UTF-8 BOM、CRLF，容量只写已校验整数；文本使用双引号并加倍内部引号，前导空白、控制字符或 `= + - @` 加单引号。旧汇总另列原始 UTC 日期。来源使用协议类别，含旧云账号或邮箱的 ID 显示 SHA-256 别名。CSV 仅用于分析。[CSV 实现](../../src/data/backup-csv.ts)

## 验收场景

| 场景 | 实际观察 |
| --- | --- |
| C08-01 | 源资料包含 5 个实体、1 个目标、2 个墓碑、2 条逐笔快照、3 只杯（含重命名的初始杯型）及 1 条恢复关联。Chromium 下载到实际文件，第二个独立用户目录从文件选择器导入。关闭进程，断网换时区重开，再下载，逐项核对全部账本字段。跨连接读写并发另测实体、详情和恢复关联。 |
| C08-02 | v3 夹具、带校验和的 v4、旧日汇总与未知字段边界均经单测；截断 JSON、未知版本、超限、重复/非法 ID、其他资料、悬空/循环关联、非法日期/容量/版本和重算摘要的非法业务数据均被拒绝，六个存储保持原值。 |
| C08-03 | 展示策略、删除生效和墓碑拦截、杯型差异、详情补全及关联。差异明细显示最多 20 项并注明总数。验证取消零写入，双窗口在确认前增加同 ID 或同日汇总、修改版本、切换代际和账本标识均要求重新预览。 |
| C08-04 | 在恢复点、中段实体、详情、投影和最终命令回执注入配额失败，六个存储逐项比较。两连接并发重试同一命令只建一个恢复点；再次导入相同文件不增加业务版本、队列或快照。 |
| C08-05 | 重开后可列举恢复点。导入新增、修改、删除及杯型分别核对，另留一笔无关记录和一只后来新增的杯。后续编辑、删除、杯型、详情、命令回执、关联变化均阻止整批恢复。恢复回执失败也整批回滚，重复确认只执行一次。CORE-06 逐批纠错与恢复继续通过。 |
| C08-06 | Python 标准库 `csv.DictReader` 独立检查 222 条含中文、引号、换行和危险前缀的夹具。另从实际下载的三个 CSV 读得 2、512、1 条。20,001 条时明确拒绝，缩到一天后可正常导出。 |
| C08-07 | Chromium 的 `download.saveAs` 之后在宿主文件系统读取字节；Android 的可写源 AVD 在系统文件保存器中取消一次，再分别保存并回读 JSON 和 CSV。另一台空白可写 AVD 通过系统选择器选入传输的 JSON，确认后断网强停重开并重新导出。详见设备证据。 |
| C08-08 | 360 CSS px、200% 根字号，确认无横向溢出，键盘可操作选择、取消、确认，焦点返回打开按钮。Windows Chromium 156.0.8078.4 / i9-13900H，114,152 字节、512 行首次预览 144 ms，竞态后确认其余 511 行 439 ms，CSV 预览 126 ms。20,001 行拒绝用时 834 ms。33,554,433 字节在文件读取前拒绝。这些是本次测量。 |

[单元、并发与故障测试](../../tests/unit/backup.test.ts) · [生产浏览器用例](../../tests/vnext/backup.spec.ts) · [实际文件差异预览](evidence/core08-preview.png) · [200% 预览确认区](evidence/core08-preview-200.png) · [定向撤回预览](evidence/core08-restore.png)

## 本机命令与产物

Windows x64、Node 24.15.0、JDK 21、demo Firebase emulator、Chromium 156。冻结代码执行 `npm run check`（16 文件、83/83），`npm run test:rules`（6/6），`npm run build`、`npm run build:vnext`、各自的 `npm run verify:release`。两套生产测试分别为 `npm run test:e2e` 8/8、`npm run test:e2e:vnext` 17/17，零跳过和重试失败。保留原离线记杯、单笔撤销、断网冷启动、C06-R1 可控 Promise 与双窗口分页回归。APK 由 `npm run build:apk:vnext` 生成，开发包身份检查通过。

以下均来自冻结 SHA `7cfb90562dd228c60d2c21c7b7b683bccffbba89`。路径 `artifacts/core08/test-7cfb905/` **仅本机可取**；GitHub CI 的同名文件由各自 runner 构建，哈希另列。

| 本机文件 | 字节 | 文件 SHA-256 |
| --- | ---: | --- |
| `health-water-vnext-dev-7cfb905.apk` | 10567311 | `c2843b634e4336636cfcab5e3439cff984127de65450edfd8b5475651e79d04a` |
| `vnext-7cfb905.zip` | 5249666 | `9e2512757886ad719b6b4d44c7e09763bfbbb6375c27a20ae3128c3c38c5c3c4` |
| `web-7cfb905.zip` | 5247505 | `5db93de1bb3445f1de79194fb0c8988f0148af8f2d8c7d835198d558c8ec080a` |
| 源资料导出的 JSON · `健康喝水-2026-12-01.json` | 2629 | `678c0968eeb789ea16b8920c698b114ab15ebdfc86b44ca93fbd4f2a379aea11` |
| 断网重开后导出的 JSON · `健康喝水-2026-12-01.json` | 2629 | `32d71ecf75ef9a0e9d1654619bd855160a00b198ea8b4b4e175c70988584eb65` |
| 两条有效记录的 CSV · `健康喝水-2026-12-01.csv` | 424 | `75e285e6c34afc420fbac6468ec24fc7f72b9baaa109bb151a83ad5209dd6236` |

两次 JSON 的导出时刻与校验字段独立生成。测试按原 ID、版本、日期、保存时区、目标、墓碑、杯型、逐笔快照和关联逐项比较。[文件实测索引](evidence/core08.json)

## GitHub CI 与实际设备文件

PR run `46603833064` 和独立 push run `46603826865` 均为 10/10 PASS。Android 构建、设备和文件检查显式检出 `c663b643dd717c8abb58373c2a0f6457fd0ebbfa`。PR 的 Web/Rules 及八个构建 job 实际检出测试合并提交 `f9fa88ca8aa62f7f0930928ddbd01ede88d9a5ff`，两者的 Git tree 均为 `e46f80decea648e5a6db7505f3d4d5704837cbe4`。从本机冻结提交 `7cfb905` 到 `c663b64` 的唯一变更是两台 CI 模拟器启动前的 KVM 权限检查。随后回交提交仅追加本报告、证据及任务状态；该 HEAD 与其独立运行结果见 PR 正文。[PR CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064) · [push CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46603826865) · [分支与回交](https://github.com/yjwwuwei/health-water-app/pull/11)

- `web-and-rules` 执行检查、Rules、两套生产构建和浏览器测试。下载的 Playwright 报告为 v3 8/8、vNext 17/17，均零跳过、零 flaky。复核外部 JSON、CSV 的实际字节与清单 SHA-256，断网重开前后逐字段比对；独立 CSV 解析得到 2、512、1 行。八个构建变体为 web、cloud、native、native-cloud、legacy-import、native-legacy-import、vnext、native-vnext。每个 smoke 日志的下载入口及文件 SHA-256 收录于机器索引。[Web/Rules job](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/job/142491448569) · [生产浏览器文件](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/artifacts/15464353613) · [八个变体](evidence/core08.json)
- Android 原生单元 3/3、设备 instrumentation 3/3。开发签名 v3 原地升级通过，原离线记杯、定向撤销、强停重启、CORE-06 跨日修改和批量恢复均通过。两台独立可写 API 36 AVD、WebView 133.0.6943.137。源设备先取消系统保存，再分别将 JSON 和 CSV 保存至 Downloads 并从外部路径读取。空白目标设备从系统文件选择器导入传输的 JSON，断网强停重开，再经系统保存器导出。输入文件与源文件逐字节相同。重导出的 5 个实体（含 1 个目标和 1 个墓碑）、3 条详情、3 个杯型及 0 条恢复关联逐项相同；含恢复关联的往返另由生产浏览器验证。[Android job](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/job/142491448996) · [设备报告、JUnit 与阶段日志](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/artifacts/15464814452) · [源设备系统保存器](evidence/core08-android-save.png) · [目标设备系统选择器](evidence/core08-android-open.png)

| Android 实际外部文件 | 字节 | 文件 SHA-256 |
| --- | ---: | --- |
| 源设备保存 `健康喝水-2026-12-01.json`，目标设备收到 `core08-ledger.json` | 2906 | `91fbfbe62133bc0ca74fba29151f0e8b844e8c53a20ec742d126603264e0a5a1` |
| 源设备保存 `健康喝水-2026-12-01.csv` | 562 | `977bfb7f916792a5c523e66113f9f2ad9546a5e487cf5f4c4e85579fce52cb2d` |
| 目标设备断网重开后保存 `健康喝水-2026-12-01.json` | 2906 | `5e4c6693ec0b2e07fcfde2e9bdbb635c0c00b3c8d1b76d4a7ddc068598a774cf` |

同一 Android job 的两个 APK 均来自 `c663b643dd717c8abb58373c2a0f6457fd0ebbfa`，开发签名证书 SHA-256 为 `fefdb9f0fc9faae06fc225e1e0101de3532d3e8834c1fa1b26f5e6f4e1b34bd9`。`v3-dev.apk` 仅作 runner 内的升级输入，文件 SHA-256 为 `4cf7601c51a5406fdcc939a3cf1b7c187b246a8cffb61c0a1ba7e09c7ef72387`。下载并解包后的 vNext `app-debug.apk` 为 10,388,205 字节，文件 SHA-256 为 `784456a9bbccca0a9d5597b2666c9e1e1db3a28af858399cab667bba4b87f099`。Actions 产物受仓库访问权限和保留期限制。[开发 APK](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/artifacts/15465762268) · [apks.json 所在设备报告](https://github.com/yjwwuwei/health-water-app/actions/runs/46603833064/artifacts/15464814452)

## 失败与修复记录

- 本机首次类型检查发现文件 input 不支持 React 的 `onCancel` 类型，lint 检出控制字符正则。改用原生取消事件和字符码检查。生产测试首次载入 JSON 夹具缺 Node 的 JSON 导入属性，未收集到用例；随后实际测试发现大字模式取消后焦点丢失。保留原焦点断言，弹窗显式保存触发按钮。另一次提取文件大小检查时留下旧变量，在类型检查报错后清除。
- `3e153dfc792c784d285d940851aca004d78ed562` 的首次推送，提醒测试在接收器写回调度前读到 `nextAt`，JUnit 的原断言失败，设备文件流未执行。接收器先撤下通知再调度，测试现等待主线程空闲后检查原有时间界限。[失败 job 142471597494](https://github.com/yjwwuwei/health-water-app/actions/runs/46597927104/job/142471597494)
- `0cdda8537ab87a4afee13ee45bf50ca2db814e9b` 的设备 instrumentation、升级、原离线和 CORE-06 闭环通过，文件驱动从上一个用例的历史页接手却等待首页，未进入保存器。改为冷启动专用开发资料再定位页面。[失败 PR job 142476892195](https://github.com/yjwwuwei/health-water-app/actions/runs/46599510757/job/142476892195) · [同候选 push job 142476608602](https://github.com/yjwwuwei/health-water-app/actions/runs/46599427792/job/142476608602)
- 本机第二台 AVD 首次选取文件时，DocumentsUI 刚启动，UIAutomator 报空根节点却返回退出码 0，驱动未取得 XML。当次保留 FAIL。改为仅在系统确认生成 XML 后读取，并在有界轮询中等待真实控件；原独立目标仍为空，重试导入与离线回读成功。中间提交 `8b37b3d996c7a29a405e773e09a250b209983005` 的远端流水线被后续推送取消，单列为 cancelled。[中间 PR run](https://github.com/yjwwuwei/health-water-app/actions/runs/46601264604)

- 冻结产品代码 `7cfb90562dd228c60d2c21c7b7b683bccffbba89` 的 PR run 46602201784 有 9/10 个 job 通过。Android 的 3 个设备测试、开发包升级、离线回归及系统保存并回读 JSON/CSV 均已执行，第二台 AVD 在 ADB 注册前退出。模拟器报告当前 runner 对 `/dev/kvm` 无权限，可用磁盘为 79,598 MiB。提交 `c663b643dd717c8abb58373c2a0f6457fd0ebbfa` 只调整设备脚本，在每台独立 AVD 启动前向当前 runner 设置原有的用户级 KVM ACL，并检查加速可用性。Git for Windows 的 `bash -n scripts/ci-android-device.sh` 语法检查通过。[失败 PR job 142486128963](https://github.com/yjwwuwei/health-water-app/actions/runs/46602201784/job/142486128963)
- 同一产品代码的独立 push job 142486084384 在提醒测试第 64 行等待 `snoozeAt` 超时。本次日志不足以确定该次系统广播未及时生效的原因。该状态与上述 PR runner 的 KVM 失败分别保留，原时间断言继续执行。[push 失败记录](https://github.com/yjwwuwei/health-water-app/actions/runs/46602196249/job/142486084384)

## 回退与发行边界

数据库仍为 IndexedDB v1，恢复点使用现有 backups/meta store 的新键。回退前应保存并回读 v4 文件。有实际变化的导入应先通过本版本的恢复预览处理；旧客户端能读取基础实体，但不会显示新的定向恢复点。旧 v3 导出不携带全部杯型、逐笔快照及恢复关联。既有导入留下的旧全库快照缺少本轮逐对象的提交后状态，保留原数据；新列表只提供可校验的 CORE-08 恢复点。

正式签名覆盖升级、厂商真机、TalkBack 人工听读、Excel 与手机表格人工打开均为 `NOT_RUN`。厂商设备、正式签名和受损库恢复仍为发行门槛；本轮测试针对健康可写库与预置故障，LevelDB 首次损坏根因、真实损坏库可恢复程度继续由 #6 跟踪。旧附件和历史失败证据的 421 个文件复核一致，审批保护的 TEMP AVD 保留。本机 Android 对照使用两台本轮新建的可写 AVD，恢复网络后已关机。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
