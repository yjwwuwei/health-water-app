# 健康喝水 · 水滴生活｜GitHub 协作入口

规划日期：2026-12-01。仓库：`yjwwuwei/health-water-app`。
审阅基线：`b866536b3d1fd324b81c2760d6a93d63ea600583`；执行时复核最新 HEAD。
“水滴生活”是体验代号，不授权改变生产包名、签名或现有许可证。

## 协作入口
- [总控 Issue #2](https://github.com/yjwwuwei/health-water-app/issues/2)：目标、阶段与持续交接。
- [首轮任务 Issue #3](https://github.com/yjwwuwei/health-water-app/issues/3)：只执行 FND-01 基线复核。
- 规划分支：`chat/vnext-collaboration-20261201`；先检查对应规划 PR 是否已合并，不能假定这些文件已在 main。
- [GITHUB_WORKFLOW.md](GITHUB_WORKFLOW.md)：Chat 派工与评审、Codex 实施与回报、维护者批准的闭环。
- [CODEX_START.md](CODEX_START.md)：本轮可直接交给 Codex 的启动指令。
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)：真实运行状态与证据入口。

## 规格阅读顺序
1. [00_REPOSITORY_AUDIT.md](00_REPOSITORY_AUDIT.md)：已知现状与证据边界。
2. [01_PRODUCT_SPEC.md](01_PRODUCT_SPEC.md)：完整功能与产品约束。
3. [02_UX_SPEC.md](02_UX_SPEC.md)：导航、关键旅程、视觉与无障碍。
4. [03_ARCHITECTURE.md](03_ARCHITECTURE.md)：职责拆分、原生账本、迁移、同步与安全。
5. [04_DATA_CONTRACTS.md](04_DATA_CONTRACTS.md)：实体、命令、日期、目标、备份契约。
6. [05_DELIVERY_PLAN.md](05_DELIVERY_PLAN.md)：M0–M7 依赖与发布门槛。
7. [BACKLOG.md](BACKLOG.md)：64 项任务，每项有依赖、范围、交付和验收引用。
8. [06_ACCEPTANCE.md](06_ACCEPTANCE.md)：A01–A64，共 64 个验收场景。
9. [SOURCES.md](SOURCES.md)：仓库证据与官方参考。
10. [PR 模板](templates/IMPLEMENTATION_PR.md)与[评审模板](templates/REVIEW.md)：回报所需内容。

这是之前离线规划包的 GitHub 执行版，保留产品/交互/架构/数据/任务/验收内容并补充实际协作规则。为避免重复来源，不再维护汇总 MASTER_PLAN.md 和重复的 backlog.json；需求以 BACKLOG.md 为准，运行状态以 IMPLEMENTATION_STATUS.md 为准。旧下载包是历史快照，不会自动随仓库更新。

## 产品一句话
让记录一杯水足够轻松，让提醒尊重生活，让坚持有温度；数据由用户掌控，核心不依赖账号、网络或 AI。

## 当前边界
这次规划交付只新增文档与代理工作约定，不修改业务源码、依赖、数据、生产配置或发布物。创建 Issue/PR 不代表已经启动 Codex，也不代表功能实现或测试通过。

首轮仅做 FND-01，先回交可复现基线；随后按评审派 FND-02/FND-03，完成 M0 后做新首页→常用杯→记录→撤销→历史→离线重开的闭环。不要同时重写 UI、原生存储、同步和 AI。

默认 Android 优先、Web 核心可用，保留现有栈，扩展模块独立开关。旧数据、游客使用、备份和迁移不能为新功能让路；生产部署、签名、付费和数据销毁需要独立批准。
