# CORE-10 离线更新与数据恢复验收

CORE-10 状态为 **review**。基线是 PR #21 的普通合并 `076b780cce0cea66f074d1736c99a166e35cce1c`。首轮产品与测试提交为 `4aa5b6131d201e33b3c54d0c1ff95e313bde077c`，C10-R1 修正提交为 `220956b37279fb9b3b020ff42eae09b7f5d5c94f`。PR 正文列出候选完整 HEAD、两次触发的 CI 和附件入口。[Draft PR #23](https://github.com/yjwwuwei/health-water-app/pull/23) · [派工 #22](https://github.com/yjwwuwei/health-water-app/issues/22) · [ADR 0006](../adr/0006-offline-recovery.md)

## C10-D1 启动失败诊断

在 `b841c0af7d637f8ddb701e9f70bcefc7dc2154b3` 的 push 首轮，第二台 AVD 的 CORE-02 首次启动进入就绪断言的错误分支。读取恢复控件时调试目标已关闭，原异常被覆盖。该次 push 为 10/11，同 HEAD 的 PR 为 11/11。两次各运行一次。该 push 的首错、目标关闭原因，以及更早 main 第三台的挂起原因仍未知。[失败附件 15684807758](https://github.com/yjwwuwei/health-water-app/actions/runs/47033755668/artifacts/15684807758) · [Chat 复评](https://github.com/yjwwuwei/health-water-app/pull/23#pullrequestreview-6163872955)

CORE-02 设备驱动先记录首错的阶段、名称、消息、栈与耗时，再分别采集诊断，最后抛回同一个异常。每次启动只观察有限次数的阶段码。失败时按原测试包和 PID 查询最多 80 行 logcat，仅保留固定标记计数和匹配的退出原因。WebView PID 来自调试端点，页面、上下文、连接和 ADB 各自记录，缺失值为 `unknown`。设备报告仍写入 `core02-android-fresh.json` 或 `core02-android-saved.json`。[启动与诊断](../../scripts/core02-launch.mjs)

运行 `node --test scripts/test-core02-launch.mjs`。实际 Chromium 页面配合可控 ADB 输入，分别验证就绪失败且诊断也失败、页面关闭、诊断全部可读。三组均断言抛出的对象与首错相同。另覆盖清理失败时仍尝试写入 FAIL 报告。新 HEAD 的两次 Actions、设备实测和受控 JSON 在 PR 正文列出。[回归代码](../../scripts/test-core02-launch.mjs) · [Draft PR #23](https://github.com/yjwwuwei/health-water-app/pull/23)

## C10-R1 旧网页版升级

**红测。** 在专属 Cloud 中，用 `git archive` 展开冻结基线，在独立目录按该版锁文件执行 `npm ci` 和 `npm run build:vnext`。Chromium 安装该生产构建后，在同一源切换至评审版本 `522ee55de453c07338cfe752100df8e32eeef42d`。测试提交 `aa4dbed9b891e03c5f3cbc9906054e8499721a52` 保留了评审版本的页面和 worker。点击真实「保存并更新」后，worker 收到裸字符串、0 个端口，按钮随即保持禁用。另一个旧页有未提交的 317 mL，新开的应用页却只显示普通「确认更新」。测试在要求显示旧版迁移指引处失败。[失败断言与资源指纹](evidence/core10-r1/red-result.json) · [红测截图](evidence/core10-r1/red-companion-on-open.png)

**绿测。** 用同一冻结构建安装旧版，再供应修正后的生产构建。单旧页场景中，已经打开的新页收到旧按钮请求并显示步骤。双旧页场景中，点击旧按钮后再开新标签页也能读到请求。用户可以延后、从设置重新查看步骤，两个旧文档均保持原实例。第二页保留并成功提交了 317 mL。最后一个旧窗口关闭前，新 worker 始终等待。用户断网、关闭该窗口并退出浏览器后，在同一持久化配置中冷开原网址，读到新版和 567 mL。[旧确认按钮](evidence/core10-r1/legacy-confirmed.png) · [第二页草稿](evidence/core10-r1/legacy-other-draft.png) · [迁移步骤](evidence/core10-r1/legacy-migration-steps.png) · [离线重开](evidence/core10-r1/legacy-offline-reopen.png)

**账本核对。** 迁移前后通过界面各下载一份 v5 文件。三条饮水实体的 ID、日期、毫升数和版本逐字段一致，包括一条版本为 2 的删除墓碑。700 mL 次日白水计划、三个杯型（含改名的杯）、饮品快照、恢复记录与原墓碑的关联均一致。两份合成文件各 2777 字节，分别保留导出时间与校验值。其他应用的缓存仍可读。[旧版导出](evidence/core10-r1/legacy-before-v5.json) · [新版离线导出](evidence/core10-r1/legacy-after-v5.json) · [文件与 worker 的 SHA-256](evidence/core10-r1/legacy-migration.json)

旧页没有接收迁移指引或回复草稿握手的代码，原按钮会保持禁用。联网另开原网址可查看指引，也可直接逐页保存、等回执、关闭全部应用窗口后重开。两条旧版场景、原候选 A/B（跨页草稿和在途回执）、404、传输中断、缓存额度异常共 6/6 通过。冻结基线使用仓库支持的 vNext Web 构建，可选姿势模型未打入旧构建。[操作说明](../../README.md#旧网页版点了保存并更新后怎样继续) · [绿测结果及消息实录](evidence/core10-r1/green-result.json) · [Chat 行内评审](https://github.com/yjwwuwei/health-water-app/pull/23#discussion_r4779540377)

## 原 main 的启动失败

**FAIL，根因 UNKNOWN。** 已下载原附件 15608977035，独立核对 ZIP 的 2,830,282 字节和 SHA-256 `00b478e0ffadf165ee575bba5036b4916b4423d33578255a1401329aa2b5187c`，并读取其中 42 个条目的目录、故障 JSON、截图及设备信息。该次 main CI 46888785757 是 attempt 1，10/11。第三台 API 36 AVD `water-core07-target` 的 React 壳与“正在读取本地记录…”已显示，20 秒内没有出现 `.daily-overview`。当时尚未进入文件选择，模拟器在运行，ADB 在线，系统已启动，WebView 为 133.0.6943.137。此前的 11 项 instrumentation、升级与离线、第二台设备的提醒/回拨/重启、CORE08 文件往返已走过。[原 run](https://github.com/yjwwuwei/health-water-app/actions/runs/46888785757) · [失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46888785757/job/143486919765) · [原始 ZIP](https://github.com/yjwwuwei/health-water-app/actions/runs/46888785757/artifacts/15608977035) · [故障截图](evidence/core10/main-46888785757-startup.png) · [提取结果](evidence/core10/main-failure.json)

原附件未采集故障时的应用 logcat、IDB 请求或初始化分段时间。可以确认测试已连到呈现 React 启动页的 WebView。无法进一步归因于数据库占用、迁移、身份/资料绑定、原生围栏、测试连接延迟或宿主资源。第三台 ADB 的端口警告与卡住之间的因果关系仍未知。附件没有足以判定账本丢失的证据。受控挂起与新设备采样各有其来源。

## 八组验收

| 场景 | 实际验证与证据 |
|---|---|
| C10-01 启动诊断 | 生产组件在第 4 秒提供继续等待、停止、重试及分段诊断。覆盖慢迁移成功、受控 open blocked、长期 pending、拒绝、连续两次退役旧连接、真实 IDB versionchange。两个 Repository 连接验证旧绑定无法覆盖后来资料。保留 20 秒的设备账本就绪断言。[控制器测试](../../tests/vnext/core10-startup.spec.ts) · [跨连接与恢复事务](../../tests/unit/upgrade-slice.test.ts) |
| C10-02 离线记账 | Web 完成预缓存后断网，记两笔、定向撤销、历史、关闭浏览器并以原 profile 离线重开、继续记杯、下载 JSON 并与 IDB 比较每个实体。Android 在飞行模式强停重开后独立记 100/250 mL，撤销后一笔，从系统 Downloads 回读 JSON，逐项核对 ID、毫升、日期、版本与墓碑。Android 结果以同 HEAD 设备附件为准。[Web 路径](../../tests/vnext/journey.spec.ts) · [Android 路径](../../scripts/core10-android.mjs) |
| C10-03 两版本更新 | 同一 HTTP 源先供应生产构建 A，再切至重新编译且入口指纹不同的 B。用户延后后继续记杯，确认切换再关闭页面、断网重开。外部 v5 文件中逐笔实体、含墓碑的版本、目标修订、杯型、饮品快照及恢复关联一致。两份备份各有自己的导出时间与文件摘要。[A 导出](evidence/core10/build-a.json) · [B 导出](evidence/core10/build-b.json) · [指纹与文件哈希](evidence/core10/two-builds.json) |
| C10-04 草稿与在途 | 另一窗口存在未提交编辑或事务已提交、JS 回执尚未到达时，实测更新被拒。主动放弃当前窗口计划草稿后，重复确认仅切换一次。旧窗口继续运行，并能在断网时读取使用过的旧版懒加载文件。保留旧缓存和 100 mL 的原回归。[多窗口测试](../../tests/vnext/core10-update.spec.ts) · [确认界面](evidence/core10/update-draft.png) |
| C10-05 安装失败 | 在提供候选版本的 HTTP 服务上实发 404 及中断响应；独立场景在真实安装 worker 的 Cache API 注入 QuotaExceededError。三种情况下候选均未进入 waiting，旧壳离线重开、读取原记录、继续记杯成功。额度用受控异常覆盖。[故障注入](../../tests/vnext/core10-update.spec.ts) |
| C10-06 存储与恢复 | 额度不足保留输入；真事务 abort 或真实提交后交付失败回执时，跨页继续用同一 commandId 重试，一次命令只保留一笔。身份异常时保存当前可读来源、校验文件、预览、取消或确认。身份写入失败时导入实体、恢复点与回执整批回滚。无法读库时不给出空备份。既有 v3 限制、v4/v5 回滚/并发、医嘱保护门槛继续执行。[JSON 实物摘要](evidence/core10/web-file.json) · [恢复组件测试](../../tests/vnext/recovery.spec.ts) |
| C10-07 第三台 AVD | 预先固定三个样本，依次为空白首次打开、保留已初始化空游客、保留导入账本。每次 force-stop 后主动开启。保留旧回归自身的额外重开，独立记录三个样本。主机时间来自调用 am start 前、Activity 返回、调试连通、观察到账本可用；页面阶段时间从本次 React 启动尝试起算。任一失败即保留证据并中止，未执行的样本可从已记录条数辨认。Cloud 无 KVM/系统镜像，结果由同 HEAD Actions 的 `core10-android-startup.json` 提供。[设备脚本](../../scripts/core08-android-files.mjs) |
| C10-08 可用性与隐私 | 360px/200% 字号下实测键盘焦点、状态播报元素、操作与横向布局。启动诊断只输出允许的阶段码、毫秒、有限错误分类与状态。设备探针只保存日志标记计数。RHY-R1、C06-R1、C07-R1、引导、提醒控制、备份和离线回归沿用现有入口。[慢启动](evidence/core10/slow-360-200.png) · [不可读状态](evidence/core10/error-360-200.png) |

## 首轮 Cloud 结果

类型检查与 lint 通过，187 项单测、8 项 v3 及 40 项 vNext 生产测试通过。八个构建变体各自通过发布资源检查、凭证扫描与 Chromium smoke。Android dev APK、app 测试 APK 与 JVM 单测的结果及本地哈希记录在机器证据中。[逐项命令与退出码](evidence/core10/checks.json) · [Web 离线导出实物](evidence/core10/web-offline.json)

## 环境与限制

专属 Cloud 重新执行 `npm ci`，依照现有锁文件，Node 24.22.3、npm 11.19.1、Temurin JDK 21.0.13.1+2、Playwright 1.65.2、Chromium 159.0.8154.6（revision 1255）。原 11 个 Actions job 均保留。Cloud 的 Rules 实际启动时遭遇 8085 已被服务占用，结果为 **BLOCKED_EXTERNAL**。API 36 完整链路因缺少 KVM/系统镜像在 Cloud **NOT_RUN**。Windows 参数专项交由原生 Windows runner。[工作流](../../.github/workflows/ci.yml)

数据库物理版本沿用 1。确认更新只切换本应用的静态资源；已存实体、命令回执、暂停、上限和提醒偏好沿用既有库。原始数据库保留在设备，迁移前快照用于核对旧版来源，外部备份须在预览后才可合并。回退优先重新打开已有版本或使用既有备份预览。已有 v5 计划或新版作息的资料继续受旧入口写入保护。[数据契约](04_DATA_CONTRACTS.md)

原始挂起的具体依赖仍未闭环。受控存储错误覆盖、模拟器与键盘实测的边界均保留。厂商真机、真实物理断电、TalkBack 和正式签名发行均为 **NOT_RUN**。[持久性发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6) · [工具链剩余事项 #18](https://github.com/yjwwuwei/health-water-app/issues/18)
