# FND-02 · 开发版身份、账本与回退

2026-12-01，适用于本轮离线切片。沿用 React、TypeScript、Vite、Capacitor 和一个 IndexedDB 账本。单独使用 vnext / native-vnext 构建，在 v3 的 entities、days、outbox 事务内使用现有 meta 存放有命名空间的杯型、逐笔快照和命令回执。旧行按需只读映射；不批量改写，不增加物理库版本。v3 云协议继续只接收原字段。当前离线 vNext 只启用游客资料；v3 云预览继续使用原来的导出、认领及同步。vNext 的带杯型备份只在支持该格式的本地版导入。

保留 com.yjwwuwei.healthwater、开发后缀 .dev、Capacitor HTTPS localhost origin。vNext APK 仅为开发身份。通知保持「去记录／稍后提醒」，原生快捷写入须等独立迁移、代际、回执和恢复测试后启用。Room 激活后不可回写旧 IDB，本轮没有该激活步骤。

使用 Build Tools 36 的 apksigner verify --print-certs 核验 releases/健康喝水-v2.0.1.apk，证书 SHA-256 为 70ccd2092472bb1ff33eddc3b5f78772b9d318b82807a4cfd4f436cb1d6bd0e6。根 APK 和 v2.0.1 的文件 SHA-256 均为 f2d1d3e6cbe358cd3ee2a7ebf898cb9054cc8a40f42d81de5b1d6a8f8672b2d4。当前没有配置 WATER_KEYSTORE；仓库外能否找回原私钥未知。开发包与旧生产身份可并存。

回退前从 vNext 导出完整本地备份。v3 界面可读取基础事实与删除标记，其导出只包含 v3 字段；保留完整备份和本地数据库供恢复杯型及快照。不要卸载、清库、降库或把逐笔压成旧汇总。真实旧端迁移须先在获准样本上逐日、逐 ID 核对。签名、旧用户升级、正式发布、生产 Firebase 或付费服务均由维护者逐项批准。
