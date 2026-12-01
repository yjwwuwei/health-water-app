# FND-01 · 2026-12-01 本机复核

审阅提交 b866536b3d1fd324b81c2760d6a93d63ea600583 比起点 cc9153a13a7cdd67f1e4497eeb04de1a51b33d69 多一个发布合并提交。git diff 为空，两个 tree 均为 8a7a8895ac121d33aef1fcb6492b4f1ede1cbfef。原分支 codex/v3-rebuild 与其本地 upstream 齐平，本轮由此建立 codex/vnext-foundation。开始时无暂存或已跟踪的修改，两个未跟踪的附件（规划 ZIP、PNG）保留在原路径，未加入提交。检索仓库及其上级目录未发现适用的 AGENTS.md。归档中 15 个文件逐项通过 MANIFEST.sha256 核对，该清单对应**收到的规划原件**；实施中的 backlog.json 此后单独版本控制。

已读根 README、package.json、docs/V3_IMPLEMENTATION.md 与规划的启动、审计、架构、数据、交付、产品、UX、验收及依赖清单。源码复核发现 V3 已有日期索引、实体与 outbox 同事务、撤销、删除标记、导入预览和显式游客认领。现有 add 支持指定实体 ID 重试，但没有独立的命令回执或资料代际；首页三个固定容量没有持久杯型快照；原生通知只打开 App 或稍后提醒。以这些已有路径为增量起点。

## 复现环境与结果

Windows x64，Node 24.15.0，npm 11.12.1，JDK 21.0.12.1，Android SDK 36，Playwright 1.64.1 Chromium。使用本机便携 JDK/SDK；Web 与 APK 编译以 demo-health-water 配置隔离本机 .env。样本均来自专用测试库。原始输出在本地 artifacts/vnext/baseline/。

| 命令 | 结果 |
| --- | --- |
| npm ci --no-audit --no-fund | PASS，按 lockfile 安装 1003 个包；有工具链弃用提示 |
| npm run assets:pose | PASS，3 个模型文件通过锁定哈希校验，WASM 已复制 |
| npm run check | PASS，TypeScript、ESLint、6 文件 / 23 测试 |
| npm run build && npm run verify:release | PASS，首屏 JS gzip 78245 字节；模型及 Firebase 懒加载块有体积提示 |
| npx playwright install chromium && npm run test:e2e | PASS，生产构建 8/8，含离线重载、两代 SW 和实际姿势推理 |
| npm run test:rules | PASS，demo-health-water 本地 Firestore 模拟器 6/6 |
| npm run build:cloud | PASS，云预览 Web 编译，本轮没有连接生产验证 |
| npm audit --omit=dev --audit-level=high | PASS，本次生产依赖审计返回 0 |
| npm run build:apk | PASS，独立 .dev / 300，基线 APK SHA-256 6b8fec3036d3d2f624446cce3bb24383b913548a775e3bf87342407238232f4c |

A63、A64 的开发环境证据止于实际执行层级；真实旧用户覆盖升级、厂商真机、生产云配置及签名为 BLOCKED_EXTERNAL。基线工作仅增加规划与证据文件，无数据迁移。分支可直接切回。

云开发 APK 构建 npm run build:apk:cloud 通过（.dev / 310）。Android 首次指定 --offline 运行 instrumentation 因本机缺 AndroidX 测试 AAR 失败。使用相同锁定依赖、允许下载后，ANDROID_SERIAL=emulator-5582 的 node scripts/android-build.mjs :app:testDebugUnitTest --rerun :app:connectedDebugAndroidTest 通过。新生成的 XML 分别为原生单元 3/3、Android 16/API 36 instrumentation 3/3，0 失败、0 跳过。设备为临时只读 AVD。node scripts/vnext-baseline.mjs 可重新打印 HEAD、分支、tree 对比和工作树路径。
