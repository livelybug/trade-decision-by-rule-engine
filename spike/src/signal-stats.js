const CLASS = {
  多: 'long',
  不能空: 'long',
  做多: 'long',
  空: 'short',
  不能多: 'short',
  做空: 'short',
  NA: 'neutral',
  等待: 'neutral',
  临界点提醒: 'neutral',
  观望: 'neutral',
}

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
      const cls = CLASS[signal] ?? 'neutral'
      if (cls === 'long') long++
      else if (cls === 'short') short++
    }
  }

  let conclusion = null
  if (filled > 0) conclusion = long > short ? 'long' : short > long ? 'short' : 'neutral'

  return { total: rows.length, filled, conclusion }
}
