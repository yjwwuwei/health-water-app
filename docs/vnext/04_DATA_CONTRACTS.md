# 04｜数据与行为契约

本文件是目标契约，不是当前仓库已经存在的 API。Codex 应先编写 schema 与迁移测试，再增加字段。保存字段命名可以适配现有代码，但语义不可省略。

## 1. 主要实体
| 实体 | 关键字段/要求 |
|---|---|
| DrinkEntry | id、profileId、schemaVersion、revision、occurredAt UTC、recordedAt UTC、timeZone IANA、utcOffsetMinutes、localDate、amountMl 整数、beverageSnapshot、cupSnapshot、source、externalRef 可选、note 可选、deletedAt、commandId |
| CupTemplate | id、profileId、label、capacityMl、defaultBeverage、icon、sortOrder、archivedAt；变更不追改历史 |
| BeverageDefinition | id、category、name、caffeine/sugar 可选估计值及单位、来源与版本；unknown 不等于 0 |
| GoalPolicy | id、profileId、effectiveFromLocalDate、goalMl 可空、scope、timeZonePolicy、reason、revision；不隐式追溯 |
| ReminderPlan | id、ownerProfile、generation、zonePolicy、awakeWindows、quietWindows、weekdays、mode、interval、dailyCap、cooldown、pauseUntil、enabled |
| SyncOperation | id、profileId、order、entityId、baseRevision、payload、status、attempts；同一重试沿用 id |
| CommandReceipt | profileId、commandId、entityId、result、createdAt；原子保存 |
| ExternalMapping | provider、dataOrigin、ownerProfile、externalId、localId、externalVersion、lastExportedLocalRevision |
| RewardLedger | profileId、rewardDate、ruleVersion、reason、rewardId、points；有唯一键与每日上限 |
| Consent | scope、version、grantedAt、revokedAt；云/AI/健康/公开摘要相互独立 |
| MigrationJournal | sourceSchema、targetSchema、phase、fingerprint、counts、perProfileChecks、error、activatedAt |
| DayProjection | profileId、localDate、总量/白水量、目标口径与版本、记录数、数据质量、builtWithVersion；可完全重建 |

只在需要时新增实体，不能为“架构完整”提前造空表。界面状态不写入云端业务实体。

## 2. 统一命令入口
```ts
type EntrySource = 'manual' | 'widget' | 'notification' | 'voice-confirmed'
  | 'import' | 'health-connect' | 'healthkit' | 'device' | 'pose-confirmed';
type RecordDrinkCommand = {
  commandId: string;
  ownerProfileId: string;
  profileGeneration: number;
  occurredAt: string;
  timeZone: string;
  amountMl: number;
  beverageId: string;
  cupId?: string;
  source: EntrySource;
  externalRef?: { provider: string; id: string; origin: string };
};
```

应用边界验证命令；持久化内核再验证关键约束。事务包含：校验资料代际 → 查询回执 → 写记录 → 写需要的 outbox → 更新必要投影 → 写回执 → commit。成功反馈只能在 commit 之后；提交成功但响应丢失，用相同 commandId 重试返回相同 entityId。

独立主动点击生成新 commandId；系统对同一个通知 action 的重投递重用同一 commandId。通知 nonce 只消费一次；再次喝一杯必须触发新的明确操作，不能无限复用旧按钮。不得用“1 秒内一律去重”代替命令语义。

## 3. 数量与单位
数据库以整数 mL 为基础，与当前契约保持兼容；输入其他单位只在边界转换并显示舍入。US fl oz 与 Imperial fl oz 必须显式区分，不能写含糊的 oz，更不能和重量 ounce 混用。

测试覆盖正负、0、小数、科学记数法、NaN、Infinity、极大值、逗号小数与粘贴文本。产品可设置有限数字上界防损坏并对明显误输入要求确认，但不得把技术上界宣称成人体安全摄入量。不能静默截断数字。异常记录可在确认后保留并标注，医学模式不生成额外补水建议。

## 4. 时间与历史
事实时间用 UTC；发生地时区、当时偏移与归属 localDate 一同保存。旅行时不重写旧记录归属。补记展示明确日期、时间与时区；夏令时不存在的时刻要求修正，重复时刻须确认偏移。禁止以设备时钟作为云端冲突的唯一胜负依据。

普通默认账目按保存的当地自然日归属。夜班清醒窗口如 22:00–06:00 是提醒区间，不自动把 01:00 记录改到前一天。跨区、午夜、月末、闰日、设备时钟回拨都有夹具。

旧 LegacyDaily 继续保存 originalDate 和 origin，不改造为当天 12:00 的假逐笔记录。混合历史显示数据完整性标签，不把“旧汇总+同日新增”错误当作已完全逐笔覆盖。

## 5. 目标与统计
CORE-07 的本地计划在 v5 备份中保存 `planRevisions`。每条包含 `id, revision, date, zone, changedAt, mode, scope, amountMl, meaning, deleted`。普通目标使用正整数毫升；医嘱允许空值或自填 reference/limit，暂停没有数量。按保存日期输出策略身份、修订、模式、目标或空值、记录总量、计入量、未知量和覆盖结论。[计划身份、兼容矩阵与回退](../adr/0003-goal-policy-timeline.md)

记录实际量，与目标投影分离。白水目标只计明确白水；全部非酒精饮品目标按记录饮品量统计，不叫人体“有效吸收水分”。v3 历史没有饮品分类的记录标为 legacy-unspecified，保留原有统计口径，不自动归类白水。

GoalPolicy 的生效日期、口径、值形成历史依据。达标率至少输出 numerator、denominator、excludedUnknownGoalDays、period、scope。用户报告默认只对目标已知且数据口径可解释的日期计算；无记录日标记未记录，不宣称真实未饮水。旧榜单评分约束继续保留，不能用少量补记把无逐笔证据的旧日汇总转为分数。[R03]

奖励与达标分开：日常参与奖励每日一次，规律/长期奖励有上限；超额不加分；奖励唯一键含规则版本但更换规则不能重发已发过的同类日奖励。

## 6. 提醒优先级
建议依序判断：功能/平台可用 → 通知授权/渠道 → 资料与计划代际有效 → 暂停/睡眠/静音 → 今日目标与计划模式 → 最近记录冷却 → 频率上限 → 计划时点 → send。

输出原因示例：PERMISSION_DENIED、CHANNEL_DISABLED、PAUSED、QUIET_WINDOW、GOAL_REACHED、COOLDOWN、DAILY_CAP、STALE_GENERATION、DUE。诊断只存本机有限日志，不能泄露其他账号信息。

刚记录和提醒同时发生：接收器读最新权威状态再决定是否发；通知已显示时新增记录可撤下过期提醒。配置更新取消旧 PendingIntent 并增 generation。多设备允许用户选择主要提醒设备；没有分布式协调时明确可能各端提醒，不宣称自动全局去重。

## 7. 备份协议
保留 `format: health-water`，新增 `version: 4`，包含 exportedAt、schemaVersion、导出范围、实体与必要配置、数据质量和校验信息。明确哪些敏感信息不导出（例如登录令牌、密钥）。

支持只读解析 v3→v4；v4→v3 只允许明确说明损失并预览的兼容导出，不能以兼容为由静默丢字段。导入先验证再预览；重复同一文件不产生重复记录；被删除 ID 不恢复。合并/替换须有恢复快照并区分每个 profile；备份中的账号标识不能作为当前登录授权。

SHA-256 只用于完整性检测，不等于身份认证或防恶意篡改。口令加密备份需 AEAD 验证；错误口令、损坏、截断和超大解压都要失败且保留原库。

## 8. 兼容与隔离
schema、API 能力、数据库激活标记、资料代际四者分别校验。旧组件/旧通知在退出登录之后必须失效；不能把原账号 action 自动记到游客或另一个账号。原生插件不得接收任意 SQL、任意文件路径或未经验证的 JSON 写库请求。

## 9. 必备契约测试
同一组 JSON fixtures 在 TS 与原生端运行：创建、重复、独立连续操作、撤销/删除恢复、未来时间、跨日/夏令时、账号代际、旧格式导入、离线队列、编辑冲突、原生迁移中断与重启。
