# SEC-DEV-01 开发工具链安全核验

**处置结论为 review，发行安全门槛仍受阻。** 两个已识别的 `cross-spawn` 副本均已修复。生产审计为 0。开发工具仍含 `tar` 7.x 的解包风险和 Playwright 内嵌 `ws` 的高危风险，缓解与复查条件见下表，等候 Chat 与维护者裁决。[派工与验收](https://github.com/yjwwuwei/health-water-app/issues/18#issuecomment-7337235028) · [Draft PR、最终完整 HEAD 及同提交 CI/产物](https://github.com/yjwwuwei/health-water-app/pull/19)

## 基线与审计

分支 `codex/sec-dev-01` 来自 `origin/main@81b7b999c92406e23f43e6c70d12e5710271cf93`。PR #17 的 Chat 复评和真实合并已记入实施状态，REM-01～03 均为 done。合并后的 main CI 46825851393 为 **9/10**，Android 在 `core07-native-cancel-and-files` 等待“确认导入备份”时超时。该失败保留在原 run。[状态](IMPLEMENTATION_STATUS.md) · [历史 main Android](https://github.com/yjwwuwei/health-water-app/actions/runs/46825851393/job/143270600680)

2026-12-02 UTC，Codex Cloud Linux、Node 24.22.3、npm 11.19.1，使用官方 npm registry 和各提交的锁文件执行 `npm ci`。原始 JSON、UTC 时间、退出码和 SHA-256 均已归档。修复后审计取自含最终锁的 `771c8abd85c15e0106beb22c168c839d6c2aee31`，后续预览退出修正只影响测试配置。

| 实测命令 | main 基线 | 修复后 |
| --- | --- | --- |
| `npm audit --omit=dev --json` | 0 项，退出 0，[原始 JSON](evidence/sec-dev-01/before-production.json) | 0 项，退出 0，[原始 JSON](evidence/sec-dev-01/after-production.json) |
| `npm audit --json` | 31 个包条目，26 moderate、4 high、1 critical，退出 1，[原始 JSON](evidence/sec-dev-01/before-full.json) | 25 个包条目，24 moderate、1 high、0 critical，退出 1，[原始 JSON](evidence/sec-dev-01/after-full.json) |
| `npm audit --omit=dev --audit-level=high` | 生产范围零告警 | 生产范围零告警，退出 0 |
| 去除父依赖传播后的 GHSA | 11 个带直接公告的包，35 个 GHSA | 5 个带直接公告的包，23 个 GHSA，另有 20 个只反映传播的条目 |

逐条核验可从 `advisories[].ghsa` 查 CVE、npm 与全局评级、触发条件、修复分支、受影响的安装路径，再按路径查 `installations` 中的直接父项、声明范围、版本及顶层工具链。12 个 GHSA 已从 npm 安装树消除。预编译工具包另行核实了发行 tarball、内嵌代码和模块版本。所有 39 个新增或变更的包归档均从官方 registry 下载，独立 SHA-512 与发布元数据和 lock 的 SRI 一致，涵盖可选平台绑定。[逐公告与完整性清单](evidence/sec-dev-01/assessment.json) · [内嵌副本及候选版本](evidence/sec-dev-01/bundled-tools.json)

## Windows 子进程与输入边界

| 实际路径 | 之前 | 本轮修复与验证 |
| --- | --- | --- |
| `node_modules/cross-spawn` | 7.0.6，六个直接父包共享一个落盘副本 | 7.1.2。Ionic 子进程工具、MCP SDK、cross-env、ESLint、firebase-tools、foreground-child 的原范围均接受它。仓库 Gradle 入口现直接声明并使用这个开发依赖。[两次 npm explain / ls 原始输出](evidence/sec-dev-01/cross-spawn-paths.txt) |
| `@playwright/test → playwright → playwright-core/lib/utilsBundle.js → StdioClientTransport` | Playwright 1.64.1 内嵌可执行的 7.0.6 | 1.65.0 和 1.65.1 仍内嵌 7.0.6；1.65.2 改为 7.1.0。只更新整组精确匹配的三个父包，Playwright 锁定 Chromium 159.0.8154.6。专项测试直接调用发行包导出的 stdio transport。[发行包比较](evidence/sec-dev-01/bundled-tools.json) |
| `npm run build:apk* → scripts/android-build.mjs → gradlew.bat / gradlew` | Windows 用 `shell: true` 拼接调用，构建参数或目录名可来自调用者 | 固定包装器绝对路径，参数数组交给 7.1.2。7.1.2 也修复按 PATH 找到的批处理定位自身目录的问题。默认 Gradle 任务和非零退出码都受测试覆盖。[入口](../../scripts/android-build.mjs) · [上游变更](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.2) |

GHSA-ghv9-86vm-4v8m / CVE-2026-137199 的已知条件是 Windows 批处理接受不可信参数。维护者标 High，GitHub 全局库及 npm 标 Critical。官方修复为 6.0.7、7.1.0；本次项目安装没有 6.x 或更早的副本。Linux 使用 POSIX 参数传递。构建任务只应使用受审仓库、已知包装器和受控路径，项目文件名、命令行参数及外部 MCP 启动器仍是信任边界。[维护者公告](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m) · [全局公告](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

`node --test scripts/test-tool-argv.mjs` 使用专用临时目录和合成数据，调用安装包、实际 Capacitor/Ionic、Playwright 内嵌 transport 及仓库 Gradle 入口。它比较子进程收到的空格、引号、Unicode、百分号和感叹号环境变量样式文本，检查默认任务和退出码 23。Windows 对 CR、LF、CRLF 的拒绝还需满足“子进程接收记录零新增”；Linux 检查换行按原值传递。独立 Windows job 使用只读权限，并关闭 checkout 凭证持久化。原 Ubuntu 兼容测试与十个原 job 均保留。[合成验证](../../scripts/test-tool-argv.mjs) · [CI](../../.github/workflows/ci.yml)

## 其他依赖与发行前处置

| 范围与触发输入 | 已完成 | 尚需处置、责任与复查条件 |
| --- | --- | --- |
| Express、Firebase/MCP 的压缩 HTTP 请求体；Zod 对外部集合的校验 | 两份 body-parser 分别 1.20.8 → 1.20.9、2.3.0 → 2.4.0；npm Zod 4.4.3 → 4.6.7，Playwright 内嵌亦为 4.6.7。通过 Express 4/5 回环普通 JSON 及实际 MCP schema 验证。 | 两项 high 在检查到的这些副本已修复。保持不可从外网访问的 demo 环境；新增远端 HTTP 接口需重新审查输入大小与来源。 |
| `ws` GHSA-37g9-w4hg-h9qr / CVE-2026-140009，能连接开发端点的同伴影响自动 pong 队列 | npm 8.22.0 → 8.23.1，Firebase 父路径回环收发通过。Vite HMR 和 Vitest API 都内嵌旧代码；各自第一个带修复的稳定版为 8.4.0 和 5.1.2，内嵌 ws 8.23.0。锁的配套变更来自 Rolldown 平台绑定、PostCSS 及 Vitest 的同版本包。[对应发行包](evidence/sec-dev-01/bundled-tools.json) | **High，待处置。** Playwright 1.65.2 的 client/server 仍内嵌 8.21.0。仅使用受控本地浏览器、ADB 和回环，避免暴露 CDP、MCP 或测试服务给外部同伴。工具链维护者跟踪首个内嵌已修复 ws 的稳定 Playwright，重新核对 tarball，复跑 Windows、锁定浏览器和 Android，由 Chat/维护者评审。[公告](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) |
| `tar` 解包开发模板、模拟器/工具下载或 Node 头文件。归档路径、链接、PAX 元数据、资源消耗及同步/异步解包均有相关公告；个别条件依赖操作系统或 zstd 支持 | 7.5.22 → 7.5.24，修复 GHSA-ph3c-p786-j4rp；普通本地归档由 Capacitor 所解析的 tar 打包并解包通过。17 条仍开放，16 high、1 moderate；逐条 GHSA/CVE、条件、平台特例和修复下限见清单。[各条公告](evidence/sec-dev-01/assessment.json) | **High，待处置。** Capacitor CLI 8.5.3、Firebase Tools 15.34.0、node-gyp 13.1.0 分别要求 `^7.5.3`、`^7.5.21`、`^7.5.7`。三者最新稳定版核验仍要求 7.x。覆盖全部 17 条至少需 8.0.2；8.x 取消 Node stream，node-gyp 的安装脚本将下载流送入 `tar.extract()`，强制 override 会破坏该接口。仅解包受控发布源及已核验归档，在隔离临时目录和低权限 runner 下构建，禁止把外部提交的归档或自定义镜像送进该流程。工具链维护者跟踪 7.x 回补或三条父链适配，再测 Cap 同步、Rules 和 node-gyp 下载/本地解包。引入自定义归档或正式签名前须重新评审。[8.x 上游迁移说明](https://github.com/isaacs/node-tar/releases/tag/v8.0.0) |
| Hono 与 Node HTTP 适配器的代理路径、升级及中间件 | npm Hono 4.13.13 → 4.13.23，适配器 2.1.5 → 2.1.11；普通进程内路由通过。 | Playwright 内嵌适配器 2.1.5，两个 moderate 留待父包修复。Hono 4.13.12 实际引入的源码为 WebSocket helper；本次未发现公告列出的 CSS、CSRF、表单、mount 或路由模块进入该包。保持测试 HTTP 服务仅回环，工具链维护者在开启远端 MCP、代理或升级 Playwright 时重新核验。[内嵌范围](evidence/sec-dev-01/bundled-tools.json) |
| glob / minimatch 处理目录遍历、忽略模式和用户可变的匹配输入 | 根 glob 13.0.6 → 13.0.7，修复该副本的一条公告。 | 四份 glob 10.5.0 保留其取消遍历问题，13.0.7 仍有 ignore 模式问题。minimatch 9.0.9 / 10.2.5 的两条公告仍在。构建与 lint 使用固定模式和受审路径。维护者跟踪 Firebase Tools、rimraf、归档及 lint 父链，待能兼容 glob 14.0.6、minimatch 11.0.8 或等效回补后重测输入匹配。 |
| OpenTelemetry baggage 请求头及 uuid 调用方缓冲区 | 两者均属于开发工具的传递路径。 | Pub/Sub 依赖 OpenTelemetry core 1.30.1；gaxios 与 xcode 依赖 uuid 9.0.1 / 7.0.3。隔离 demo，不引入不可信跟踪头，不向工具传入外部缓冲区。维护者在 Google 工具链支持 core 2.8.0、gaxios/xcode 支持 uuid 11.1.1 或修复回补时复查，并重跑 Rules/原生构建。 |

## 回归与证据

- GitHub Actions 的最终 push 和 PR 均按当前 HEAD 核对。Ubuntu Web job 保留原生产审计、typecheck、lint、单测、隔离 Rules、锁定浏览器的 v3/vNext 生产测试；八个 smoke 模式、Android JVM/设备和一个独立 Windows 参数 job 共计 11 个。实际 run、job、APK 来源与 SHA-256 在同一份 PR 正文中更新。[PR 验收与下载入口](https://github.com/yjwwuwei/health-water-app/pull/19)
- Cloud 系统 Chromium 为 156.0.8078.79，锁定版 159.0.8154.6 的官方下载在 Cloud 返回 403。两套浏览器的结果分别记录。Cloud 的 `npm run test:rules` 在启动 Firestore 时遇到已占用的 127.0.0.1:8085，退出 1。该项在 Cloud 记为 `BLOCKED_EXTERNAL`，隔离 Rules 的通过证据取自同 HEAD 的 Actions。
- 一次 Cloud 顺序执行中，v3 通过后预览进程留下锁，vNext 启动失败、运行 0 项。Playwright 现对自己启动的 Vite 预览使用 SIGINT 正常退出；复测同时检查两套测试的实际用例数。八模式客户端模块图逐一核对了 React 正对照和本轮高危工具包路径。构建时运行工具本身仍需遵守前表的输入约束。[生产测试配置](../../playwright.config.ts) · [Cloud 实测记录](evidence/sec-dev-01/compatibility.json)
- 本次没有数据格式或迁移变更，历史 APK 仍用各自的历史锁。回退安全更新会重新引入上述告警，应暂停受影响的开发或分发路径再决定回退。正式签名、厂商真机、强停送达、TalkBack 及损坏恢复继续单独验收。[发行阻断 #6](https://github.com/yjwwuwei/health-water-app/issues/6)
