# Repository working agreements

## Project and roles
健康喝水是 Android 优先、离线优先的饮水记录与习惯陪伴应用。核心无需账号、网络、AI 或收费服务。

维护者已选择 Chat 负责规划/派工/评审，Codex 负责实施/验证/PR；GitHub 保存共同上下文。入口为 `docs/vnext/README.md`，协作规则为 `docs/vnext/GITHUB_WORKFLOW.md`，当前首轮任务为 GitHub Issue #3（FND-01），总控为 #2。

## Before work
- 先读适用的更具体 AGENTS.md、当前任务 Issue、README、package.json 与实施状态。
- 检查 HEAD、分支和工作树，保护未提交修改；不要 hard reset、清空工作树或强推。
- 事实以当前源码和实际运行证据为准；历史报告与目标规格不是本轮测试结果。分歧要记录，不回退更新工作或擅自放宽验收。
- 默认保留 React/TypeScript/Vite/Capacitor；必要改变先写 ADR 和迁移影响。
- 当前 Issue 限定本轮范围。完整 backlog 不是一条自动执行所有阶段的命令。FND-01 只交基线报告，不顺手重构业务。

## GitHub delivery
- 使用独立 `codex/<task-id>-<slug>` 分支和小 PR，不直接写 main、不自行合并、不自动发布。
- 规划 PR 未合并时按任务说明建立堆叠分支/PR；合并后重新核对 base 和 diff。
- 每个 PR 关联任务和 base/head SHA，报告实际变更、命令/结果、未运行项、Axx 验收、迁移/回退与风险。
- 任务状态在 `docs/vnext/IMPLEMENTATION_STATUS.md`；`BACKLOG.md` 保存需求与依赖。提交 PR 只到 review，评审且合并后才可 done。
- 有限会话结束时回交当前成果与下一项，不宣称剩余任务已排入后台。没有单独批准，不部署生产、不启用收费、不更换生产包身份、不删除真实资料。

## Data invariants
- 本机事务提交后才报告保存成功；实体、必要 outbox 和幂等回执原子写入。
- 同一 commandId 重试不重复，两个独立主动操作不能被全局防抖合并。
- 游客/各账号严格隔离；切换账号隔离异步响应并使旧通知/组件动作失效。
- 原始实体是事实；统计/奖励是可重建投影；删除 ID 不被旧备份复活，显式恢复另建 ID。
- 旧日汇总保留原粒度/UTC 日期，不编造逐笔时间、饮品或目标；旅行不重排旧历史。
- 同一设备资料只有一个可写权威账本；原生迁移 ACTIVE 后不能静默回写旧 IDB。
- UI 不直接访问数据库或 Firestore；记录入口统一走经过验证的命令。
- 私钥、令牌、生产凭证、健康明细不进入代码、PR、日志和公开测试夹具。

## Health and UX
不把固定毫升或体重公式当人人适用的医学目标；超额不加奖励，不鼓励短时补差额，不惩罚断签。AI/照片/姿势不证明真实饮水，智能输入经用户确认才记账。默认不上传、不持续录音、不后台开相机。离线、失败、权限拒绝、冲突、读屏、大字、减少动效和不支持降级均属于验收，不用假按钮或假成功占位。

## Validation
依实际 package.json 运行 typecheck/lint/unit、构建、release 检查、生产 E2E、隔离 Rules 与受影响 Android 检查。环境要求以实际仓库为准。Rules 只能用 demo/emulator；不得误连生产。

证据状态为 PASS / FAIL / NOT_RUN / BLOCKED_EXTERNAL。构建不等于真机验收；历史 PASS 不等于本轮 PASS。不删断言、关扫描、盲目升级依赖来刷绿。缺设备/签名/权限如实记录；真实旧用户升级、生产配置和正式发行保持独立人工门槛。
