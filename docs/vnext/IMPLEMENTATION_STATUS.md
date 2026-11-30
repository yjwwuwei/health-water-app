# vNext 实施状态

2026-12-01，从 cc9153a 开始。本地开发提交按任务 ID 可用 git log --oneline 查找，实际文件可用 git show --stat 查看。规划原件及基线差异见 [本轮基线](BASELINE.md)。以下均为本轮执行记录。未列出的 backlog 任务沿用各自状态。

## FND-01 · 基线复核

A63、A64。实际文件为 docs/vnext/ 下的规划原件、BASELINE.md、IMPLEMENTATION_STATUS.md 和 backlog.json。运行命令、结果与设备边界逐项见 BASELINE.md。根 README 和原有两份附件保持原状。此项只有开发基线文档，切回原分支即可。后继 FND-02、FND-03。

## FND-02 · 架构和发布身份

A60、A63。实际文件为 docs/adr/0001-vnext-local.md、scripts/verify-dev-identity.mjs。node scripts/verify-dev-identity.mjs android/app/build/outputs/apk/debug/output-metadata.json 通过；apksigner 与文件 SHA-256 实测见 ADR。真机旧签名覆盖升级 BLOCKED_EXTERNAL。本项未更改包名、origin 或存储，回退只移除开发检查。

## FND-03 · 逻辑契约与兼容读取

A05、A07、A12、A16。src/core/drink-contract.ts 定义命令、杯型、逐笔快照、目标和单资料 v4 备份验证；contracts/v3-history.json 为共享合成夹具，tests/unit/drink-contract.test.ts 检查非法输入、旧 UTC 汇总、删除和未知饮品。npm run check 通过，7 文件 / 26 项。只读映射保留旧 ID 和目标生效日，无写库升级。原生执行同一契约留待 NAT 阶段。
