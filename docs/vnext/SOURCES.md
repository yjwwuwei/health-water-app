# 来源与证据说明

查阅日期：2026-12-01。仓库以固定提交引用，官方平台文档会持续变化；Codex 实现相关能力时应再核对。

来源支撑现状与平台边界；功能设计、架构选择、优先级与性能预算是本规划提出的决定，不是来源已经实现或验证的结果。

## R01｜README：v3 与 v3.1 预览范围、迁移、发布注意
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/README.md`

## R02｜package.json：依赖、Node 与实际脚本
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/package.json`

## R03｜v3 实施与验收记录：历史验证、签名及正式发行缺口
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/docs/V3_IMPLEMENTATION.md`

## R04｜App.tsx：本轮审阅 1–210 行，导航与功能状态集中
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/App.tsx`

## R05｜Repository：本轮审阅 1–230 行，事务/outbox/迁移/日期
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/data/repository.ts`

## R06｜ReminderReceiver：原生调度、授权检查、去记录与稍后按钮
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/android/app/src/main/java/com/yjwwuwei/healthwater/ReminderReceiver.java`

## R07｜types.ts：当前实体字段与提醒配置
`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/core/types.ts`

## R08｜main 解析到的审阅提交
`https://github.com/yjwwuwei/health-water-app/commit/b866536b3d1fd324b81c2760d6a93d63ea600583`

## H01｜NHS：Water, drinks and hydration
`https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/`

## H02｜CDC：About Water and Healthier Drinks（页面标记 2026-03-05）
`https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/`

## T01｜Android：Schedule alarms，非精确调度、精确 alarm 与后台限制
`https://developer.android.com/develop/background-work/services/alarms`

## T02｜Android：Health Connect data types，HydrationRecord 与授权
`https://developer.android.com/health-and-fitness/health-connect/data-types`

## T03｜Apple：HealthKit dietaryWater
`https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/dietarywater`

## T04｜Android：Create a basic widget，状态持久化与组件生命周期
`https://developer.android.com/develop/ui/views/appwidgets`

## T05｜OpenAI：Iterating Development Workflows with Codex，AGENTS 与项目约定
`https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex`

## 健康信息边界
本包不是针对用户的个人医疗建议。健康来源用于限制产品夸大、区分饮品量与健康状态；医学建议、儿童/孕哺/限液等特殊方案的具体值不在本轮自动生成。

## 未作出的验证
没有本轮构建成功、测试通过、上线、完整安全审计、真机体验、旧签名恢复或 Codex 自动执行的声明。
