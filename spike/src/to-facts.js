// facts 2（formData 原始树）→ facts 1（引擎事实）：键控嵌套映射。
// 规格见 docs/FRD/charcters/map-input-to-raw-nested-facts.md（#20）。
export function toFacts(formData) {
  const mapNode = (row) => {
    const out = {}
    // 与 signal-stats 同一「已录入」判定：空串 = 未录入（省略 signal 键）。
    // NA = 不适用，不是一张票，同未录入整叶省略（#86）——映射层唯一硬编码
    // 枚举字面量，FRD 无枚举转换表规则的唯一文档化例外。
    if (typeof row.signal === 'string' && row.signal !== '' && row.signal !== 'NA') out.signal = row.signal
    if (row.children) out.children = mapRows(row.children)
    return out
  }
  const mapRows = (rows) => {
    const out = {}
    for (const row of rows) out[row.name] = mapNode(row)
    return out
  }
  return { signals: mapRows(formData?.indicators ?? []) }
}
