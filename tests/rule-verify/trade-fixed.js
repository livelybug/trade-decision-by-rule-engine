// trade-fixed.js — rule-driven trade decision on json-rules-engine:
//   indicators vote (long/short/wait); aggregate indicators derive their vote
//   from sub-indicator tallies; top-level decide rules tally all indicators
//   into one `overall` action.
//   Usage: node trade-fixed.js [input.json] [rules.json]   (both args optional)
//   - argv[2]: input JSON (default: the built-in example input)
//   - argv[3]: rules JSON (default: rules.json next to this script); rules.json
//     is a REDUCED rule file (aggregates only) — direct indicators, type/path
//     and top.sources are expanded from the input; the expanded config is
//     dumped to rules-expanded.json for debug.
//   NOTE: engine.run({ userInput }) — run() registers each top-level key of
//   its argument as a fact, hence the braces.
const fs = require('fs')
const { Engine } = require('json-rules-engine')
// ═════════ 1. 规则展开：reduced 规则文件（aggregate）+ input（direct）→ 完整配置 ═════════
// reduced 文件只写聚合指标（name/default/derive）：
//   - input 有而规则文件无 → direct（path = $.signals.<name>.signal）
//   - 规则文件中列出 → aggregate（path = $.signals.<name>）
// top.sources 也由此派生：direct path 在前，aggregate 引用在后
function expandRules(reduced, userInput) {
  const aggregates = reduced.indicators.map(ind => ({ type: 'aggregate', path: `$.signals.${ind.name}`, ...ind }))
  const aggregateNames = new Set(reduced.indicators.map(ind => ind.name))
  const directs = Object.keys(userInput.signals)
    .filter(name => !aggregateNames.has(name))
    .map(name => ({ name, type: 'direct', path: `$.signals.${name}.signal` }))
  return {
    ...reduced,
    indicators: [...directs, ...aggregates],
    top: {
      ...reduced.top,
      sources: [
        ...directs.map(d => ({ path: d.path })),
        ...aggregates.map(a => ({ indicator: a.name })),
      ],
    },
  }
}
// ═════════ 2. 固定件 A：signal-tally fact（解析 + 计数，返回 tally 对象）═════════
function flattenSignals(node, out = []) {          // 递归展平任意嵌套的子指标组
  if (!node || typeof node !== 'object') return out
  if (typeof node.signal === 'string') { out.push(node.signal); return out }
  for (const v of Object.values(node)) flattenSignals(v, out)
  return out
}
function registerTallyFact(engine) {
  engine.addFact('signal-tally', async (params, almanac) => {
    const tally = {}
    for (const k of params.all) tally[k] = 0       // ★ 先置零：防 path 取到 undefined
    const batches = await Promise.all(params.sources.map(async src => {
      if (src.indicator) {                         // 引用派生 fact
        try { return [await almanac.factValue(`${src.indicator}-signal`)] }
        catch { return [src.default || 'wait'] }   // 派生规则全未命中 → 兜底
      }
      const v = await almanac.factValue('userInput', null, src.path)
      return src.group ? flattenSignals(v) : [v]   // group: 整组子指标 → 递归展平
    }))
    for (const s of batches.flat()) {
      if (tally[s] === undefined) tally[s] = 0     // 未知信号也不丢
      tally[s] += 1
    }
    return tally                                   // 例：{ long: 2, short: 0, wait: 1 }
  }, { cache: true })                              // 同 params 只算一次
}
// ═════════ 3. 固定件 B：全局 success 处理器（派生结果写回 almanac）═════════
function registerSuccessHandler(engine) {
  engine.on('success', (event, almanac) => {
    if (event.type === 'derived') {
      almanac.addFact(`${event.params.indicator}-signal`, event.params.signal)
    }
  })
}
// ═════════ 4. 装载器：配置 → 规则（一次性，通用）═════════
function buildRules(engine, cfg) {
  // 第 1 层：聚合指标派生规则（priority = ind.priority，先跑）
  for (const ind of cfg.indicators) {
    if (ind.type !== 'aggregate') continue
    const sources = [{ path: ind.path, group: true }]  // 同一引用 → 同组条件共享缓存
    for (const d of ind.derive) {
      engine.addRule({
        name: `${ind.name}-derive-${d.signal}`,
        priority: ind.priority,
        conditions: { all: [{
          fact: 'signal-tally',
          params: { sources, all: cfg.signalKinds },
          path: `$.${d.signal}`,                       // ★ 从 tally 对象取该信号计数
          operator: d.operator,
          value: d.value,
        }]},
        event: { type: 'derived', params: { indicator: ind.name, signal: d.signal } },
      })
    }
  }
  // 第 2 层：顶层决策规则（priority = top.priority，后跑）
  for (const dec of cfg.top.decide) {
    engine.addRule({
      name: `top-${dec.signal}`,
      priority: cfg.top.priority,
      conditions: { all: dec.when.map(w => ({
        fact: 'signal-tally',
        params: { sources: cfg.top.sources, all: cfg.signalKinds },
        path: `$.${w.signal}`,
        operator: w.operator,
        value: w.value,
      }))},
      event: { type: 'trade', params: { action: dec.signal } },
    })
  }
}
// ═════════ 5. 运行 + 扁平化输出 ═══════
async function main() {
  const userInput = process.argv[2]
    ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
    : {
        signals: {
          macd: { signal: 'long'  },
          rsi:  { signal: 'short' },
          boll: {
            upper: { signal: 'wait' },
            mid:   { signal: 'long' },
            lower: { signal: 'long' },
          },
          vol: {
            obv: { signal: 'long' },
            vr:  { signal: 'long' },
          },
        },
      }
  const reduced = JSON.parse(fs.readFileSync(process.argv[3] || `${__dirname}/rules.json`, 'utf8'))
  const config = expandRules(reduced, userInput)
  fs.writeFileSync(`${__dirname}/rules-expanded.json`, JSON.stringify(config, null, 2))  // debug

  const engine = new Engine()
  registerTallyFact(engine)
  registerSuccessHandler(engine)
  buildRules(engine, config)
  const { events, almanac } = await engine.run({ userInput })   // ← run() 按顶层 key 注册 fact，须带花括号
  // 扁平化：每个一级指标一个值
  const flat = {}
  for (const ind of config.indicators) {
    if (ind.type === 'aggregate') {
      try { flat[ind.name] = await almanac.factValue(`${ind.name}-signal`) }
      catch { flat[ind.name] = ind.default || 'wait' }   // 未派生 → 默认值
    } else {
      flat[ind.name] = await almanac.factValue('userInput', null, ind.path)
    }
  }
  const trade = events.find(e => e.type === 'trade')
  flat.overall = trade ? trade.params.action : config.top.default
  console.log(JSON.stringify(flat, null, 2))
  return flat
}
main()
