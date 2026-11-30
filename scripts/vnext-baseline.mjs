import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const plan = JSON.parse(readFileSync(new URL('../docs/vnext/backlog.json', import.meta.url)))
const tree = (ref) => git('rev-parse', ref + '^{tree}')
console.log(JSON.stringify({
  head: git('rev-parse', 'HEAD'),
  branch: git('branch', '--show-current'),
  reviewed: plan.reviewed_commit,
  sameTree: tree('HEAD') === tree(plan.reviewed_commit),
  trackedChanges: git('status', '--porcelain', '--untracked-files=no').split('\n').filter(Boolean),
  untracked: git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean),
  node: process.version,
}, null, 2))
