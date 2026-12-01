import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const forbiddenName =
  /(?:^|\/)(?:\.env(?:$|\.(?!example$)[^/]+$)|[^/]+\.(?:jks|keystore|p12)|service-account[^/]*\.json)$/i
const credential =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[a-zA-Z0-9]{30,}\b|\bAIza[\w-]{35}\b/
const textFile = /\.(?:[cm]?js|jsx?|tsx?|json|css|html|md|xml|ya?ml|rules|gradle|properties|txt|env|sh|ps1)$/i
const files = new Set(tracked)
if (process.argv.includes('--dist')) {
  for (const relative of readdirSync('dist', { recursive: true, encoding: 'utf8' }))
    files.add(path.join('dist', relative))
}
const findings = []
for (const file of files) {
  if (forbiddenName.test(file) || (textFile.test(file) && credential.test(readFileSync(file, 'utf8'))))
    findings.push(file)
}
if (findings.length) {
  console.error('Credential scan requires review of these paths:', findings.join(', '))
  process.exitCode = 1
} else
  console.log(
    'Credential scan passed for tracked paths' +
      (process.argv.includes('--dist') ? ' and built assets.' : '.'),
  )
