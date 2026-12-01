// UIAutomator can be killed while an activity is closing, even after printing the output path.
// Read only a completed dump from a successful invocation. Keep persistent failures visible.
export function androidWindowHierarchy(shell, file) {
  for (let attempt = 1; ; attempt++) {
    let result
    try {
      result = shell('uiautomator', 'dump', file)
    } catch (error) {
      if (error.status !== 137 || attempt === 3) throw error
      console.warn('UIAutomator exited 137 during window capture; capturing again (' + attempt + '/3)')
      continue
    }
    if (!result.includes('dumped to: ' + file)) return ''
    const xml = shell('cat', file)
    if (!xml.trimEnd().endsWith('</hierarchy>')) throw new Error('Incomplete Android window hierarchy')
    return xml
  }
}
