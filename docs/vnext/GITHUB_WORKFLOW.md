# GitHub 协作与交接

Chat 在任务 Issue 中写明范围、依赖、验收场景和交付条件。维护者把本轮任务交给 Codex，并决定是否合并或另行发布。总控 Issue 保留跨任务进展。[总控 #2](https://github.com/yjwwuwei/health-water-app/issues/2) · [仓库约定](../../AGENTS.md)

## 从派工到合并

1. **领取。** 读 Issue 最新正文和评论，核对实施状态、分支和工作树。新任务从获取到的最新 `origin/main` 建独立分支，PR 面向 `main`。同名分支已有工作时先核对归属和提交。
2. **回交。** Codex 提交本轮实际变更，更新实施状态，在任务 PR 中写明 base、head、被测代码完整 SHA 和证据。PR 进入待评审，反馈每项未运行或受阻的检查。[实施 PR 回报模板](templates/IMPLEMENTATION_PR.md)
3. **评审与修正。** Chat 核对该 head 的 diff、CI 与验收证据，说明亲自执行和仅核阅的部分。需要修正时，Codex 在同一 PR 追加提交，逐条回复并给出新 head 和受影响检查。Chat 在新 head 上复评。[评审回报模板](templates/REVIEW.md)
4. **合并与交接。** Chat 的 `READY_FOR_MAINTAINER` 是合并建议，另记 GitHub 实际 review 类型。维护者确认后，执行合并的人再核对 head 和 checks，回读 `main` 上的 merge SHA，并单列合并后的 CI。发布门槛及后续派工分别跟踪。

## 状态和证据的归属

- 需求、依赖和 Axx 场景见[任务清单](BACKLOG.md)与[验收矩阵](06_ACCEPTANCE.md)。清单里的 `planned` 是初始规划。任务的机器可读实施状态见 [backlog.json](backlog.json)，评审结论、合并记录和发行阻断见[实施状态](IMPLEMENTATION_STATUS.md)。
- 后续任务领取后记为 `in_progress`，PR 回交时记为 `review`。验收条件满足且实际合并后记为 `done`，并附评审和合并 SHA。
- 每项检查注明命令、环境、构建变体、实际检出 SHA 与证据位置。完成后填 `PASS` 或 `FAIL`，未运行填 `NOT_RUN` 及原因，受外部条件阻断填 `BLOCKED_EXTERNAL` 及缺口。运行中的 CI 记录查询时间、run/job 和平台状态。
- 本机实测、PR CI、合并后 CI、评审者复核分别关联其来源 SHA。引用早期结果时说明覆盖范围。构建物注明文件名、来源 SHA、SHA-256，以及远端下载入口或“仅本机可取”。
- 问题修复后保留原始失败和复测结果。未解除的发行门槛链接到跟踪 Issue，待维护者依据对应验收决定。
