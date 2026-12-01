# CORE-02 首次引导验收

真正的新游客可以直接点首页的杯子记水，也可以逐步配置常用杯、目标和提醒。每一步都可以跳过。旧资料从设置页自愿进入。导入按钮打开已有的备份中心，沿用相同的预览、事务及恢复点。状态为 `review`。[派工和八组验收](https://github.com/yjwwuwei/health-water-app/issues/12) · [机器证据索引](evidence/core02.json)

## 版本与检查范围

| 来源 | 实际检出提交 | 检查 |
| --- | --- | --- |
| 最新 main、CORE-08 的真实 merge | `35df4075e68c866b574905d5b871a09802e41edd` | #11 的合并后 push 10/10 通过。原报告和发行阻断继续保留。[main CI](https://github.com/yjwwuwei/health-water-app/actions/runs/46618414200) |
| 首轮 CORE-02 push | `68eadc84dee3e208eeb795eac7c382ae87f5dc03` | 10/10。API 36 实际拒绝通知权限、跳过后冷启、303 mL 收藏及文件往返通过。[Android job](https://github.com/yjwwuwei/health-water-app/actions/runs/46628619412/job/142576903038) |
| 中间 push | `0718e825e64a2da31dbee5a9306e495888ef2025` | 9/10。Android 在文件选择器采集界面时失败，尚未运行这版新加的允许权限场景。[失败 job](https://github.com/yjwwuwei/health-water-app/actions/runs/46630392233/job/142583078370) |
| 本机冻结的产品、单元及生产浏览器代码 | `0f61f1dacac190a2e328cfdf3da9d7926776d7b6` | Win x64、Node 24.15.0、npm 11.12.1、JDK 21、Chromium 156.0.8078.4。含 vNext 目标设置生效日和大字体标签修复。下表和三个本机包均来自此版本。 |
| 设备验证脚本修正 | `205c19d27816eee61d1542c2e96b410d328b3ea4` | 相对冻结版本只改 Android 系统窗口采集脚本。push 10/10 通过，实际系统允许、拒绝、原生计划和文件往返均通过。[验证运行](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768) |

完整交付 HEAD、PR 合并预览的实际检出 SHA 与各自 CI 归属见 [Draft PR #13](https://github.com/yjwwuwei/health-water-app/pull/13)。各次运行按实际被测版本归档。

## 重看入口的补充验证

首次 PR 检查的 head 为 `fb02e3c8e53f47bba1ba6853b6da1c9937c2dea1`。组件测试 107/108，立即重开时实际对话框仍为“饮水提醒”。仓储已经完成一次设置，入口缓存尚未收到订阅刷新时，重看可能读到上一步。另用受控 Promise 暂停订阅分发，在另一操作提交跳过选杯后打开实际组件，在原代码上稳定复现期待目标页却打开选杯页的失败。[首次 PR 检查](https://github.com/yjwwuwei/health-water-app/actions/runs/46635565779/job/142601018878)

修正提交 `4222220e5c22f044592409f638b255d6fa8f6225` 让重看入口在点击时读取当前绑定和已提交进度。用例在订阅仍暂停时要求打开目标对话框。权限用例等待真实完成和迟到授权任务的拒绝结果。修正过程中 jsdom 断言使用了未安装的 matcher，换为校验实际 dialog 的 `open` 属性。[实际入口](../../src/features/onboarding/Onboarding.tsx) · [受控组件回归](../../tests/unit/onboarding-permission.test.tsx)

该提交本机重跑 `npm run check` 109/109（18 文件），引导与权限专项 26/26，`CI=true npm run test:rules` 6/6。v3/vNext 各自执行生产构建、`verify:release` 和 E2E，分别 8/8、23/23，中途跳过、flaky 和未预期失败均为 0。开发 APK 构建和身份核验也通过。下列三个文件仅在本机 `artifacts/core02/test-4222220/`，来源均为该修正提交。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `health-water-vnext-dev-4222220.apk` | 10567311 | `1c96a30ad1df198f5b05ae6320be03036f30ad3b0c042d015087a7fcb513527a` |
| `vnext-4222220.zip` | 5247581 | `26dd142cdc341acb4b2ee12c77286e92d403b9a964a2ea742dab1a84c3c28be6` |
| `web-4222220.zip` | 5245625 | `34601dd5aa01efaee1c9303501ede617b184bc0fd1acdd041e2c261a0d709347` |

## 八组验收

| 场景 | 核验与结果 |
| --- | --- |
| C02-01 · A01/02/03/04/47 | **PASS**。Web 先缓存应用壳，再断网首次打开账本。首页快捷杯可用，无注册或敏感资料表单。全部跳过后目标、提醒及额外杯型写入均为 0。两次独立点 250 mL 得 500 mL，撤销一笔后历史剩 250 mL。另以独立 Chromium 进程离线重开，见 1 笔有效、1 笔墓碑，目标和提醒行均为 0。Android 全新开发包首次运行也在飞行模式。 |
| C02-02 · A06/08 | **PASS**。预览不记账。自定义 321 mL 的事务第一次在写进度时注入配额错误，模板和进度一同回滚，重试只生成一个模板。两条真实浏览器连接中的旧草稿被拒；仓储测试覆盖原模板选择、排序、改名、归档和已有记录快照。强停后已存杯保留，尚未确认的输入不写入。 |
| C02-03 · A05/12/41 | **PASS**。覆盖旧 v3、已初始化空库、原有空 legacy 数据库、仅目标、仅设置、仅墓碑和已有备份。真实生产浏览器从合成旧 localStorage 启动，历史和目标如前，用户可在设置中自愿重看。账本身份异常仍进入原恢复路径。 |
| C02-04 · A05/09/13/16 | **PASS**。跳过保留 null。草稿 1777 mL 退出后消失，显式确认的 1234 mL 按所示本地日期持久化。已有计划、同日墓碑、另一窗口写入或跨午夜均要求重新确认；旧历史保留。首个目标继续使用固定同日 ID。[既有目标契约](../adr/0002-backup-goal-tombstone.md) |
| C02-05 · A17/18/47 | **PASS**。实际组件配可控原生桥，浏览、跳过及退出产生 0 次权限请求；主动开启后才调用，关闭界面后的迟到授权不能写入。已授权、渠道关闭、插件异常、存储失败与补偿失败均有独立断言。API 36 的系统选择、运行时权限位和原生计划证据见下节。 |
| C02-06 · A08/37/41/42 | **PASS**。延迟迁移时不显示邀请。引导偏好读取失败时仍能记水，用户可重试。校验绑定代际、账本身份、引导修订及导入回执数，包含无新增记录的真实导入。双窗口不能用旧草稿写回。保留备份恢复和 C06-R1 原回归，刷新从 199 条已加载变为完整 399 条，399 个不同分钟。 |
| C02-07 · A59/47/63 | **PASS（自动化范围）**。360 CSS px、根字体 200%，首个目标标签实际 28px。生产浏览器核验快捷杯可见、键盘操作、对话框和输入的无障碍名称、退出后的焦点与页面宽度。该流程外部网络来源为 0。TalkBack 人工听读单列在下方。[首页](evidence/core02-home.png) · [大字体确认界面](evidence/core02-goal-200.png) · [未提交的选杯草稿](evidence/core02-cup-draft.png) |
| C02-08 · A01/17/60/62/63 | **PASS（生产 Web、API 36 开发包）**。保留 v3/vNext 生产 E2E、开发签名覆盖升级、快捷记录/撤销/历史的断网进程重启、跨日纠错、两个独立可写 AVD 的系统文件导出、导入、冷启再导出。首次跳过、主动保存杯与系统拒绝权限均取自实际设备流程。 |

生产浏览器执行真实 UI、IndexedDB、文件下载及文件选择。延迟和配额故障仅在指定用例注入。单元层覆盖两条 IDB 连接和可控 Promise。[仓储与提醒测试](../../tests/unit/onboarding.test.ts) · [组件授权测试](../../tests/unit/onboarding-permission.test.tsx) · [生产浏览器验收](../../tests/vnext/onboarding.spec.ts) · [Android 验收脚本](../../scripts/core02-android.mjs)

## 运行命令和产物

| 实际命令 | 本机冻结版结果 |
| --- | --- |
| `npm run check` | 类型、lint 通过。Vitest 18 文件、108/108，新用例 25 个。 |
| `npm run test:rules`，环境 `CI=true` | 本机 demo Firestore 模拟器 6/6。 |
| `npm run build`、`npm run verify:release`、`npm run test:e2e` | v3 生产构建及资源检查通过，Playwright 8/8。 |
| `npm run build:vnext`、`npm run verify:release`、`npm run test:e2e:vnext` | vNext 生产构建及资源检查通过，Playwright 23/23。两套报告的跳过、flaky 和未预期失败均为 0。 |
| `npm run build:apk:vnext` | Gradle debug 单元、打包和开发包身份核验通过，应用 ID 为 `com.yjwwuwei.healthwater.dev`。 |
| 本机补充 `node artifacts/core02/cold-guest-check.mjs artifacts/core02/test-0f61f1d 0f61f1dacac190a2e328cfdf3da9d7926776d7b6` | 对冻结 Web ZIP 的实际应用壳缓存后断网，关闭整个 Chromium，再开独立进程，历史仍为 250 mL。该辅助脚本、浏览器 profile 及原始输出仅存本机。 |

三个本机文件位于检出目录下的 `artifacts/core02/test-0f61f1d/`。来源均为 `0f61f1dacac190a2e328cfdf3da9d7926776d7b6`。本机开发证书 SHA-256 为 `325d6e10a3c0b60b116b84ede5200264a8d3e4c2d938a386ecc655d646d84b41`。下列路径仅本机可访问。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `health-water-vnext-dev-0f61f1d.apk` | 10496607 | `f3b1611ffd7e44e61c1b3b8ec225f37ac99d22cc8bd37f4b7a38f3cb2f6c15b8` |
| `vnext-0f61f1d.zip` | 5248174 | `e8da4629f02018433809cf2d3582f808ea8ccbc110c0c0d5a44cc60af77a2f96` |
| `web-0f61f1d.zip` | 5246222 | `084c7b59591afdfb69e9664777716417d371d239b53863ba3b0c1224d65e45cc` |

## Android 权限与系统文件

首轮 API 36 可写模拟器通过系统权限控制器点击拒绝。首次启动及浏览、跳过后的 `granted=false, USER_SET=false` 相同；主动开启并拒绝后为 `granted=false, USER_SET=true`。错误提示出现，强停重开仍可直接记水。设置页自愿保存 303 mL 杯，冷启只见一个，记入并撤销后总量回到 600 mL。此轮设备原图与 JSON 均已归档。[系统对话框截图](evidence/core02-android-permission.png) · [首轮 Android 原始证据](https://github.com/yjwwuwei/health-water-app/actions/runs/46628619412/artifacts/15477558266)

验证运行 `46632454768` 中，先拒绝，再由用户重新主动开启并点击系统 Allow。Android 读到 `granted=true, USER_SET=true`，设置页确认启用，原生 `nextAt=1796126400000`。强停、离线重启、再查看并跳过后时间相同。JUnit 单元 3/3、仪器测试 3/3。源设备用 DocumentsUI 写出 JSON/CSV 并回读，目标设备导入同一 SHA-256 的 JSON，离线重启再导出，5 个实体、3 个明细、3 个杯型、1 个目标和 1 个墓碑一致。[Android job](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768/job/142590232485) · [系统截图、JUnit、阶段和原始 JSON](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768/artifacts/15481351936)

本次 runner 的 `app-debug.apk` SHA-256 为 `cad00f141e4edda95236f2eccba149ec97bb47ed7c38855549fba1865322c0cf`。同一次构建的升级起点 `v3-dev.apk` 仅在 runner 使用，SHA-256 为 `58fbdd5cba79d646c2b1824d6016926b0a5f0d8d358823d38af4c1102b84c6b1`。八变体均实际执行 Vite 构建、资源检查、扫描和 Chromium 记杯重载。每个 job、smoke 日志及其哈希在证据索引中。[CI 开发 APK](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768/artifacts/15479434981) · [生产浏览器与 Rules job](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768/job/142590232066) · [浏览器原始证据](https://github.com/yjwwuwei/health-water-app/actions/runs/46632454768/artifacts/15480740488)

渠道关闭、权限页面退出时的迟到结果、插件抛错、写库失败和补偿失败由可控原生桥注入。真实系统层用 UIAutomator 选权限按钮，以 Android 运行时权限、原生配置、下一次提醒时间及实际 PendingIntent 判断启用。强停后回到前台会核对原计划，正常查看或跳过已存在的计划保持原设置。[Android 通知权限](https://developer.android.com/develop/ui/compose/notifications/notification-permission) · [Android 停止状态行为](https://developer.android.com/about/versions/15/behavior-changes-all)

## 已保留的失败

- 开发初期类型检查发现 Web Lock 返回类型嵌套，lint 发现焦点处理同步更新 state。两处分别调整为等待锁内任务，以及用 ref 定位焦点。首次单元测试 20/21，把记杯返回的记录 ID 当作快照，修正为读取实际 v4 明细并保持快照断言。首次组件测试遇 jsdom 缺少 `showModal`，沿用仓库对话框测试适配；生产浏览器和设备使用平台实现。
- 在 `0718e825` 的生产界面上实际运行大字体标签断言，期望 28px、测得 14px，原截图和 trace 保留于本机 `artifacts/core02/label-before/`。标签改为相对字号后，同一断言通过。
- 本机 Rules 首次因 4500 端口占用、4400 未监听而中止，6 个用例均未执行。核对进程来源后收尾本次启动的 demo 模拟器，原命令原断言重跑 6/6。补充冷启动后遗留的解包目录也曾被本机 lint 当作源码，产生 4188 个生成文件错误；保留压缩包及测试证据，将该次生成的解包目录移至工作树外，完整 `npm run check` 通过。
- 中间 Android run 在旧包升级与离线历史通过后，读取 DocumentsUI 取消保存的界面时，`uiautomator dump` 以 137 退出。已知退出位置和状态，系统为何终止该采集子进程仍未知。对应 job 及失败 JSON 保留。修正只对 137 重新采集，最多三次，交互所需节点必须存在且来自成功采集的完整 XML，持续失败仍退出。另在本机验证了成功重采、持续 137、其他错误、无根节点、截断 XML 五个分支。[失败原件](https://github.com/yjwwuwei/health-water-app/actions/runs/46630392233/artifacts/15478038840)
- 首次交付 HEAD 的 PR Android 在第二台 AVD 全新安装后连上了 WebView，首页真实 `aria-busy` 仍为 `true`。Playwright 的 matcher 使用自己的 5 秒上限，未采用脚本给设备页面设置的 18 秒。失败运行无法确定账本最终是否就绪。设备验证将相同的就绪断言绑定到原设备时限，另记录连接 WebView、账本就绪的耗时，失败时采集忙碌状态和恢复面板是否可见。其余功能断言按原条件执行。[Android 首开失败](https://github.com/yjwwuwei/health-water-app/actions/runs/46635565779/job/142601018658)
- 修正后的两个实际组件用例在本机 8 次独立运行均为 2/2，保留每次结果于 `artifacts/core02/test-4222220/permission-repeat-*.log`。

## 数据、回退与发行边界

安装体验写入现有 meta 仓库。新建库提示、迁移事实、绑定及库内数据共同判断资格；缺少充分证据的旧安装只提供设置页自愿入口。版本化进度、最近操作和已确认配置按用户动作提交。身份检查失败继续走恢复面板。v4 JSON、CSV 和云账本协议沿用原契约。各安装自己的引导进度和系统提醒不随 v4 文件迁移。[数据契约](04_DATA_CONTRACTS.md) · [事务实现](../../src/data/onboarding.ts)

代码回退可以恢复到本 PR 前的应用版本，新 meta 键可留在原库，已确认的杯和目标仍使用已有格式。保留原应用数据，先用备份中心导出和核验 v4，再采用同签名且版本序号满足平台要求的修复包。卸载、清库、强制 Android 降级都会扩大数据风险。旧包的提醒行为取决于其自身版本，回退后应从原设置复核授权和时段。

| 范围 | 状态与原因 |
| --- | --- |
| 真机 TalkBack 连续听读、厂商电池策略及实际后台投递 | `NOT_RUN`。本轮设备为 GitHub API 36 模拟器，自动化只覆盖语义、焦点和界面操作。 |
| 正式签名从商店版本覆盖升级、受损 LevelDB 在厂商可写设备上的恢复 | `BLOCKED_EXTERNAL`。仍需维护者的签名、真机和既有失败证据，按原发行门槛验收。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6) |
| 干净浏览器从未取得应用壳时的首次离线导航 | `NOT_RUN`。Web 断网首开用例先准备应用壳；APK 已随包携带应用壳。 |

本轮只使用合成资料、隔离的 demo 与 CI 新建的可写 AVD。原附件、旧报告、失败镜像和受审批保护的 AVD 保留。
