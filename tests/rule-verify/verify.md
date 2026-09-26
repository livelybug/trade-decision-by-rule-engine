下面是**单文件可跑通的完整版本**（即 `tests/rule-verify/trade.js`），`npm i json-rules-engine` 后 `node trade.js` 即可运行。演进版（规则外置 + CLI）见文末「演进记录」。
输入：
```json
const userInput = {
  signals: {
    macd:   { signal: 'long' },        // 一级、无子指标，用户直接输
    rsi:    { signal: 'short' },       // 一级、无子指标
    boll:   {                            // 一级、有子指标 → 一级值由引擎派生
      upper: { signal: 'wait' },
      mid:   { signal: 'long' },
      lower: { signal: 'long' },
    },
    vol:    {
      obv:  { signal: 'long' },
      vr:   { signal: 'long' },
    },
  },
}
```

```js
// trade.js
const { Engine } = require('json-rules-engine')
// ═════════ 1. 策略配置（可整体移入 indicators.json）═════════
const config = {
  signalKinds: ['long', 'short', 'wait'],   // 已知信号种类：tally 先置零用
  indicators: [
    { name: 'macd', type: 'direct', path: '$.signals.macd.signal' },
    { name: 'rsi',  type: 'direct', path: '$.signals.rsi.signal'  },
    {
      name: 'boll', type: 'aggregate', path: '$.signals.boll', default: 'wait',
      derive: [
        { signal: 'long',  operator: 'greaterThanInclusive', value: 2 }, // 3 选 2
        { signal: 'short', operator: 'greaterThanInclusive', value: 2 },
      ],
    },
    {
      name: 'vol', type: 'aggregate', path: '$.signals.vol', default: 'wait',
      derive: [
        { signal: 'long',  operator: 'equal', value: 2 },                // 全票通过
        { signal: 'short', operator: 'equal', value: 2 },
      ],
    },
  ],
  top: {
    default: 'wait',
    sources: [
      { path: '$.signals.macd.signal' },   // 用户直输 → path
      { path: '$.signals.rsi.signal'  },
      { indicator: 'boll' },               // 聚合指标 → 派生 fact
      { indicator: 'vol'  },
    ],
    decide: [
      { signal: 'long',  when: [
        { signal: 'long',  operator: 'greaterThanInclusive', value: 2 },
        { signal: 'short', operator: 'equal', value: 0 },
      ]},
      { signal: 'short', when: [
        { signal: 'short', operator: 'greaterThanInclusive', value: 2 },
        { signal: 'long',  operator: 'equal', value: 0 },
      ]},
    ],
  },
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
  // 第 1 层：聚合指标派生规则（priority 100，先跑）
  for (const ind of cfg.indicators) {
    if (ind.type !== 'aggregate') continue
    const sources = [{ path: ind.path, group: true }]  // 同一引用 → 同组条件共享缓存
    for (const d of ind.derive) {
      engine.addRule({
        name: `${ind.name}-derive-${d.signal}`,
        priority: 100,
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
  // 第 2 层：顶层决策规则（priority 1，后跑）
  for (const dec of cfg.top.decide) {
    engine.addRule({
      name: `top-${dec.signal}`,
      priority: 1,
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
// ═════════ 5. 运行 + 扁平化输出 ═════════
async function main() {
  const userInput = {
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
  const engine = new Engine()
  registerTallyFact(engine)
  registerSuccessHandler(engine)
  buildRules(engine, config)
  const { events, almanac } = await engine.run({userInput})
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
```
## 用你的输入推演
| 阶段 | 计算过程 | 结果 |
|---|---|---|
| priority 100：`boll` 派生 | tally `{long:2, short:0, wait:1}`；long ≥ 2 ✓，short ✗ | `boll-signal = long` |
| priority 100：`vol` 派生 | tally `{long:2, short:0}`；long = 2 ✓（全票） | `vol-signal = long` |
| priority 1：顶层 | tally（macd,rsi,boll,vol）`{long:3, short:1, wait:0}`；long ≥ 2 ✓ **但 short = 0 ✗** → long 规则不触发；short 规则同理不触发 | 无 trade 事件 |
**输出：**
```json
{
  "macd": "long",
  "rsi": "short",
  "boll": "long",
  "vol": "long",
  "overall": "wait"
}
```
正好命中你的规则 1（信号冲突 → 不交易）。**自测方法**：把 `rsi` 改成 `'long'`，顶层 tally 变为 `{long:4, short:0, wait:0}`，输出即变 `overall: "long"`。

## 演进记录（已在 tests/ 落地并验证）

- **bug 修复**：`engine.run(facts)` 按参数顶层 key 注册 fact（`run({ userId: 1 })` → fact `userId`），故必须写 `engine.run({ userInput })`；原来的 `engine.run(userInput)` 会抛 `Undefined fact: userInput`。
- **规则外置（reduced `indicators.json`）**：规则文件只保留聚合指标（`name`/`default`/`derive`）与 `top.default`/`top.decide`/`signalKinds`；直输指标、`type`/`path`、`top.sources` 由 input 展开派生——input 有而规则文件无 → `direct`，规则文件中列出 → `aggregate`。
- **CLI**：`node trade-fixed.js [input.json] [rules.json]`，两个参数均可省略。
- **调试**：每次运行把展开后的完整规则对象写入 `rules-expanded.json`（已 gitignore）。
- 运行与验证用例见 `tests/rule-verify/README.md`。