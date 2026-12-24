// hit-rules.js — #43 命中规则面板：fired events → 面板行（名称 humanize + 配置条件摘要）。
// Input:  events = [{type:'derived', params:{indicator:'Forecast', signal:'未就绪'}},
//                   {type:'trade', params:{action:'多'}}];
//         rules  = @config/out/rules.json（{indicators, top}）
// Output: [{name:'Forecast → 未就绪', cond:'未就绪 ≥ 1'},
//          {name:'顶层综合 → 多', cond:'多 ≥ 2 且 等待 = 0 且 不能多 = 0'}]
// Input:  events = []  →  Output: []
// Failure: event 的 indicator/signal 或 action 在 rules 配置里找不到 → throw TypeError
//          （events 与 rules 同源；非 derived 的 event 一律按 trade 的 action 处理）
const OPERATOR_SYMBOLS = {
  equal: '=',
  greaterThanInclusive: '≥',
  greaterThan: '>',
  lessThan: '<',
}

function findNode(rules, name) {
  const search = (nodes) => {
    for (const node of nodes ?? []) {
      if (node.name === name) return node
      const found = search(node.indicators)
      if (found) return found
    }
    return null
  }
  return search(rules.indicators)
}

function conditionText(w) {
  return `${w.signal} ${OPERATOR_SYMBOLS[w.operator] ?? w.operator} ${w.value}`
}

function summary(when) {
  return when.map(conditionText).join(' 且 ')
}

export function hitRules(events, rules) {
  return events.map((event) => {
    const { params } = event
    if (event.type === 'derived') {
      const node = findNode(rules, params.indicator)
      const branch = node.derive.find((d) => d.signal === params.signal)
      return {
        name: `${params.indicator} → ${params.signal}`,
        cond: summary(branch.when || [branch]),
      }
    }
    const branch = rules.top.decide.find((d) => d.signal === params.action)
    return {
      name: `顶层综合 → ${params.action}`,
      cond: summary(branch.when),
    }
  })
}
