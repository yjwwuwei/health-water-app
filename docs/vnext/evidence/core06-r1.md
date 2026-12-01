# C06-R1 历史分页竞态复验

评审基线为 `56118e259e37d214f3d977ae68773fbb13ab90ee`。本机修复与回归测试使用 `5ac79711ec3ac913a0cd3c5af51d2b7f3a7a018a`。CORE-06 保持 `review`。含本补证的 PR HEAD 和该提交的 CI 结果见原行内线程。[Chat 评审](https://github.com/yjwwuwei/health-water-app/pull/9#pullrequestreview-6125891439) · [C06-R1](https://github.com/yjwwuwei/health-water-app/pull/9#discussion_r4749900394)

## 复现与修复

在评审基线的运行时代码上加载新增测试。第一轮 6 个组件用例中 2 个失败，生产 Chromium 双窗口用例也失败。均使用合成游客数据。

| 操作 | 旧代码实测 | 修复后实测 |
| --- | --- | --- |
| 首屏已加载 200 笔，第二个窗口从首屏删除 1 笔，刷新挂起时点击旧续页按钮 | 真实账本剩 399 笔。组件和浏览器均显示完整 400 笔 / 400 mL | 刷新首屏 199 笔 / 199 mL，标为部分范围。按新游标续页后完整 399 笔 / 399 mL |
| 600 笔中已加载前两页，第一页同一 ID 从 1 mL 改为 7 mL，再交错刷新与点击 | 完整 600 笔 / 600 mL | 完整 600 笔 / 606 mL，首行读到更新后的记录 |

刷新同步使旧游标失效，等第一页与快照都到齐才开放新游标。每次续页先核对所显示页面的代际及游标，并立即占用游标。返回时按代际核验，追加到发起请求时的那一页。资料或日期范围改变时，组件卸载会使旧请求失效。改动位于查询组件，索引和每页 200 条的扫描上限沿用原实现。[运行时代码](../../../src/features/history/HistorySearch.tsx)

## 本机验证

环境为 Windows x64、Node 24.15.0 和 Playwright 1.64.1 的生产 Chromium。结果目录位于工作区 `artifacts/core06-r1/`，仅本机可取。旧基线的输出保留在 `red-unit.log`、`red-browser.log` 与 `red-browser/`。

| 命令 | 结果 |
| --- | --- |
| `npx --no-install vitest run tests/unit/history-query-race.test.tsx --reporter=verbose` | PASS 8/8。真实组件挂起 RepositoryPort 的 Promise，覆盖刷新中点击、先发续页的两种返回顺序、同游标连点、过期刷新报错、日期或资料切换与勾选清空。[组件测试](../../../tests/unit/history-query-race.test.tsx) |
| `npm run check` | PASS。类型、lint、15 个测试文件共 64/64 通过。 |
| `npm run build:vnext`、`npm run verify:release` | PASS。 |
| `npm run test:e2e:vnext -- history-pagination-race --repeat-each=3` | PASS 3/3。两个真实页面共用 IndexedDB，写者经界面删除，读者在真实索引返回前尝试旧游标。结果逐笔核对 399 个唯一合成分钟标记，12:01 至 18:39 顺序一致。[浏览器测试](../../../tests/vnext/history-pagination-race.spec.ts) |
| `npm run test:e2e:vnext` | PASS 14/14，包含原离线闭环。两次 Playwright 命令均另指定独立的 `--output` 和 `--reporter=list,json`。CI 的生产浏览器产物中有实测读数 `c06-r1-query.json`。 |

初写浏览器探针时，类型检查指出定位器也可能返回 SVGElement。测试在触发点击前校验实际 HTMLButtonElement，随后类型检查通过。本轮本机聚焦查询组件和生产 Web，v3、Rules、八变体及 Android 由 PR CI 运行。回退本次组件修改会恢复旧的分页行为，无数据迁移。厂商真机、正式签名、损坏恢复与人工 TalkBack 延续原验收状态。[原验收报告](../CORE06_VERIFICATION.md) · [发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
