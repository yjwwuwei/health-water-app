# Codex 启动指令

## 准备
把整个规划目录放在仓库 `docs/vnext/`，保留现有仓库文件。不要把本包的 README 覆盖根 README；不要把 `AGENTS.vnext.suggested.md` 直接覆盖已有 AGENTS.md。下述文字交给已打开 `yjwwuwei/health-water-app` 的 Codex。

## 启动指令（可直接复制）
```text
你是 yjwwuwei/health-water-app 的实施负责人。按 docs/vnext/ 中的产品、交互、架构、数据、验收与 backlog 规划，把当前喝水 App 升级为离线优先、Android 优先、可长期维护的“健康喝水 · 水滴生活”。你需要实际实现和验证，不只输出另一份计划。

用户允许必要的底层重构。默认保留 React、TypeScript、Vite、Capacitor 与现有可靠记录/迁移/同步语义；不要为换栈而换栈。Android 后台快捷记录在原生单一权威存储与迁移验收完成前不得伪装可用。云、AI、社交、穿戴均为独立开关，不阻塞离线核心。

先读取适用的 AGENTS.md、README、package.json、docs/V3_IMPLEMENTATION.md，以及 docs/vnext/README.md、00_REPOSITORY_AUDIT.md、03_ARCHITECTURE.md、04_DATA_CONTRACTS.md、05_DELIVERY_PLAN.md、backlog.json。规划审阅基线是 b866536b3d1fd324b81c2760d6a93d63ea600583；若 HEAD 已变化，以当前源码为事实，记录差异，复用已实现内容，不回退新工作。

先检查 git status；保留用户未提交的修改。在独立开发分支开展工作，禁止直接覆盖 main、强推、删除原库、修改生产应用身份或把卸载旧版当作迁移方案。没有单独授权不得部署生产 Firebase Rules/索引、发布商店、开启付费服务、删除真实用户资料或公开隐私数据。

按依赖完成 FND-01 到 FND-08。再推进第一个真实纵向切片：新首页、常用杯、记录、撤销、历史、断网重启。满足对应验收后再继续后续 ready 任务。不要并行重写 UI、原生存储、云同步和 AI；每次提交要能运行。不能为了赶进度塞假按钮、硬编码成功状态、伪造统计、删测试或弱化权限。

关键不变量：未登录也能完整记录；本地持久化提交后才反馈成功；重复 commandId 不重复记账而独立操作可分别记录；游客/账号隔离；实体和 outbox 同事务；永久删除不被旧备份复活；旧日汇总不伪造逐笔时间；目标默认明日生效；超额饮水不额外奖励；AI 不直接写库或开饮水处方。

依当前仓库实际环境运行检查：npm ci；npm run assets:pose；npm run check；npm run build；npm run verify:release；生产构建 Playwright；Firestore demo/emulator Rules 测试；涉及 Android 时执行构建、原生单元和可用设备 instrumentation。缺 SDK、设备、生产权限或签名时标 BLOCKED_EXTERNAL/NOT_RUN，继续不依赖它的可验证工作，不宣称已通过。不要把旧文档里的通过结果当作当前运行结果。

每个任务记录 actual-files、命令与真实结果、风险、迁移/回退、对应 Axx 场景、截图/设备证据。更新 docs/vnext/IMPLEMENTATION_STATUS.md；backlog.json 只在有证据时改状态。无法在本次会话完成全部任务时，交付可运行的增量和明确下一项，不假装剩余任务已自动排队或将在后台执行。

第一份交付必须包含基线报告、已完成任务 ID、可运行变更和真实测试结果。生产发布保持人工门槛。现在从 FND-01 开始执行。
```

## 分任务复用提示
```text
继续执行 docs/vnext/backlog.json 中依赖已完成的任务 <TASK_ID>。
先复核 IMPLEMENTATION_STATUS.md、当前工作树和任务对应 Axx 验收。
只实现该纵向范围及必要依赖，不重做已通过任务。
完成后提供变更、命令、实际结果、未运行项、迁移/回退影响并更新状态。
```

## 协作方式
代理说明以仓库适用 AGENTS.md 为持续约束；本包的 backlog、状态文件是项目工作约定，不是 Codex 内置调度器，也不会自动启动下一会话。AGENTS.md 的用途参考官方资料 [T05]。

多个实施会话只有在数据契约稳定、独立分支/工作树和文件所有权明确时才可并行。存储/同步/迁移必须经过集成审阅；最后用一个干净工作树完整验证所有构建变体。
