# Codex 启动指令

维护者交办具体 Issue 或 PR 后，按下面对应的指令开始。本仓库的 first-slice 已开发合并，CORE-06 已按 #8 开发合并，CORE-08 已按 #10 开发合并，CORE-02 已由 PR #13 开发合并，CORE-07 按 #14 回交评审。[实施状态](IMPLEMENTATION_STATUS.md) · [发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)

## 新派工

```text
在 yjwwuwei/health-water-app 处理维护者交办的 Issue <编号>，本轮范围为 <任务 ID 或文档范围>。
读取 Issue 最新正文和评论、适用的 AGENTS.md、根 README、package.json、docs/vnext/GITHUB_WORKFLOW.md 和 IMPLEMENTATION_STATUS.md。
按任务查阅相应规格、backlog.json 中的依赖和 06_ACCEPTANCE.md 中的验收场景。

先检查工作树、分支、远端和完整 HEAD，保护已有修改、附件和测试证据。
获取最新 origin/main，从该提交建立独立任务分支，PR 面向 main。
在派工范围内实施并验证。说明实际文件、命令、被测 SHA、结果、未运行项、迁移与回退影响。
更新实施状态，在 PR 中给出证据位置、剩余阻塞及待评审事项。
回交 PR 编号和完整 head SHA，等待 Chat 评审及下一次明确派工。
```

## 评审修正

```text
处理 PR <编号> 中针对完整 SHA <reviewed head> 的评审 <review ID>。
读取评审正文和行内意见，核对 PR 当前 head 及此后的差异。在该 PR 的任务分支追加范围内的修正，保留原提交和失败记录。
逐条回复意见，提供新完整 head、CI run/job、实测证据和仍开放的问题，交回同一个 PR 复评。
```

用[实施回报模板](templates/IMPLEMENTATION_PR.md)交付实际结果。新任务从最新 `main` 起步。旧 first-slice 分支供追溯已合并内容，规划 PR #4 的取舍由维护者单独决定。
