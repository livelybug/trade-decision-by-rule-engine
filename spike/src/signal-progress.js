// #41：横幅进度读数（已录入/总数）的瘦身 helper，自 signal-stats.js 抽出。
// 「已录入」判定：signal 为非空字符串（NA 等也算已录入，空串 = 未录入）。
// 「总数」不含 type 1 组行（schema 无 signal，永不可填），其子行照常计入。
// 结论已移至引擎横幅接线（runEngine overall），本模块不再产出。
export function signalProgress(formData) {
  const rows = []
  const walk = (list) => {
    for (const row of list ?? []) {
      if (row.type !== 1) rows.push(row)
      if (row.children) walk(row.children)
    }
  }
  walk(formData?.indicators)

  let filled = 0
  for (const { signal } of rows) {
    if (typeof signal === 'string' && signal !== '') filled++
  }
  return { total: rows.length, filled }
}
