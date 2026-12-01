# 健康喝水 · 水滴生活｜vNext 产品与 Codex 实施包

规划日期：2026-12-01。目标仓库：`yjwwuwei/health-water-app`。
审阅基线：`b866536b3d1fd324b81c2760d6a93d63ea600583`（main，2026-10-23 的预览版发布提交）。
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
8. `BACKLOG.md` / `backlog.json`：64 项任务；全部是 planned，不代表已经实现。
9. `CODEX_START.md`：可直接交给 Codex 的执行指令。
10. `AGENTS.vnext.suggested.md`：建议合并进仓库代理说明，禁止盲目覆盖原有 AGENTS.md。
11. `SOURCES.md`：仓库证据与官方资料。

## 使用方式
将本目录保留为仓库内 `docs/vnext/`，不要整包覆盖项目根目录。把 `CODEX_START.md` 的“启动指令”交给已打开该仓库的 Codex。由 Codex 先检查最新 HEAD 和已有 AGENTS.md，再从 M0 开始。

本包的 Markdown/JSON 是规划交付，不是已执行的 Codex 会话，不会自动上传、派单、推送、发布或开启收费服务。本轮没有修改 GitHub 业务代码，没有创建 Issue/PR，没有执行 App 构建或真机测试。

## 默认决定
Android 优先，Web 核心体验同等可用；保留 React、TypeScript、Vite、Capacitor；保持离线优先和免费可用的核心。高级功能按阶段接入，不为实现全部愿景而阻塞稳定版。凡涉及生产部署、付费资源、签名、数据销毁、公开用户数据的步骤，均有独立人工发布门槛。
