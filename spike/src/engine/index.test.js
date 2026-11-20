// index.test.js — 引擎模块（原 tests/rule-verify/trade-fixed.test.js，#38 移植）
// 的行为锚点：移植后必须原样通过。四层钉住（对应引擎的三处 seam + run 包装器）：
//   1. expandRules(默认三件套) ≡ snapshots/rules-expanded-snapshot.json —— 节点表/
//      计票键/sources 逐字段（叶子判定 subtreeUnion/isLeaf 的行为面）
//   2. buildRules 装载后 engine.rules 快照 ≡ snapshots/rules-engine-snapshot.json —— derive
//      与 top.decide 的条件构造（fact/params/path/operator/value 逐字段）
//   3. 计票键引用断言：引用 ∉ 键 → throw 含指标名（复用 failed-config #27/#28
//      夹具）；空键（子树缺席）→ 改对照全枚举并集，宽门放行不 throw
//   4. runEngine 包装器：expand → 装载 → 运行 → {tree, events, overall}，
//      trade 命中与否两种路径都钉住（sample_config/3 命中 / 默认输入降级 default）
//   5. registerTallyFact / registerSuccessHandler：计票 fact（零初始化 + 未知信号
//      不丢）与派生写回（跨 priority 桶可见），直接钉住两个注册件
// 快照有意变更时的再生成（spike/ 下单条命令；两份快照均锚定零参默认三件套，与
// rules-expanded.json 那份每次 CLI 运行被覆写的 debug dump 无关）：
//   node --input-type=module -e 'import{readFileSync as r,writeFileSync as w}from"node:fs";
//   import{Engine}from"json-rules-engine";import{expandRules,buildRules,defaultInput}
//   from"./src/engine/index.js";const j=f=>JSON.parse(r(f,"utf8"));const st=new Map(
//   j("src/engine/default/signal-type.json").map(e=>[e.type,e.signals]));const cfg=expandRules(
//   j("src/engine/default/rules.json"),defaultInput,st);w("src/engine/snapshots/rules-expanded-snapshot.json",
//   JSON.stringify(cfg,null,2)+"\n");const e=new Engine();buildRules(e,cfg);w(
//   "src/engine/snapshots/rules-engine-snapshot.json",JSON.stringify(e.rules.map(x=>x.toJSON(false)),null,2)+"\n")'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Engine } from 'json-rules-engine'
import { expect, test } from 'vitest'
import { buildRules, defaultInput, expandRules, registerSuccessHandler, registerTallyFact, runEngine } from './index.js'

const read = rel => JSON.parse(fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'))
const signalTypes = new Map(read('default/signal-type.json').map(e => [e.type, e.signals]))
const expandDefault = () => expandRules(read('default/rules.json'), defaultInput, signalTypes)
const fixture = rel => read(`failed-config/${rel}`)

test('expandRules：默认三件套节点表 ≡ snapshots/rules-expanded-snapshot.json（计票键/sources 行为锚）', () => {
  expect(expandDefault()).toEqual(read('snapshots/rules-expanded-snapshot.json'))
})

test('buildRules：装载后规则形状 ≡ snapshots/rules-engine-snapshot.json（条件构造行为锚）', () => {
  const engine = new Engine()
  buildRules(engine, expandDefault())
  expect(engine.rules.map(r => r.toJSON(false))).toEqual(read('snapshots/rules-engine-snapshot.json'))
})

test('计票键断言：引用 ∉ 所在节点计票键 → throw 且报错含指标名（#27/#28 夹具）', () => {
  expect(() => expandRules(fixture('repro-27/rules-bad.json'), fixture('repro-27/input-full.json'), signalTypes))
    .toThrow(/"vol" references "garbage" which is not in its tally key/)
  expect(() => expandRules(fixture('cross-type/rules-cross-type.json'), fixture('repro-27/input-full.json'), signalTypes))
    .toThrow(/"vol" references "临界点提醒" which is not in its tally key/)
  expect(() => expandRules(fixture('repro-28/rules-bad-decide.json'), fixture('repro-28/input-all-duo.json'), signalTypes))
    .toThrow(/"top\.decide\[0\]" references "满仓梭哈"/)
  expect(() => expandRules(fixture('repro-28/rules-bad-when.json'), fixture('repro-28/input-all-duo.json'), signalTypes))
    .toThrow(/"top" references "满仓梭哈"/)
})

test('计票键断言：空键（子树缺席）→ 宽门放行，不 throw（#27 知情取舍）', () => {
  const cfg = expandRules(fixture('cross-type/rules-cross-type.json'), fixture('repro-27/input-absent.json'), signalTypes)
  expect(cfg.nodes.find(n => n.name === 'vol').tally).toEqual([])  // 宽门前提：键确为空
})

// #86：NA 叶子被映射层删除后，半填表单的直填行可能是空枚举子源（键在、无票）。
// 空枚举子源须把全枚举并集并入父键——否则 top.decide 引用「多」在首个半填
// 表单上即误炸（审计复现），阻塞 #80/#41。S&R default: NA（弃权）同时必须
// 保持合法。输入形状 = 映射层 {} 形态：直填行键在、signal 缺省；聚合组空 children。
test('半填表单（#86）：空枚举子源并入全枚举并集，top.decide 引用不误炸', () => {
  const halfFilled = { signals: {
    'EMA89 + DKX': {}, 'HHHL / LHLL': {}, '连续 4 根同向线': {}, 'Dows 123': {},
    'S&R(支撑阻力)': { children: {} }, Forecast: { children: {} },
    'MAs flatten or oscillate no trade': {}, 'HTF(+1) MAs flatten or oscillate no trade': {},
  } }
  const cfg = expandRules(read('sample_config/5/rules.json'), halfFilled, signalTypes)
  expect(cfg.top.tally).toContain('多')              // 唯有宽门并入才可能含方向词
  expect(cfg.top.tally).not.toContain('NA')          // NA 永不入任何计票键
})

test('runEngine：默认三件套 → {tree, events, overall}；无 trade 命中 → overall = top.default', async () => {
  const { tree, events, overall } = await runEngine(defaultInput, read('default/rules.json'), read('default/signal-type.json'))
  expect(tree).toEqual({ macd: '多', rsi: '空', boll: '多', vol: '等待', overall: '等待' })
  expect(overall).toBe('等待')
  expect(events).toEqual([{ type: 'derived', params: { indicator: 'boll', signal: '多' } }])  // 仅 boll 派生票；vol 降级 default
})

// #99：聚合无输入（子树无已填叶子，含 #86 mapper 的 {} / {children:{}} 形态）→
// 树中该聚合值空白（undefined，JSON 省略），不再回落节点 default；有输入而派生
// 未命中仍回落 default（miss-with-input 语义不变，见上 vol 用例）。纯展示取值
// 规则：决策面不动（缺席子聚合照投 default 票，下有专钉）。
test('runEngine：聚合无输入 → 树值空白（#99）', async () => {
  const input = { signals: { ...defaultInput.signals, vol: {} } }  // vol 子树未填（mapper {} 形态）
  const { tree, overall } = await runEngine(input, read('default/rules.json'), read('default/signal-type.json'))
  expect(tree.vol).toBeUndefined()                 // 无输入 → 空白（此前 = default 等待）
  expect(tree.boll).toBe('多')                     // 有输入照常派生
  expect(overall).toBe('等待')                     // 与三件套默认输入一致（投票专钉见下）
})

// #99 决策面专钉：无输入子聚合运行时仍投 default 票。decide 等待≥1 仅凭缺席
// 子聚合 a 的 default 票命中（若缺席子树不投票 → 回落 top.default 多）；a 的
// derive 只为把 多 并入 top 计票键（空子树宽门下合法），零票永不自燃。
test('runEngine：无输入子聚合运行时仍投 default 票，决策面不变（#99）', async () => {
  const rules = { indicators: [{ name: 'a', default: '等待',
      derive: [{ signal: '多', operator: 'greaterThanInclusive', value: 1 }] }],
    top: { default: '多', decide: [{ signal: '等待',
      when: [{ signal: '等待', operator: 'greaterThanInclusive', value: 1 }] }] } }
  const { tree, overall } = await runEngine({ signals: {} }, rules, read('default/signal-type.json'))
  expect(tree.a).toBeUndefined()                   // 无输入 → 树值空白
  expect(overall).toBe('等待')                     // 但 default 票照投：decide 命中
})

test('runEngine：嵌套子聚合无输入 → 子键空白，父聚合照常渲染派生（#99）', async () => {
  const d = 'pairings/6/'
  const { tree } = await runEngine(read(`${d}input-nested-missing.json`), read(`${d}rules-nested.json`), read(`${d}signal-type-legacy.json`))
  expect(tree.boll).toEqual({ signal: 'long', speed: 'long' })  // toEqual 视 undefined 值键为缺席
  expect(tree.boll.range).toBeUndefined()          // range 子树整体缺席 → 空白（此前 = default wait）
})

test('runEngine：sample_config/3 → trade 事件入 events，overall = 综合结论', async () => {
  const d = 'sample_config/3/'
  const { tree, events, overall } = await runEngine(read(`${d}input.json`), read(`${d}rules.json`), read(`${d}signal-type.json`))
  expect(tree.overall).toBe('long')
  expect(overall).toBe('long')
  expect(events).toContainEqual({ type: 'trade', params: { action: 'long' } })
})

test('registerTallyFact + registerSuccessHandler：计票（零初始化）与派生写回（跨 priority 桶可见）', async () => {
  const engine = new Engine()
  registerTallyFact(engine)
  registerSuccessHandler(engine)
  engine.addRule({                            // 高优先级桶：计票命中（多=1，空 零初始化为 0）→ 派生事件
    name: 'macd-derive-多', priority: 100,
    conditions: { all: [{ fact: 'signal-tally', path: '$.多', operator: 'equal', value: 1,
      params: { sources: [{ path: '$.signals.macd.signal' }], all: ['多', '空'] } }] },
    event: { type: 'derived', params: { indicator: 'macd', signal: '多' } },
  })
  engine.addRule({                            // 低优先级桶：success 处理器写回的派生 fact 在此可读
    name: 'consumer', priority: 1,
    conditions: { all: [{ fact: 'macd-signal', operator: 'equal', value: '多' }] },
    event: { type: 'trade', params: { action: '多' } },
  })
  const { events } = await engine.run({ userInput: { signals: { macd: { signal: '多', type: 2 } } } })
  expect(events).toEqual([
    { type: 'derived', params: { indicator: 'macd', signal: '多' } },
    { type: 'trade', params: { action: '多' } },
  ])
})
