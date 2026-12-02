import spawn from 'cross-spawn'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { javaEnvironment } from './java-env.mjs'
const env = javaEnvironment()
if (!env.ANDROID_HOME && existsSync('.tools/android-sdk'))
  env.ANDROID_HOME = path.resolve('.tools/android-sdk')
const tasks = process.argv.slice(2)
if (!tasks.length) tasks.push('testDebugUnitTest', 'assembleDebug')
const wrapper = path.resolve('android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')
const result = spawn.sync(wrapper, tasks, {
  cwd: 'android',
  stdio: 'inherit',
  env,
})
if (result.error) throw result.error
process.exit(result.status ?? 1)
