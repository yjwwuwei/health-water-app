# C07-R1 · 备份饮品详情与日统计

CORE-07 保持 `review`。本轮在 `codex/core-07-goals` 上复现并修复了仅改变饮品详情时历史达标天数失准的问题。原评审代码为 `626f5c35e6e96392c9ffe2a755f79831b0e215a6`，修复与回归代码为 `74105c1899198dca60f313007c9b58f00437acb0`。本报告之后的交接 HEAD、实际 CI 检出、run、job 和产物入口由同一 PR 记录。[Chat 评审](https://github.com/yjwwuwei/health-water-app/pull/15#pullrequestreview-6133014073) · [C07-R1 行内记录](https://github.com/yjwwuwei/health-water-app/pull/15#discussion_r4755450997) · [PR 检查](https://github.com/yjwwuwei/health-water-app/pull/15/checks) · [首轮验收](CORE07_VERIFICATION.md)

## 复现与复测

先在评审代码上仅加入回归用例，再用相同用例复测修复。单元层经过真实 `Repository`、导入预览、事务及恢复点，IndexedDB 驱动为 fake-indexeddb。页面层运行 vNext 生产构建、Chromium 156.0.8078.4 和浏览器 IndexedDB。所有记录均为合成数据，白水目标固定为 200 mL。[六个 Repository 场景](../../tests/unit/goal-plans.test.ts) · [生产页面用例](../../tests/vnext/goals.spec.ts)

| 场景 | 评审代码实测 | 修复代码实测 |
| --- | --- | --- |
| 250 mL 手记白水，仅将备份详情改为茶，按 `replace` 导入 | `evaluateDay()` 计入 0 mL，`days()[0].evaluation` 仍计入 250 mL 并显示达标 | 两入口均计入 0 mL，总量 250 mL。重开数据库、重放同一导入命令后结果一致 |
| 既有 250 mL 未分类记录，按 `keep` 补上白水详情 | 实时计入 250 mL，缓存仍计入 0 mL、未知 250 mL | 两入口均计入 250 mL、未知 0 mL。定向撤回后详情移除，均计入 0 mL、未知 250 mL，统计覆盖恢复为不完整。重复撤回及重开一致 |
| 上述白水替换成茶后，另记 10 mL 茶，再定向撤回替换 | 总量 260 mL，实时白水 250 mL、缓存白水 0 mL | 两入口总量 260 mL、白水 250 mL，后来那笔 10 mL 茶仍有效。计划修订、业务实体版本和 outbox 在详情写入前后逐项比较相同 |
| 两天各有一笔，分别在导入、撤回时让第二个日期的统计写入抛出配额异常 | 两次操作都返回成功，第二日投影故障点从未触发 | 两次均报错。关闭数据库再打开，六个对象仓库与操作前快照完全一致。原预览可重试，第二次重放后整库相同 |
| 打开已有失准缓存的旧库 | 旧格式缓存返回 250 mL 白水，实际为茶 | 同一旧格式夹具重开后按当前详情得出 0 mL 白水，原事实与同步队列一致 |

生产页面先通过备份中心实际下载 v5 文件，仅改动手记饮品详情并重新计算 SHA-256，再通过文件选择器导入。评审代码的首页和历史单日均显示计入 0 mL，月历仍显示达标 1 天。修复后重新加载，三处一致。新增 10 mL 茶、从恢复点撤回并重新加载后，两笔记录在历史页可见，总量 260 mL、计入 250 mL、达标 1 天。[旧版失败截图](evidence/core07-r1/reviewed-history.png) · [修复后导入](evidence/core07-r1/import-history.png) · [修复后撤回](evidence/core07-r1/restored-history.png)

## 写入、旧数据与回退

`commitBackup` 和 `restoreImport` 共用的 `writeFact` 对比前后饮品分类。新增详情、变更分类或移除详情都会将记录日期加入本次事务的日期集合。实体跨日仍收集原日与新日。所有事实写完后，每个受影响日期重建一次，再写成功回执或恢复点的已撤回标记。第二日重建出错时，第一日结果、详情、快照及回执随事务回滚。仅改快照标签和仅补回执均不改变分类。[备份与撤回](../../src/data/backup-transactions.ts) · [日统计事务](../../src/data/repository.ts)

`amountsVersion` 仅标记派生日统计缓存。旧缓存缺少标记时，查询按该日实际记录和详情计算，下一次正常重建该日时持久化新缓存。升级无需批量改库。尚未重建的旧日期会有逐日读取明细的开销。数据库和外部备份继续使用原有格式，业务版本、计划审计及同步协议保持原义。回退到评审代码可以读写原账本，但旧逻辑再次处理纯详情导入或撤回时，月历可能重新失准。

## 可重复的检查

| 本机命令 | 结果 |
| --- | --- |
| `npx vitest run tests/unit/goal-plans.test.ts -t C07-R1 --reporter=verbose` | 评审代码 6/6 失败，修复 6/6 通过。按名称筛选的其余 15 项在下项和全量检查中执行 |
| `npx vitest run tests/unit/goal-plans.test.ts tests/unit/backup.test.ts --reporter=verbose` | 修复代码 40/40 通过，包括已编辑、删除、杯型、详情、回执和恢复关联冲突时的原整批拒绝测试 |
| `npm run check` | 类型、ESLint、19 个单元测试文件通过，130/130 |
| `npm run build:vnext`、`npm run test:e2e:vnext -- goals.spec.ts -g C07-R1` | 评审代码 1/1 失败，月历实得 1 天、期望 0 天。修复代码 1/1 通过 |
| `npm run build:vnext`、`npm run verify:release`、`npm run test:e2e:vnext` | 修复代码 vNext 全部 26/26 通过。包括离线冷启动、10 万笔历史、分页竞争、引导和备份文件往返 |
| `npm run build`、`npm run verify:release`、`npm run test:e2e` | 修复代码 v3 全部 8/8 通过。两套完整生产浏览器结果均零跳过、零 flaky |

原始本机日志和 trace 仅在本机 `artifacts/core07-r1/red-626f5c3/`、`artifacts/core07-r1/green/`、`artifacts/core07-r1/74105c1/`。远端浏览器和 Android 流程沿用仓库 CI。新增详情替换与定向撤回的页面实测使用 Chromium。本机未另跑 OEM 真机或该场景的 Android 专项。签名升级、物理断电及真实 LevelDB 损坏和丢记录继续由发行阻断跟踪。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
