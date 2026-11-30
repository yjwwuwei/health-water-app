# 来源与证据说明

规划日期：2026-12-01。以下仓库证据固定到审阅提交；外部文档是参考入口，实施相应能力时重新核对。来源用于区分现有实现、平台边界与产品设计，不代表本轮已经运行或验证 App。

## 仓库
- R01 README：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/README.md`
- R02 package.json：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/package.json`
- R03 历史实施与验收：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/docs/V3_IMPLEMENTATION.md`
- R04 App.tsx（部分审阅）：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/App.tsx`
- R05 Repository（部分审阅）：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/data/repository.ts`
- R06 原生提醒：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/android/app/src/main/java/com/yjwwuwei/healthwater/ReminderReceiver.java`
- R07 数据类型：`https://github.com/yjwwuwei/health-water-app/blob/b866536b3d1fd324b81c2760d6a93d63ea600583/src/core/types.ts`
- R08 审阅提交：`https://github.com/yjwwuwei/health-water-app/commit/b866536b3d1fd324b81c2760d6a93d63ea600583`

## 健康与平台参考
- H01 NHS Water, drinks and hydration：`https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/`
- H02 CDC Water and Healthier Drinks：`https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/`
- T01 Android alarms：`https://developer.android.com/develop/background-work/services/alarms`
- T02 Health Connect data types：`https://developer.android.com/health-and-fitness/health-connect/data-types`
- T03 Apple HealthKit dietaryWater：`https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/dietarywater`
- T04 Android app widgets：`https://developer.android.com/develop/ui/views/appwidgets`
- T05 OpenAI Codex workflow / AGENTS.md：`https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex`

本包不是个人医疗建议，也不是法律合规认证。平台接口存在不代表本项目已支持；医学特殊情形的具体目标值不在本轮自动生成。

AGENTS.md 用于持续仓库说明；任务清单、状态文件、Issue 与 PR 约定是项目工作流，不是已部署的自动调度器。没有本轮 App 测试通过、生产部署、完整安全审计、真机体验或 Codex 已自动运行的声明。
