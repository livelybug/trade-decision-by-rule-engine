// facts 2（formData 原始树）→ facts 1（引擎原生事实）：键控嵌套映射。
// 组子行直挂组键（无 children 包装；组自身不带 type——formData 组行 type:1，
// 引擎不需要）。映射契约见 spike/src/engine/README.md（#80），
// 输入→输出示例见 docs/FRD/charcters/map-input-to-raw-nested-facts.md（#20）。
export function toFacts(formData) {
  const mapRow = (row) => {
    if (row.children) return mapRows(row.children)
    // 与 signal-progress 同一「已录入」判定：空串 = 未录入（省略 signal 键）。
    // NA = 不适用，不是一张票，同未录入整叶省略（#86）——映射层唯一硬编码
    // 枚举字面量，FRD 无枚举转换表规则的唯一文档化例外。
    // 已录叶子透传 {signal, type}（引擎缺 type 即 throw）；未录/NA 整叶 {}（键保留）。
    return typeof row.signal === 'string' && row.signal !== '' && row.signal !== 'NA'
      ? { signal: row.signal, type: row.type }
      : {}
  }
  const mapRows = (rows) => {
    const out = {}
    for (const row of rows) out[row.name] = mapRow(row)
    return out
  }
  return { signals: mapRows(formData?.indicators ?? []) }
}
