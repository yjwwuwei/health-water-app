# PR #5 Android CI 与账本重启复核

Chat 对 `3eba3dbf604afce8a763182a8ca2ce8f86d13daa` 提出的 R1、R2 分别追踪 CI 启动和数据安全。原 12 项为实施方交付，开发合并仍待 Chat 评审，正式发行继续阻断。[原评审](https://github.com/yjwwuwei/health-water-app/pull/5#pullrequestreview-6118268686) · [原验收报告](FIRST_SLICE_VERIFICATION.md)

## R1 · 从 124 到设备验证

| 检出与触发 | 实际执行结果 |
| --- | --- |
| `3eba3db` PR | 等待设备返回 124。当轮只留下三个原生单元测试，未执行 instrumentation、升级或离线重启，也没有启动日志。[原 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46483356002/job/142076287613) |
| `39b9aed` PR，先保留原启动方式复现 | emulator 37.3.10 明确报 `Unknown AVD name [water-ci]`，并报告找不到 `water-ci.ini`。进程在 ADB 连接前退出。KVM 可用，剩余 80,908 MiB。该日志确认本次复跑的原因，原 124 缺少同等取证。首版诊断中的 127 来自子 shell 无法 wait 父进程的子进程，不能据此认定 emulator 的退出码。[失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46488644598/job/142094902366) · [诊断包](https://github.com/yjwwuwei/health-water-app/actions/runs/46488644598/artifacts/15410464665) |
| `1cebd49` PR，固定 AVD 位置 | descriptor、hardware config 和 `-list-avds` 三项均可见。Android 16 启动，WebView 133.0.6943.137，JUnit 原生单元 3/3、设备 3/3，真实开发包升级、离线双击、撤销、历史、强停重开全部通过。[修复后 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46490000505/job/142099715898) · [阶段日志、XML、JSON、截图](https://github.com/yjwwuwei/health-water-app/actions/runs/46490000505/artifacts/15413220041) |
| `1cebd49` push，独立 runner | SDK 包准备时报 `Error on ZipFile unknown archive`，模拟器尚未启动。已保留失败，对 SDK 安装最多重试一次，每次记录真实退出状态，第二次失败即退出。[失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46489991307/job/142099680996) |

`scripts/ci-android-device.sh` 将创建工具和 emulator 指向同一 `ANDROID_AVD_HOME`，验证命名设备后启动。ADB transport 和 Android boot 各有 240 秒上限，并监控进程退出。EXIT 在清理前写入阶段、进程、ADB、剩余磁盘、当前可读的 WebView 版本及脱敏 emulator 日志。工作流在成功和失败时都上传已产生的证据。

Android job 检出 PR head。两个开发变体在同一 job 构建，先核对开发身份与签名，再在已写入合成记录的 v3 flavor 上执行 `adb install -r`。升级保留实体、outbox 和备份；离线重启核对金额、历史和离线标识。`android-test-results` 包含阶段日志、两份 JUnit、`apks.json`、`android-smoke.json` 和合成截图。新 `app-debug.apk` 可从该 run 的 `android-vnext-dev-apk` 获取。CI 的旧版 flavor 只在 job 内用于升级。最终 HEAD 的 run、包哈希和下载入口见[本 PR](https://github.com/yjwwuwei/health-water-app/pull/5)。原交付的 APK/Web ZIP 仍在实施方本机，三种未归档的中间 APK 也没有远端原件。

## R2 · 原失败和有限对照

三份原始 FAIL 均保留。`native` 和 `native-strict` 在原只读 AVD 的同一开机周期内强停、重开 App，均期望 250 mL、实际 0 mL。严格事务复测采到了 Chromium 的两条原始错误摘要，分别为 `Corruption: missing start of fragmented record(2)` 与 `IndexedDB recovering from a corrupted (and deleted) database.`。第一轮未保留对应 logcat。可写 AVD 的 `native-clean` 已通过重开金额检查，失败于找不到“离线 · 本地记录”，之后的历史相等断言未执行。各轮 APK 来自父提交 `970cbc2` 之后的未提交工作树，无法恢复精确 SHA 或原 APK 哈希。原输出、AVD 参数、WebView 取证时点和原结果文件哈希已列在[结构化证据](evidence/pr5-ledger-restart.json)。

本轮使用归档 v3 `cc9153a` 与候选 `e1c0910` 两份原字节。评审修订只涉及 CI、调查脚本和证据，候选运行时代码相同。Windows 专用合成环境使用同一 API 36 Google APIs x86_64 rev 7、同版本 WebView、相同 Pixel 5 配置文件。每次独立启动，禁用快照，飞行模式下确认无默认网络。两个 250 mL 分别确认入账，定向撤销第二笔，读取历史后立即强停 App。复开按新 PID 连接，核对金额和历史，并记录只读账本计数及标识状态。阶段为 FAIL 即保留非零退出，表中“不可读”表示没有可读的首页金额。

| 环境和 APK | 强停前 → 重开 | 观察 |
| --- | --- | --- |
| 原只读 AVD · v3 | 250 → 0 mL，FAIL | 重开后显示首页。v3 没有 vNext 的安装标识。 |
| 原只读 AVD · 候选 | 250 → 金额不可读，FAIL | 弹出恢复面板。localStorage 标识仍在，IndexedDB 标识丢失。该次不能写作“显示 0”。 |
| 新可写 AVD · v3 | 250 → 250 mL，PASS | 历史摘要一致。 |
| 新可写 AVD · 候选 | 250 → 250 mL，PASS | 独立新建 AVD 复测，历史摘要和两处标识一致。第一次尝试在首次读页面时 CDP target 关闭，尚无记录，该 FAIL 单独保留。 |
| 同一新可写候选 AVD 留有 250 mL 后改以只读启动 · 候选 | 500 → 500 mL，PASS | 本次新增与撤销后的历史一致，仅考察这次开机内的 App 进程重启。 |

同一旧镜像上的 v3 也受影响，完整候选能在该工况拦下异常；此次受控结果尚不能将损坏归因于候选。较新的同一 backing 切到只读后仍可通过，单独使用只读参数不足以解释旧镜像的失败。旧镜像的历史状态与其它底层差异仍待调查。本机还保留了两次前置失败的摘要。v3 的 25 ms 双击只记录到 250 mL，未进入持久性对照；另一次全新只读 AVD 因主机剩余空间小于创建 userdata 的要求未能开机。

原只读 AVD 保留着既有合成记录，两个版本失败后均仍读到 3 条存活、3 条已删除的历史实体。这些是跨日总数，无法据此认定所有历史数据被清空。此次按应用 PID 筛选的 Chromium 日志没有再次出现原两条错误。已确认的现象限于历史严格事务复测的底层损坏恢复、原先观察到的金额回退及本轮各环境的行为。最初损坏发生的步骤、硬盘或文件系统机制、不同 WebView 和厂商设备的影响仍未知。

`Repository.checkIdentity` 在本地版初始化时比较 localStorage 与 IndexedDB 的安装标识。外部已知、内部缺失或不同会暂停打开账本，可显式选择校验通过的 v4 备份合并。外部标识丢失或不可访问、两处同时重建、两处标识仍一致而记录部分丢失，都可能绕过这项诊断；标识不能重建缺失行。现有单测验证拒绝损坏备份，合并有效备份后保留可读记录，浏览器回归验证恢复入口及金额。[实现](../../src/data/repository.ts) · [升级单测](../../tests/unit/upgrade-slice.test.ts) · [恢复流程测试](../../tests/vnext/recovery.spec.ts)

## 命令、回退和发布门槛

- CI 在 Linux runner 执行 `bash scripts/ci-android-device.sh`。脚本内的 `:app:testDebugUnitTest`、`:app:connectedDebugAndroidTest` 与 `node scripts/smoke-android.mjs` 均保留真实退出状态。
- 本机执行 `npx vitest run tests/unit/upgrade-slice.test.ts`，4/4 通过。调查脚本按具名模拟器运行，例如 `node scripts/probe-android-restart.mjs emulator-5582 water-test v3 artifacts/vnext/baseline/offline-dev.apk results/v3.json`。各次开机参数及结果见 JSON，原始本机路径不提供下载。未在本轮本机重构建原交付包。
- 本轮没有应用或数据格式迁移。回退 CI 提交会撤去启动修复与诊断；回退调查脚本和报告不会恢复已消失的记录。原附件、数据文件、既往 FAIL 和正式签名身份均保留。
- 开发分支合并等待 Chat 决定。在通常支持的可写环境若复现本次引入的丢记录，须先修复并补回归。正式签名覆盖升级、厂商真机持久性与恢复、强停期间提醒、生产云配置均未验收。正式发行持续阻断。
