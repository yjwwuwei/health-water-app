# Codex 启动指令｜GitHub 协作版

无需手动导入聊天附件。规划在 `chat/vnext-collaboration-20261201`，合并后位于 main。先核验规划 PR 实际状态，再按下列分支规则实施。

## 首轮：FND-01 / Issue #3
```text
在 yjwwuwei/health-water-app 中执行 Issue #3（FND-01），总控为 #2。

先核验规划分支 chat/vnext-collaboration-20261201 对应的 PR 是否已合并：
已合并则从最新 main 新建 codex/fnd-01-baseline；未合并则从规划分支新建独立实现分支，并把实现 PR 的 base 指向规划分支。检查已有同名分支和工作树，保护已有工作，不强推、不自行合并。

读取适用 AGENTS.md、README、package.json、docs/V3_IMPLEMENTATION.md，以及 docs/vnext/README.md、GITHUB_WORKFLOW.md、IMPLEMENTATION_STATUS.md、BACKLOG.md 中 FND-01 和相关验收矩阵。审阅基线 b866536b3d1fd324b81c2760d6a93d63ea600583 仅用于对照，不得回退较新的源码。

本轮只做 FND-01：核验 HEAD、环境、已有实现和现有检查。实际运行可用的依赖安装、模型校验、typecheck/lint/unit、生产构建/E2E、隔离 Rules、云预览及 Android 检查；无法运行就记录真实尝试、原因和 NOT_RUN/BLOCKED_EXTERNAL。历史文档 PASS 不能代替本轮证据。

不重构业务，不做新 UI/Room/花园/AI，不删测试或改断言刷绿，不升级依赖掩盖基线问题。规则测试只能连接独立 demo/emulator；不操作生产、付费、签名私钥或真实用户数据，不泄露环境变量值。

提交 docs/vnext/reports/FND-01_BASELINE.md 和机器可读证据 JSON，包含被测 SHA、环境、命令、真实结果、源码/历史文档/本轮实测的区别、缺口、未运行项和后续建议。更新 IMPLEMENTATION_STATUS.md 到 review，按 templates/IMPLEMENTATION_PR.md 提交关联 #3 的 PR。

基线有失败也应如实交付报告；不能把环境阻塞伪装成功，也不要因此放弃可核验部分。完成后回报 PR 编号与 head SHA，等待 Chat 评审，不自行合并，不自动开始下一任务。现在从 Issue #3 的步骤执行。
```

## 后续任务
```text
继续 yjwwuwei/health-water-app 的 Issue <ISSUE_NUMBER>，只处理其中的 <TASK_ID> 范围。
先读取最新规格、状态、依赖验收、PR 评论及当前工作树；遵守 AGENTS.md 和 GITHUB_WORKFLOW.md。
实现并运行受影响检查，补充脱敏证据，将状态更新为 review，提交独立 PR；报告真实结果、阻塞和迁移/回退，不自行扩展或合并。
```

## 修复评审
```text
处理 PR <PR_NUMBER> 上 Chat 针对 <REVIEWED_HEAD_SHA> 的评审。
先比较当前 HEAD 与评审 HEAD，逐项核实问题；在同一任务分支修复或给出证据说明，补回归测试，回复评审并更新实际 head SHA。不要把无关新功能混入修复，不自动合并。
```

AGENTS.md 是持续仓库说明；其他文档及 Issue/PR 是项目约定，不会自动发起 Codex 会话或后台运行。任何任务报告都必须区分已做、未做和待外部条件。
