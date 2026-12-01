# 健康喝水 · 水滴生活｜vNext 产品与协作入口

规划日期：2026-12-01。目标仓库：`yjwwuwei/health-water-app`。
规划编写时的审阅基线为 `b866536b3d1fd324b81c2760d6a93d63ea600583`（2026-10-23 的预览版发布提交）。
“水滴生活”是本规划的体验代号，不要求更改现有项目名、应用包名或发布版本号。

## 产品一句话
让记录一杯水足够轻松，让提醒尊重生活，让坚持有温度；数据属于用户，核心功能永远不依赖账号、网络或 AI。

## 阅读顺序
1. `00_REPOSITORY_AUDIT.md`：真实现状、证据边界、不能破坏的基础。
2. `01_PRODUCT_SPEC.md`：完整功能版图、健康边界、优先级与成功指标。
3. `02_UX_SPEC.md`：页面结构、关键交互、视觉与状态规范。
4. `03_ARCHITECTURE.md`：保留与重构、原生持久化、迁移、同步、安全。
5. `04_DATA_CONTRACTS.md`：数据语义、幂等、时间与提醒契约。
6. `05_DELIVERY_PLAN.md`：阶段依赖、发布门槛、工作拆分。
7. `06_ACCEPTANCE.md`：关键场景验收矩阵。
8. [任务清单](BACKLOG.md)保留 64 项任务的初始规划，实施状态按任务读取 [backlog.json](backlog.json)。
9. 领取新任务或处理评审时，使用[启动指令](CODEX_START.md)。
10. 仓库持续约定见根 [AGENTS.md](../../AGENTS.md)，派工、评审和回报方式见 [GitHub 协作规则](GITHUB_WORKFLOW.md)。
11. `SOURCES.md`：仓库证据与官方资料。

## 当前交接

first-slice 的 12 项及 CORE-06、CORE-08、CORE-02 已开发合并。CORE-07 按 #14 提交 Chat 评审，其余 48 项为 `planned`。[CORE-07 验收](CORE07_VERIFICATION.md) · [实施状态](IMPLEMENTATION_STATUS.md) · [CORE-02 验收](CORE02_VERIFICATION.md) · [CORE-08 验收](CORE08_VERIFICATION.md) · [CORE-06 验收](CORE06_VERIFICATION.md) · [first-slice 合并记录](https://github.com/yjwwuwei/health-water-app/issues/3#issuecomment-7300224808) · [发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)

原始 `MASTER_PLAN.md`、代理建议稿和实施状态空白模板供追溯。`MANIFEST.sha256` 校验收到的规划原件。首次执行的环境与结果见[基线](BASELINE.md)，交付和失败证据见[首轮验收](FIRST_SLICE_VERIFICATION.md)与[R1/R2 调查](PR5_REVIEW.md)。

## 默认决定
Android 优先，Web 核心体验同等可用；保留 React、TypeScript、Vite、Capacitor；保持离线优先和免费可用的核心。高级功能按阶段接入，不为实现全部愿景而阻塞稳定版。凡涉及生产部署、付费资源、签名、数据销毁、公开用户数据的步骤，均有独立人工发布门槛。
