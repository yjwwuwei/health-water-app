# Codex 任务清单｜64 项

以下 planned 是初始规划快照，不是已完成记录；实际派工、PR、评审与完成状态以 IMPLEMENTATION_STATUS.md 和对应 GitHub Issue 为准。P0=数据/安全/发布阻断级；P1=核心价值；P2=增强；P3=实验/远期。P0 不等于全部必须最先执行，仍应遵守阶段依赖。

部分 areas 是建议模块名或通配范围，并不声明当前路径已经存在。先在实际仓库定位接缝，再最小修改。当前执行范围由任务 Issue 限定，不因阅读完整清单而自动领取全部任务。

## FND-01｜复核 HEAD、已有说明与基线
阶段：M0 · 优先级：P0 · 状态：planned
依赖：无
范围：README.md；package.json；docs；tests
交付：记录当前 HEAD、工作树与仓库说明，重跑已有检查；生成基线报告。
验收：保留未提交修改与适用 AGENTS.md；失败定位为代码或环境；不删除测试绕过
场景：A63、A64

## FND-02｜固化重构 ADR 与发布红线
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-01
范围：docs/vnext；android/app/build.gradle
交付：形成栈、包名、签名、迁移、云开关 ADR。
验收：列出旧签名当前证据与未知项；定义独立开发包与正式发布审批
场景：A60、A63

## FND-03｜逻辑 v4 契约与兼容映射
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-01
范围：src/core；contracts
交付：定义记录、杯型、目标、命令、备份与 unknown 迁移语义。
验收：v3 导入保留 ID/删除标记与日期；TS schema 有非法值与历史夹具
场景：A05、A07、A12、A16

## FND-04｜抽取 RepositoryPort 与用例
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-03
范围：src/data；src/application；src/infrastructure
交付：现有 IndexedDB 实现适配统一端口，云同步不依赖具体数据库。
验收：事务、outbox、回执原子性有测试；行为不回退，失败不写第二套库
场景：A02、A08、A36

## FND-05｜拆分 App 与隔离异步副作用
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-04
范围：src/App.tsx；src/app；src/features
交付：分离导航、账号、历史、提醒、导入与记录流程。
验收：旧旅程不退化；账号切换取消或隔离旧响应
场景：A01、A37、A41

## FND-06｜建立时区与故障夹具
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-03
范围：tests/fixtures；tests/unit；contracts
交付：加入 DST、旧数据、事务中断、配额和双设备夹具。
验收：夹具不含真实用户信息；测试可控时间而不是依赖当前日期
场景：A08、A09、A10、A11、A15

## FND-07｜扩展 CI 与证据留存
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-01, FND-06
范围：.github/workflows；scripts；tests
交付：建立单元、生产 E2E、规则、原生与秘密扫描矩阵。
验收：各构建使用独立 demo 配置；构建通过不冒充真机测试通过
场景：A63、A64

## FND-08｜能力探测与功能开关
阶段：M0 · 优先级：P0 · 状态：planned
依赖：FND-05
范围：src/app；src/platform
交付：统一平台支持、授权、配置、实验标记。
验收：无 Firebase/AI 仍启动与记录；不支持功能给真实降级，不展示假成功
场景：A17、A47、A53

## CORE-01｜设计系统与基础无障碍
阶段：M1 · 优先级：P1 · 状态：planned
依赖：FND-05
范围：src/ui；src/styles.css
交付：实现令牌、按钮、弹层、表单、Toast、深色和焦点规范。
验收：关键控件可读屏与键盘使用；200% 字体/小屏无主操作遮挡
场景：A59

## CORE-02｜轻量引导与模式选择
阶段：M1 · 优先级：P1 · 状态：planned
依赖：CORE-01, FND-08
范围：src/features/onboarding
交付：无需注册，可跳过目标/提醒；保留老用户配置。
验收：权限在触发功能时申请；不强收集体重/位置/健康资料
场景：A01、A17、A41

## CORE-03｜杯型库与饮品快照
阶段：M1 · 优先级：P1 · 状态：planned
依赖：FND-03, CORE-01
范围：src/features/cups；src/domain
交付：自定义杯、分数杯、饮品、收藏与历史快照。
验收：归档/修改模板不追改历史；营养估算未知值与来源明确
场景：A06、A07、A16

## CORE-04｜新今天页与统一记录命令
阶段：M1 · 优先级：P1 · 状态：planned
依赖：CORE-03, FND-04
范围：src/features/today；src/application
交付：快捷杯、记录状态、清晰目标口径和今日时间线。
验收：记录成功依赖事务完成；重复传输幂等而独立点击可记两杯
场景：A01、A02、A03、A08

## CORE-05｜撤销、编辑与误触恢复
阶段：M1 · 优先级：P0 · 状态：planned
依赖：CORE-04
范围：src/features/history；src/application
交付：明确新增撤销/编辑恢复/删除恢复不同语义。
验收：撤销只作用指定记录；旧 tombstone 不复活；恢复另建 ID
场景：A04、A05

## CORE-06｜历史日历、筛选与批量预览
阶段：M1 · 优先级：P1 · 状态：planned
依赖：CORE-05
范围：src/features/history
交付：按日浏览、来源/饮品过滤、补记、搜索和批量修正。
验收：跨日修正预览影响；批量修改有快照并保护旧汇总粒度
场景：A09、A10、A11、A12

## CORE-07｜目标政策与医嘱记录模式
阶段：M1 · 优先级：P1 · 状态：planned
依赖：FND-03, CORE-02
范围：src/domain/goals；src/features/goals
交付：可跳过目标、未来生效、目标口径、自定义计划与限液记录模式。
验收：不输出通用体重处方；医嘱模式关闭自动加量与竞赛
场景：A09、A13、A16

## CORE-08｜备份恢复与 CSV 互通
阶段：M1 · 优先级：P0 · 状态：planned
依赖：FND-04, CORE-06
范围：src/features/backup；src/platform/files
交付：v3/v4 导入预览、JSON 备份、CSV 安全导出、恢复快照。
验收：重复导入不重复写入；恶意/损坏/越权归属备份拒绝且原库不变
场景：A05、A12、A42、A44

## CORE-09｜本地化与单位区域设置
阶段：M1 · 优先级：P1 · 状态：planned
依赖：CORE-01, CORE-03
范围：src/i18n；src/domain/units
交付：抽离文案，简中优先，繁中英文与明确单位制式。
验收：无含糊 oz 和静默舍入；数字/日期格式变化不改变存储事实
场景：A07、A10、A59

## CORE-10｜离线更新与数据恢复体验
阶段：M1 · 优先级：P0 · 状态：planned
依赖：CORE-04, CORE-08, FND-08
范围：src/app；service-worker；tests/e2e
交付：确认更新、离线重开、存储失败与恢复指引。
验收：新 SW 不清记录库；无网络仍完成记录/历史/导出
场景：A01、A08、A62

## REM-01｜提醒纯规则引擎
阶段：M2 · 优先级：P1 · 状态：planned
依赖：FND-03, FND-06, CORE-07
范围：src/domain/reminders；contracts
交付：定义 send/defer/suppress 与可解释原因。
验收：同输入结果确定；达标/静音/冷却优先于旧计划
场景：A19、A20、A24

## REM-02｜跨午夜作息与多静音区间
阶段：M2 · 优先级：P1 · 状态：planned
依赖：REM-01
范围：src/features/reminders
交付：工作日、周末、午休、会议、夜班计划。
验收：跨午夜不改账目日归属；重叠区间规范化并测试边界
场景：A14、A20

## REM-03｜原生调度与生命周期恢复
阶段：M2 · 优先级：P0 · 状态：planned
依赖：REM-01, REM-02
范围：android/*/ReminderReceiver.java；android/*/ReminderSchedule.java
交付：使用非精确调度并重新检查计划代际/状态。
验收：重启/时区/升级重排；不过期补轰炸，不承诺强停后触达
场景：A21、A22、A23、A24

## REM-04｜通知权限诊断与测试通知
阶段：M2 · 优先级：P1 · 状态：planned
依赖：FND-08, REM-03
范围：src/platform；src/features/reminders；android
交付：区分系统权限、渠道、计划与平台不可用。
验收：拒绝权限不阻塞核心；显示真实下一次预计时间与限制
场景：A17、A18、A23

## REM-05｜暂停、稍后与疲劳控制
阶段：M2 · 优先级：P1 · 状态：planned
依赖：REM-03
范围：src/domain/reminders；android
交付：暂停到时刻/今日暂停/snooze/冷却/日上限。
验收：配置保存后旧 alarm 不绕过；忽略只影响频率，不提高目标
场景：A19、A20、A21

## REM-06｜情境模式与主要提醒设备
阶段：M2 · 优先级：P2 · 状态：planned
依赖：REM-02, REM-05
范围：src/features/reminders
交付：手动专注/会议/旅行与设备角色；不读日历或定位作为必需。
验收：用户可撤销/关闭；无分布式协调时不宣称全局去重
场景：A10、A20、A24

## REM-07｜提醒诊断与解释面板
阶段：M2 · 优先级：P1 · 状态：planned
依赖：REM-04, REM-05
范围：src/features/reminders；src/domain
交付：本地有限日志、原因码与脱敏导出。
验收：不混入其他资料；用户可清理，默认不远程上报
场景：A24、A47、A48

## REM-08｜提醒真机验收矩阵
阶段：M2 · 优先级：P0 · 状态：planned
依赖：REM-03, REM-04, REM-05
范围：android tests；docs/verification
交付：测试至少实际可获得的不同系统/厂商策略并记录未覆盖项。
验收：区分模拟器与真机结果；拒绝/恢复/熄屏/重启/跨日都留证据
场景：A18、A22、A23、A63

## JOY-01｜可重建统计投影
阶段：M2 · 优先级：P1 · 状态：planned
依赖：FND-04, CORE-07
范围：src/domain/insights；src/infrastructure
交付：日周月年、目标版本、缺失与旧汇总质量标识。
验收：全量重建与缓存一致；未知目标不算未达标，分母可见
场景：A12、A13、A16

## JOY-02｜趋势图、日历与文本替代
阶段：M2 · 优先级：P1 · 状态：planned
依赖：JOY-01, CORE-01
范围：src/features/insights
交付：热力图、时段分布、饮品构成与无障碍数据表。
验收：样本不足不编趋势；图表不依赖单一颜色
场景：A13、A59、A61

## JOY-03｜确定性周报与年终回顾
阶段：M2 · 优先级：P1 · 状态：planned
依赖：JOY-01
范围：src/features/reports
交付：模板周报、规律洞察、数据覆盖提示与年终卡。
验收：不产生医学诊断/因果推断；无模型与网络也可生成
场景：A13、A47、A53

## JOY-04｜安全奖励账本
阶段：M2 · 优先级：P1 · 状态：planned
依赖：FND-03, CORE-05
范围：src/domain/garden
交付：每日参与封顶、累计坚持、回归欢迎与重放防刷。
验收：超额量不增加奖励；重复事件/编辑历史不重发，漏记不惩罚
场景：A05、A57

## JOY-05｜水滴伙伴与花园成长
阶段：M2 · 优先级：P1 · 状态：planned
依赖：JOY-04, CORE-01
范围：src/features/garden
交付：种子/幼苗/花园、伙伴反馈与静态降级。
验收：纯工具模式可完全关闭；不出现救命式催饮或枯萎惩罚
场景：A57、A58

## JOY-06｜轻量主题与声音触感
阶段：M2 · 优先级：P2 · 状态：planned
依赖：JOY-05
范围：src/ui；src/platform
交付：季节主题、用户可关闭的短动效、音效与触感。
验收：不持续占用后台；减少动效/静音设置得到尊重
场景：A58、A59、A61

## JOY-07｜隐私优先分享卡
阶段：M2 · 优先级：P2 · 状态：planned
依赖：JOY-03, CORE-08
范围：src/features/share
交付：本机渲染、分享前内容勾选与脱敏预览。
验收：默认无邮箱/备注/精确时间；取消分享不上传任何卡片
场景：A47、A48

## JOY-08｜开源知识卡与内容审阅
阶段：M2 · 优先级：P2 · 状态：planned
依赖：JOY-03
范围：src/content；docs/content-policy
交付：来源、更新时间、适用范围与禁用夸大健康文案。
验收：不用固定系数作为处方；特殊人群只记录自定义计划并提示医嘱边界
场景：A13、A16、A57

## NAT-01｜Android 持久化桥接 PoC
阶段：M3 · 优先级：P0 · 状态：planned
依赖：FND-02, FND-03, FND-04
范围：android；src/infrastructure/persistence/native；contracts
交付：Room 单一账本、类型化命令与平台工厂。
验收：TS/原生共享夹具一致；插件不暴露任意 SQL/路径执行
场景：A02、A07、A24

## NAT-02｜可重入 IDB 到 Room 迁移
阶段：M3 · 优先级：P0 · 状态：planned
依赖：NAT-01, CORE-08
范围：src/application/migration；android
交付：阶段日志、规范化哈希、队列/冲突/墓碑迁移与激活。
验收：各阶段注入崩溃可恢复；激活后不回写旧 IDB；保留只读快照
场景：A25、A26、A27

## NAT-03｜后台记杯原子事务与回执
阶段：M3 · 优先级：P0 · 状态：planned
依赖：NAT-02, REM-03
范围：android；src/application
交付：记录、outbox、回执与汇总原子提交，配置/资料代际检查。
验收：进程不在场仍落盘；重投递去重且双入口并发不漏
场景：A28、A29、A30、A31

## NAT-04｜通知直接记录与撤销入口
阶段：M3 · 优先级：P1 · 状态：planned
依赖：NAT-03, CORE-05, REM-05
范围：android；src/platform
交付：常用杯 action、已记录确认和明确撤销流程。
验收：旧通知无法跨账号写入；保存失败不显示完成，重复 action 一次
场景：A04、A24、A28、A29

## NAT-05｜Android 桌面组件
阶段：M3 · 优先级：P1 · 状态：planned
依赖：NAT-03, JOY-01
范围：android/widgets；src/features/settings
交付：小/中组件、常用杯、更新时间、配置与大字适配。
验收：组件绑定资料且登出失效；重启/进程结束/离线均有一致行为
场景：A28、A30、A31、A32

## NAT-06｜快捷磁贴与应用快捷方式
阶段：M3 · 优先级：P2 · 状态：planned
依赖：NAT-03
范围：android/shortcuts；android/tiles
交付：复用统一后台命令或显式打开记录页的入口。
验收：不创建第三套账本；无权限/未初始化时真实降级
场景：A24、A28、A32

## NAT-07｜原生文件与敏感诊断通道
阶段：M3 · 优先级：P1 · 状态：planned
依赖：NAT-02, CORE-08
范围：android；src/platform/files
交付：系统文件选择/导出、用户预览诊断与大备份分块。
验收：不读取任意外部路径；导出原生权威库而不是旧 IDB
场景：A27、A42、A48

## NAT-08｜原生并发与性能回归
阶段：M3 · 优先级：P0 · 状态：planned
依赖：NAT-04, NAT-05, NAT-06, NAT-07
范围：android tests；tests/fixtures；docs/verification
交付：组件/通知/App 并发、迁移压力与设备证据。
验收：1 万/10 万条测试标设备与 p95；资料/队列/汇总逐项核对
场景：A26、A31、A61、A63

## CLD-01｜v4 云协议与兼容隔离
阶段：M4 · 优先级：P0 · 状态：planned
依赖：FND-03, FND-04
范围：src/cloud；firestore.rules；docs/adr
交付：确定独立 namespace 或严格验证的兼容协议与显式迁移。
验收：旧客户端不抹掉 v4 字段；不擅自冻结旧账号或部署生产
场景：A37、A39、A40

## CLD-02｜端口化同步队列与重试
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-01, NAT-02
范围：src/cloud；src/application/sync
交付：统一 IDB/Room outbox，回执、退避、租约与恢复。
验收：超时后重复请求不重复写；无配额时本地可用且队列保留
场景：A33、A36、A38

## CLD-03｜冲突比较与删除一致性
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-02, CORE-05
范围：src/features/conflicts；src/cloud
交付：本地/远端差异、用户选择、tombstone 与目标冲突。
验收：不以设备钟 last-write-wins；冲突解决基于当前修改而非过期弹窗
场景：A05、A34、A35

## CLD-04｜账号隔离与显式游客认领
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-02, CORE-02
范围：src/features/account；src/application
交付：取消/确认认领、异步作用域、资料切换与原生入口失效。
验收：登录不自动上传游客数据；退出后组件与在途响应不污染新账号
场景：A30、A37、A41

## CLD-05｜安全规则与双设备证据
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-03, CLD-04
范围：tests/rules；tests/e2e；firestore.indexes.json
交付：最小字段、UID 隔离、回执与公开摘要验证。
验收：模拟器交叉访问失败；生产 Rules/索引仅经维护者批准部署
场景：A33、A34、A35、A40、A63

## CLD-06｜隐私中心与账号全链路删除
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-04, CLD-05
范围：src/features/privacy；src/cloud
交付：分项授权、撤回、幂等删除及残留核验。
验收：不只删 Auth；失败不报全删；撤销公开授权不能被旧设备恢复
场景：A45、A46、A47、A48

## CLD-07｜可选口令加密备份
阶段：M4 · 优先级：P2 · 状态：planned
依赖：CORE-08, CLD-06
范围：src/features/backup；src/infrastructure/crypto
交付：审查过的 AEAD/KDF、版本化封装、失败与恢复指引。
验收：错误口令/截断不部分导入；不自创算法，不宣传未实现 E2EE 同步
场景：A42、A43

## CLD-08｜配额观测与真实同步验收
阶段：M4 · 优先级：P0 · 状态：planned
依赖：CLD-05, CLD-06
范围：docs/verification；src/features/account
交付：真实双设备与配额边界，独立云发布开关。
验收：没有凭证标外部阻塞；不启用付费服务，不承诺无限免费
场景：A33、A38、A46、A63

## EXT-01｜Health Connect 最小闭环
阶段：M5 · 优先级：P2 · 状态：planned
依赖：NAT-03, CLD-06
范围：android/health；src/features/integrations
交付：按需读写权限、饮水记录、external mapping 与撤销。
验收：自有写出不会读回重复；旧汇总不伪造逐笔；不可用不阻塞
场景：A49、A50

## EXT-02｜本地自然语言记录
阶段：M5 · 优先级：P2 · 状态：planned
依赖：CORE-03, CORE-04
范围：src/domain/input；src/features/record
交付：解析杯型/数量/相对时间，生成待确认草稿。
验收：模糊输入要求确认；确认前无写库；可手工修正
场景：A07、A51

## EXT-03｜可选语音与标签辅助
阶段：M5 · 优先级：P3 · 状态：planned
依赖：EXT-02, CLD-06
范围：src/features/input；src/platform
交付：系统语音能力、标签字段辅助与清晰数据处理说明。
验收：不凭图推断实际喝掉量；拒绝/退出立即释放采集且有手动替代
场景：A51、A52、A56

## EXT-04｜可选 AI 周报适配器
阶段：M5 · 优先级：P3 · 状态：planned
依赖：JOY-03, CLD-06, EXT-02
范围：src/infrastructure/ai；optional-backend
交付：用户选定统计、结构化输出、确认闸门与费用熔断。
验收：不把 API 密钥放入静态包；模型失败回退模板；不直接写库/改目标
场景：A47、A51、A52、A53

## EXT-05｜可选天气与情境提示
阶段：M5 · 优先级：P3 · 状态：planned
依赖：REM-06, CLD-06
范围：src/infrastructure/weather；src/features/reminders
交付：手动城市优先、缓存与失败降级，只给情境提醒。
验收：不强制精确定位；不依据温度直接开出额外饮水升数
场景：A47、A54

## EXT-06｜邀请制共同坚持小组
阶段：M5 · 优先级：P3 · 状态：planned
依赖：CLD-06, CLD-08, JOY-04
范围：src/features/groups；optional-backend
交付：最小摘要、邀请撤销、限流、退出和屏蔽/举报。
验收：不按毫升竞赛、不默认公开明细；无可靠服务与维护能力则保持关闭
场景：A40、A45、A46、A57

## EXT-07｜姿势互动可选化与隐私回归
阶段：M5 · 优先级：P2 · 状态：planned
依赖：FND-08, CORE-04
范围：src/pose；src/ui/PoseCheckin.tsx；scripts
交付：保留本机姿势娱乐，按需资源与明确非验证声明。
验收：不自动记账或加竞赛分；关闭/后台/拒权释放摄像头
场景：A47、A56、A58

## EXT-08｜扩展功能隐私与攻击回归
阶段：M5 · 优先级：P0 · 状态：planned
依赖：EXT-01, EXT-02, EXT-03, EXT-04, EXT-05, EXT-06, EXT-07
范围：tests/security；tests/e2e；docs/verification
交付：外部文本注入、越权、费用故障、权限撤销与数据出境事实说明。
验收：所有实验关闭仍无意外网络请求；无法验证的外部能力不进入默认发行
场景：A47、A49、A50、A52、A53、A63

## ECO-01｜iOS 与 HealthKit 可行闭环
阶段：M6 · 优先级：P3 · 状态：planned
依赖：CORE-10, EXT-01
范围：ios (new)；src/platform；docs/adr
交付：独立签名/权限/存储 ADR 与真机饮水映射 PoC。
验收：不假定 Android Room 可直接复用；无 iOS 设备/签名则标 PoC 未验收
场景：A49、A50、A60、A63

## ECO-02｜穿戴快捷记录协议 PoC
阶段：M6 · 优先级：P3 · 状态：planned
依赖：NAT-03, EXT-01
范围：wear (optional)；contracts
交付：Wear OS/watchOS 候选最小命令、配对与离线去重协议。
验收：记录来源/确认/重发一致；只宣称有设备证据的平台
场景：A02、A49、A55、A63

## ECO-03｜NFC 与蓝牙杯协议适配 PoC
阶段：M6 · 优先级：P3 · 状态：planned
依赖：NAT-03, EXT-02
范围：src/infrastructure/devices；android
交付：受限 NFC 命令、已知协议适配、模拟器与事件去重。
验收：未知硬件不声称兼容；设备输入不自动当医学验证数据
场景：A24、A55、A63

## ECO-04｜开源贡献与资源供应链
阶段：M7 · 优先级：P1 · 状态：planned
依赖：FND-07, JOY-08
范围：CONTRIBUTING.md；SECURITY.md；docs；scripts
交付：贡献/安全披露/行为准则、第三方许可、资源哈希、SBOM。
验收：不提交密钥或未授权素材；主题包只允许受限资源，不执行远程脚本
场景：A42、A52、A64

## ECO-05｜体验、隐私、性能发布评审
阶段：M7 · 优先级：P0 · 状态：planned
依赖：CORE-10, REM-08, JOY-02, JOY-05, NAT-08, ECO-04
范围：tests；docs/verification
交付：关键旅程、读屏、性能预算、网络与迁移评审；按启用模块加测。
验收：缺陷/未运行/外部阻塞透明；高级模块默认关闭且不拖慢核心
场景：A47、A57、A58、A59、A61、A62、A63

## ECO-06｜签名、旧用户迁移与候选发布
阶段：M7 · 优先级：P0 · 状态：planned
依赖：FND-02, ECO-05
范围：android；.github/workflows；docs/releases
交付：维护者批准的包身份/签名或导出迁移路线、校验和和分层发布。
验收：真实旧数据路径有证据且保留旧 App；云/AI/iOS 未就绪不假装同时支持
场景：A60、A63、A64
