// #82：词 → class 只来自配置：colors.wordClassOf（out/signal-type.json 展平）。
// 未知词（如横幅文案 做多/做空/观望）兜底 neutral，不计多空票。
import { colors } from './colors'

export function signalStats(formData) {
  const rows = []
  const walk = (list) => {
    for (const row of list ?? []) {
      rows.push(row)
      if (row.children) walk(row.children)
    }
  }
  walk(formData?.indicators)

  let filled = 0
  let long = 0
  let short = 0
  for (const { signal } of rows) {
    if (typeof signal === 'string' && signal !== '') {
      filled++
      const cls = colors.wordClassOf(signal) ?? 'neutral'
      if (cls === 'long') long++
      else if (cls === 'short') short++
    }
  }

  let conclusion = null
  if (filled > 0) conclusion = long > short ? 'long' : short > long ? 'short' : 'neutral'

  return { total: rows.length, filled, conclusion }
}
