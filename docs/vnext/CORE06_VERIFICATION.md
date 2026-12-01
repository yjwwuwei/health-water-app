# CORE-06 历史与日期纠错验收

开发状态为 `review`，等待 Chat 评审。基线为 `main@d6f841cf535968c3ff4daf0b540fd7e6dc12f93c`，下列本机验收的实现与测试提交为 `63b01264afa1ea5735b42113826e72e26790b1ae`。PR 正文列出含本报告的完整 HEAD 和该 HEAD 的 CI。所有数据来自专用游客资料和合成夹具。[派工 #8](https://github.com/yjwwuwei/health-water-app/issues/8) · [Draft PR #9](https://github.com/yjwwuwei/health-water-app/pull/9) · [机器可读证据](evidence/core06.json)

## 实现与逐项验收

| 子场景 | 验收观察 | 证据 |
| --- | --- | --- |
| C06-01 · A12、A16 | 日/月范围按资料和日期索引读取，每页扫描最多 200 行，同日按主键续页。文字、饮品和来源组合筛选。加载完一页后，输入、组合及重置期间 IndexedDB 事务数为 0。筛得 1 笔 250 mL 时，当天合计仍为 350 mL。覆盖空日、无匹配、读取错误及重试。 | [查询入口](../../src/features/history/HistorySearch.tsx) · [生产浏览器断言](../../tests/vnext/core06-history.spec.ts) · [筛选实拍](evidence/core06-matches.png) |
| C06-02 · A09、A15 | 闰日到次月、年末到次年及自然日平移。预览前后六个存储区内容相同。确认后同 ID 两日汇总一增一减，撤销产生新版本。已知目标按日期取策略，未知目标在预览中明示。补记入口仍可保存。 | [时间与事务测试](../../tests/unit/history-corrections.test.ts) · [双日影响截图](evidence/core06-cross-day.png) |
| C06-03 · A10、A11 | 纽约缺失时刻拒绝，重叠时刻需选偏移。固定夹具覆盖春季 23 小时自然日、加德满都 +05:45 及秒/毫秒保留。Web 从 UTC 离线切换至 Asia/Kathmandu 重开，历史归属稳定。 | [时间逻辑](../../src/core/history.ts) · [DST 浏览器实测](../../tests/vnext/core06-concurrency.spec.ts) |
| C06-04 · A05、A37、A41 | 两个浏览器窗口争改同 ID，第二个窗口保存的 219 mL 留存，旧预览被拒。两仓储连接还覆盖删除、绑定代次变化、预览后另笔记录改变受影响日合计。 | [双窗口用例](../../tests/vnext/core06-concurrency.spec.ts) · [并发及版本断言](../../tests/unit/history-corrections.test.ts) |
| C06-05 · A02、A08 | 选择上限 100 笔，101 笔拒绝。范围或筛选变化清空选择。逐笔与逐日预览，遇非法记录整批停止。同一操作 ID 两连接重试只平移一次，更换载荷被拒。 | [纠错界面](../../src/features/history/HistoryChanges.tsx) · [操作与快照](../../src/data/history-corrections.ts) |
| C06-06 · A04、A05、A08 | 快照、第二笔实体、最后回执的同步故障及第二笔异步 IndexedDB ConstraintError，均比较六库完整内容验证回滚。空间不足时保留草稿，同 ID 可重试。重开按快照恢复一次。后续编辑、删除、详情或来源改变，整批旧恢复被拒绝。 | [仓储事务入口](../../src/data/repository.ts) · [故障注入](../../tests/unit/history-corrections.test.ts) · [恢复预览](evidence/core06-restore.png) |
| C06-07 · A06、A12、A16 | 旧 UTC 汇总按原粒度显示，无逐笔时刻和勾选。来源/饮品缺失显示未知。归档或改名后，搜索仍命中原杯快照。墓碑保持删除。 | [列表](../../src/features/history/RecordList.tsx) · [旧数据与索引夹具](../../tests/unit/history-corrections.test.ts) |
| C06-08 · A01、A09、A62 | 生产 PWA 和 Android 共用 UI 场景，逐次核对记录 ID、毫升、日期与版本。记录／跨日／撤销／批移／断网冷开／快照恢复的版本依次为 1、2、3、4、4、5。原有独立连点两笔、撤销其中一笔、断网重启仍单独执行。 | [设备共用场景](../../scripts/core06-device-journey.ts) · [原 Web 回归](../../tests/vnext/journey.spec.ts) · [Android 入口](../../scripts/smoke-android.mjs) |
| C06-09 · A59、A61 | 360 px、200% 字体下，键盘勾选、Enter 预览、焦点转入逐笔变化、Esc 返回触发按钮。核验页面和对话框无横向溢出。下表给出合成样本实测。TalkBack 人工听读为 NOT_RUN。 | [小屏实拍](evidence/core06-200pct.png) · [参考负载用例](../../tests/vnext/core06-performance.spec.ts) |

## 本机命令与结果

Windows x64，Node 24.15.0，Chromium 156.0.8078.4，JDK 21。生产 Web 使用本地 Vite preview，Rules 仅连接 `demo-health-water` Firestore 模拟器。Playwright 使用独立输出目录，原有附件和失败证据继续保留。

| 实际检查 | 结果 |
| --- | --- |
| `npm run check` | PASS。TypeScript、ESLint、14 个测试文件共 56 个测试，其中历史仓储专项 13 个。 |
| `npm run test:rules` | PASS，6/6。 |
| `npm run build`、`npm run verify:release`、`npm run test:e2e` | PASS，v3 生产浏览器 8/8，首屏 JS gzip 91,537 B。 |
| `npm run build:vnext`、`npm run verify:release`、`npm run test:e2e:vnext` | PASS，vNext 生产浏览器 13/13，首屏 JS gzip 93,653 B。两套均无跳过、意外失败或 flaky。 |
| `node scripts/scan-secrets.mjs` | 用仓库扫描器检查待提交内容。公开截图仅含合成游客数据。 |

### 参考设备读写耗时

表中为本机生产 Chromium 的 p95，单位 ms。每组数据跨 1,000 个日期。启动、月首屏和从历史返回首页且记杯成功各测 5 次，筛选至可见结果测 10 次。查询起于点击当前月，首屏含最多 200 行。完整遍历 7 月核对笔数与小计。测量包含交互及渲染。少量样本的 p95 接近该组最大值。存储用量取浏览器估算值，JS 堆为测量结束时的读数。原始样本在证据 JSON。

| 合成笔数 | 7 月完整笔数 / mL | 启动 | 月首屏 | 筛选 | 切回并记杯 | 存储 / JS 堆（字节） |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 310 / 3,100 | 69 | 76 | 43 | 138 | 7,807,282 / 18,200,000 |
| 100,000 | 3,100 / 31,000 | 74 | 127 | 88 | 140 | 70,168,882 / 12,700,000 |

## 冻结实现的 GitHub CI

PR run `46582718439` 完成，10/10 job 成功。Android 实际检出 `63b01264afa1ea5735b42113826e72e26790b1ae`。Web 与八个构建变体使用 GitHub 合成的测试合并提交 `c78107f7fd133742c9d8ef23718910954aa99c5b`，与实现提交的 Git tree 同为 `906ee8908cb49a03147dc366498573e8100e602d`。基线 main 的旧检查单独归档。[本轮 run](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439) · [Web 与 Rules](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439/job/142421001689) · [生产浏览器报告及截图](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439/artifacts/15456360106)

- 通过构建与 smoke 的八个变体为 `web`、`cloud`、`native`、`native-cloud`、`vnext`、`native-vnext`、`legacy-import`、`native-legacy-import`。各 job、smoke 日志和 artifact ID 可在索引逐项定位。[CI 索引](evidence/core06.json)
- Android 16 / API 36 可写 Google APIs x86_64 模拟器，WebView 133.0.6943.137。JUnit 单元 3/3、设备 instrumentation 3/3，失败、错误和跳过均为 0。开发签名包原位升级后逐项比对实体、outbox 和备份。飞行模式下分别验证原闭环和新纠错闭环的进程重启，新闭环重开后读回原 ID、100 mL、纠错后的日期及记录版本 4，恢复后同 ID 的记录版本为 5。设备截图中目标已知日由 600 降为 500 mL，未知目标日由 0 增至 100 mL。[Android job](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439/job/142421001407) · [JUnit、启动阶段、原始 smoke JSON 与截图](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439/artifacts/15456001806) · [设备跨日预览](evidence/core06-android-cross-day.png)
- 同一次 runner 构建 `v3-dev.apk` 和 `app-debug.apk`，来源均为上面的 Android 检出。v3 SHA-256 为 `be7247eed4d049d4e766169c1bf3781a02a6737871ec7ec7a634d9517b5452ad`，仅在 runner 用于升级，证据包保留清单。vNext 开发 APK SHA-256 为 `0ddb389fcb142f155ef96114a56d6285b4e4e849fe3ded28e354ca596d887960`，已独立下载 APK 字节并核对。该 run 的调试签名指纹在清单中，开发包不具备正式签名升级验收资格。[开发 APK](https://github.com/yjwwuwei/health-water-app/actions/runs/46582718439/artifacts/15455269951)

### 开发中保留的失败

首次 lint 报 JSX 含全角空格及 effect 清理警告。替换空格并固定清理所用请求序号后通过。首次仓储专项 7/10 通过，三个故障后重试用例均在恢复时误报“当前内容与纠错后的版本不一致”。原因是相同事实以不同对象字段顺序构造，序列化字符串不同。改为按版本、源及事实字段比较，保留原故障与断言。最后增加查询事务计数时 TypeScript 拒绝测试对 Window 的直接强制转换，补充测试专用类型后通过。[失败与复测索引](evidence/core06.json)

## 兼容、回退与发行限制

沿用数据库 `health-water-v3` v1 和已有索引。历史扩展限 vNext 本地游客。每次批移在同一严格读写事务内保存已选记录、原详情与恢复关联，更新实体、偏移、日期汇总和回执。合成游客不生成云 outbox。旧 UTC 汇总、云 schema、包身份及签名配置沿用基线。

`backups/history-shift:…` 保存纠错原值，`meta/history-summary:…` 和 `meta/history-command:…` 保存快照目录及幂等回执。快照和账本共用本机 IndexedDB。设备或数据库损坏时须使用另存的有效备份。v4 导出包含当前事实、详情与恢复关联，纠错操作日志及其逐批恢复入口只在原库内保留。

需要撤回某批纠错时，在本版本中先预览并确认恢复。遇后续写入冲突需核对当前事实。回退应用可重新构建基线开发版并保留原数据库，旧版继续读取修改后的事实并忽略新增键。覆盖安装受签名和版本码约束。回退代码不会自动撤回用户已提交的纠错，清库或卸载会丢失本机账本和快照。

正式签名覆盖升级与厂商真机持久性为 BLOCKED_EXTERNAL，人工 TalkBack 为 NOT_RUN。历史 LevelDB 损坏、整机异常断电及其恢复仍在发行阻断范围。本轮针对正常可写环境的进程重启。生产云和付费服务未执行。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6) · [保留的原始失败与对照](PR5_REVIEW.md)
