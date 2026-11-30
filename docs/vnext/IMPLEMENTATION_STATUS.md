# vNext 实施状态

本文件记录运行状态，需求与依赖见 BACKLOG.md。未列出的任务均为 planned；没有任何应用功能任务被本次规划交付标记完成。

## 协作初始化快照
规划日期：2026-12-01。
核验到的 main：`b866536b3d1fd324b81c2760d6a93d63ea600583`。
规划分支：`chat/vnext-collaboration-20261201`。
总控：#2。首轮：#3。
本次变更范围：新增规划、工作约定、派工和回报模板；无业务代码修改。
本轮未运行 App 构建、测试或真机检查；CI 的当前结论需查看对应提交，不能从此文件推断。

## 任务
| Task | State | Issue | Implementation PR/head | Evidence | Blockers / next action |
|---|---|---|---|---|---|
| FND-01 | ready | #3 | 未启动 / 无 | 尚无本轮基线报告 | 在 Codex 发起 Issue #3；规划未合并时按堆叠分支规则处理 |

ready 不等于已启动。FND-02…08 等其余任务仍 planned，依赖未验收。提交 PR 后由实施者更新 review，评审结论和合并 SHA 补齐后才可 done。

## 报告与发布状态
- 当前工具链/工作树/实跑基线：待 FND-01。
- Android 真机、旧用户签名升级、生产云配置：待最新证据，旧文档状态不能冒充本轮结论。
- 新花园、原生新账本、健康连接、AI、iOS/穿戴/硬件：本轮未实施；后续先复核当前源码再更新。
- 正式发布：未授权、未执行；各模块按独立门槛评估。

## 后续记录格式
每项状态更新包含 task、Issue、PR、reviewed/base/head/merge SHA、命令与 PASS/FAIL/NOT_RUN/BLOCKED_EXTERNAL、Axx、脱敏证据路径、阻塞、迁移/回退影响和下一步。新增提交不能沿用不匹配的评审证据。
