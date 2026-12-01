import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(file, 'utf8')
const config = JSON.parse(read('capacitor.config.json'))
assert.equal(config.appId, 'com.yjwwuwei.healthwater')
assert.equal(config.server?.androidScheme ?? 'https', 'https')
assert.equal(config.server?.hostname ?? 'localhost', 'localhost')
const gradle = read('android/app/build.gradle')
assert.match(gradle, /applicationId "com\.yjwwuwei\.healthwater"/)
assert.match(gradle, /applicationIdSuffix '\.dev'/)
if (process.argv[2]) {
  const built = JSON.parse(read(process.argv[2]))
  assert.equal(built.applicationId, config.appId + '.dev')
  assert.equal(built.variantName, 'debug')
}
console.log('Verified Android production identity, independent debug ID and WebView origin.')
