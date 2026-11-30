export function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : '操作未完成，请重试；已保存的数据仍保留'
}
