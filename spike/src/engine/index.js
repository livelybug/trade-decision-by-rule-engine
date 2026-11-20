// index.js — rule-driven trade decision on json-rules-engine:
//   indicators vote (each in the vocabulary of its signal type); aggregate
//   indicators derive their vote from sub-indicator tallies; aggregates nest
//   to any depth (a sub-aggregate casts exactly one derived vote in its
//   parent); top-level decide rules tally all indicators into one `overall`
//   action.
//   #38 自 tests/rule-verify/trade-fixed.js 原样移植为 ESM，语义不变（三文件
//   契约 ADR 0002 不变）。导出 API：
//   - expandRules / buildRules / registerTallyFact / registerSuccessHandler
//   - runEngine(userInput, reduced, signalTypes) — 一体入口：expand → 装载 →
//     运行，返回 { tree, events, overall }（综合结论 = tree.overall）。参数即
//     三文件契约的三件套：input 对象（叶子内嵌 type）、reduced rules 对象、
//     signal-type.json 原样 parse 的 [{type, signals}, …] 数组；参数顺序同
//     CLI argv（input / rules / signal-type）
//   - runExpanded(config, userInput) — 对已展开节点表装载 + 运行 + 渲染
//   - defaultInput — 零参 CLI 的内置示例输入
//   CLI 入口是旁边的 cli.js（node cli.js [input.json] [rules.json]
//   [signal-type.json]，均可选）：argv[2] 缺省用 defaultInput；argv[3]/argv[4]
//   缺省用旁边 default/rules.json / default/signal-type.json；reduced rules
//   是聚合 only、递归可嵌套的 REDUCED 规则文件 —— 直接指标的 type/path 与
//   top.sources 自 input 展开；展开节点表每次运行 dump 到旁边
//   rules-expanded.json（debug）。
//   Tally keys（每个节点计票的词汇表）逐节点计算：叶子 = 自身 type 的枚举；
//   聚合 = 票源枚举并集（已列名子聚合贡献 derive∪default，见 ADR 0001）。NA =
//   弃权（不适用，#86）：从 votesOf 与所有枚举并集剥除，永不入键；但 NA 引用
//   （derive/default/decide）恒合法。除 NA 外代码零枚举字面量 —— 其余词汇全部
//   自文件流入，机制语言无关。
//   NOTE: engine.run({ userInput }) — run() registers each top-level key of
//   its argument as a fact, hence the braces.
import { Engine } from 'json-rules-engine'
// ═════════ 1. 规则展开：reduced 规则文件 + input 递归 co-walk → 节点表 ═════════
// reduced 文件只写聚合指标（name/default/derive），可经 indicators[] 递归嵌套
// 同形状子聚合。每个聚合节点的 sources 按输入子节点分三类混用：
//   - 直属叶子 → {path: …<key>.signal}
//   - 未列名子组 → {path: …<key>, group: true}（整子树展平）
//   - 已列名子聚合 → {indicator, default}（派生票，各投一票；输入缺失仍投 default）
// 无已列名子聚合的节点保持整树展平（与不嵌套时行为等价）。
// 三文件契约：叶子枚举查 signal-type.json（input 叶子内嵌 type）；计票键逐节点
// 计算 = 票源枚举并集（叶子 = 自身枚举；已列名子聚合 = derive∪default）。加载期
// fail-fast（均 throw、报错含指标名）：叶子缺 type / type 不在表内 / signal ∉
// 枚举；derive/default/decide 引用 ∉ 所在节点计票键（NA 引用恒合法；计票键为
// 空 = 子树整体缺席时改对照全枚举并集，空枚举子源亦把全枚举并集并入父键——半填
// 表单下 top 引用不误炸；缺席子树运行时仍只投 default）。default 必填——除 NA
// 弃权词外机制层零枚举字面量，全部词汇自文件流入。
// priority 按深度自动分层 depth×100（条目可手动覆盖）：引擎按 priority 桶高→低
// 串行求值，故每条 parent→child 边都要求 child.priority > parent.priority，
// 违反即 throw（含节点名）；另校验名字全局唯一（fact key 会互相覆盖）与禁含
// '.'（会插进 JSON path 被误解析）。
// 叶子判定的唯一定义点（展开期 co-walk 与运行期 flattenSignals 共用）：
// 带字符串 signal 的对象
const isLeaf = v => v && typeof v === 'object' && typeof v.signal === 'string'
export function expandRules(reduced, userInput, signalTypes) {
  if (!(signalTypes instanceof Map))      // signal-type.json parse 数组 → Map（runEngine / cli 直传 parse 结果）
    signalTypes = new Map(signalTypes.map(e => [e.type, e.signals]))
  const nodes = []
  const seen = new Set()
  const topPriority = reduced.top.priority ?? 1
  const childInputs = node => node && typeof node === 'object' && !isLeaf(node) ? node : {}
  // 叶子校验 + 枚举查询；三查均 throw 且报错含指标名
  const leafEnum = (leaf, name) => {
    if (!leaf || typeof leaf !== 'object' || !('type' in leaf))
      throw new Error(`expandRules: leaf "${name}" is missing "type"`)
    const signals = signalTypes.get(leaf.type)
    if (!signals)
      throw new Error(`expandRules: leaf "${name}" has unknown type ${JSON.stringify(leaf.type)}`)
    if (!signals.includes(leaf.signal))
      throw new Error(`expandRules: leaf "${name}" signal ${JSON.stringify(leaf.signal)} is not in the type ${leaf.type} enumeration ${JSON.stringify(signals)}`)
    return signals.filter(s => s !== NA)            // 校验对照原枚举（NA 叶子合法）；并集贡献剥 NA
  }
  // 整子树叶子枚举并集（沿途校验子树内每个叶子）
  const subtreeUnion = (node, name, out = new Set()) => {
    if (!node || typeof node !== 'object') return out
    if (isLeaf(node)) { for (const s of leafEnum(node, name)) out.add(s); return out }
    for (const [k, v] of Object.entries(node)) subtreeUnion(v, `${name}.${k}`, out)
    return out
  }
  // NA = 弃权（不适用，#86）：永不入任何计票键（votesOf 与所有枚举并集均剥除），
  // 但作为引用（derive/default/decide）恒合法——S&R `default: NA` 这类弃权默认
  // 必须能通过装载校验并继续生成。这是机制层唯一硬编码枚举字面量。
  const NA = 'NA'
  const votesOf = node => new Set([...node.derive.map(d => d.signal), node.default].filter(s => s !== NA))  // 已列名子聚合可投票域 = derive∪default（剥 NA）
  const universe = new Set([...signalTypes.values()].flat().filter(s => s !== NA))  // 声明票域 = 全类型枚举并集剥 NA（子树缺席、计票键为空时的校验依据）
  // 空枚举子源 → 父键改并入全枚举并集（宽门延伸，#86）：键在而无票的直填行/
  // 空子组（映射层 {} 形态）在校验期可投任何已声明词，父键不得因它缺席而漏词
  // ——半填表单下 top.decide 引用方向词不再误炸；运行期空子源仍一票不投。
  const addWords = (union, words) => {
    if (!words.length) { for (const s of universe) union.add(s); return }
    for (const s of words) union.add(s)
  }
  const assertInTally = (name, tally, ref) => {       // 引用 ∉ 计票键 → throw（含指标名）；NA 引用恒合法；空键节点改对照全枚举并集——
    if (ref === NA) return                           // 弃权词可被任何 derive/default/decide 引用
    const absent = tally.size === 0                  // 缺席子树的 derive∪default 仍并入父键，未校验引用不得由此洗白
    const domain = absent ? universe : tally
    if (domain.has(ref)) return
    const inWhat = absent
      ? `the union of type enumerations ${JSON.stringify([...universe])} (tally key empty, subtree absent)`
      : `its tally key ${JSON.stringify([...tally])}`
    throw new Error(`expandRules: "${name}" references ${JSON.stringify(ref)} which is not in ${inWhat}`)
  }
  function buildNode(rule, path, depth, inputNode) {
    if (rule.name.includes('.')) throw new Error(`expandRules: indicator name "${rule.name}" must not contain '.'`)
    if (seen.has(rule.name)) throw new Error(`expandRules: duplicate indicator name "${rule.name}"`)
    seen.add(rule.name)
    const priority = rule.priority ?? depth * 100
    if (!Number.isInteger(priority) || priority < 1)
      throw new Error(`expandRules: priority of "${rule.name}" must be an integer >= 1 (got ${priority})`)
    if (typeof rule.default !== 'string' || !rule.default)
      throw new Error(`expandRules: aggregate "${rule.name}" is missing "default"`)
    const named = (rule.indicators || []).map(r => {      // default 必填（零枚举字面量，无内置回退值）
      if (typeof r.default !== 'string' || !r.default)
        throw new Error(`expandRules: sub-aggregate "${r.name}" is missing "default"`)
      return r
    })
    if (named.length && isLeaf(inputNode))
      throw new Error(`expandRules: "${rule.name}" declares nested indicators but input at ${path} is a leaf`)
    const inputs = childInputs(inputNode)
    const children = named.map(r => buildNode(r, `${path}.${r.name}`, depth + 1, inputs[r.name]))
    const childByName = new Map(children.map(c => [c.name, c]))
    let sources, tally
    if (!named.length) {
      sources = [{ path, group: true }]              // 整树展平；输入缺席 → 空计票键（只投 default）
      tally = subtreeUnion(inputNode, rule.name)
    } else {
      sources = []
      const union = new Set()
      for (const [k, v] of Object.entries(inputs)) {
        const child = childByName.get(k)
        if (child) {
          if (isLeaf(v)) throw new Error(`expandRules: "${k}" is declared a sub-aggregate but input at ${path}.${k} is a leaf`)
          sources.push({ indicator: k, default: child.default })
          for (const s of votesOf(child)) union.add(s)  // 子聚合一票：票域 = derive∪default
        }
        else if (isLeaf(v)) {
          sources.push({ path: `${path}.${k}.signal` })
          addWords(union, leafEnum(v, k))
        }
        else {
          sources.push({ path: `${path}.${k}`, group: true })
          addWords(union, [...subtreeUnion(v, k)])
        }
      }
      for (const child of children) if (!(child.name in inputs)) {  // 输入缺席的子聚合仍投一票 default
        sources.push({ indicator: child.name, default: child.default })
        for (const s of votesOf(child)) union.add(s)
      }
      tally = union
    }
    for (const d of rule.derive) {                  // 校验无条件：空键节点在 assertInTally 内改对照全枚举并集
      assertInTally(rule.name, tally, d.signal)     // 派生票 ∈ 子源并集（同 ADR 0001）
      if (d.when) for (const w of d.when) assertInTally(rule.name, tally, w.signal)
    }
    assertInTally(rule.name, tally, rule.default)
    const node = { name: rule.name, path, depth, type: 'aggregate', priority,
      default: rule.default, derive: rule.derive, tally: [...tally], sources,
      children: named.map(r => r.name) }
    nodes.push(node)
    for (const child of children)
      if (child.priority <= priority)
        throw new Error(`expandRules: priority of "${child.name}" (${child.priority}) must be greater than parent "${rule.name}" (${priority})`)
    return node
  }
  const aggregates = reduced.indicators.map(ind => {
    const node = buildNode(ind, `$.signals.${ind.name}`, 1, userInput.signals[ind.name])
    if (node.priority <= topPriority)
      throw new Error(`expandRules: priority of "${ind.name}" (${node.priority}) must be greater than top.priority (${topPriority})`)
    return node
  })
  const aggregateNames = new Set(reduced.indicators.map(ind => ind.name))
  const directs = Object.entries(userInput.signals)
    .filter(([name]) => !aggregateNames.has(name))
    .map(([name, v]) => ({ name, type: 'direct', signalType: isLeaf(v) ? v.type : undefined,
      signals: [...(isLeaf(v) ? leafEnum(v, name) : subtreeUnion(v, name))],
      path: `$.signals.${name}.signal` }))
  if (typeof reduced.top.default !== 'string' || !reduced.top.default)
    throw new Error('expandRules: top is missing "default"')
  const topTally = new Set()
  for (const d of directs) addWords(topTally, d.signals)
  for (const a of aggregates) addWords(topTally, [...votesOf(a)])
  for (const [i, dec] of reduced.top.decide.entries()) {  // 派发动作本身也 ∈ 顶层计票键（#28），报错定位到条目
    assertInTally(`top.decide[${i}]`, topTally, dec.signal)
    for (const w of dec.when) assertInTally('top', topTally, w.signal)
  }
  assertInTally('top', topTally, reduced.top.default)
  return {
    directs,
    nodes,
    top: {
      priority: topPriority,
      default: reduced.top.default,
      tally: [...topTally],
      decide: reduced.top.decide,
      sources: [
        ...directs.map(d => ({ path: d.path })),
        ...aggregates.map(a => ({ indicator: a.name, default: a.default })),
      ],
    },
  }
}
// ═════════ 2. 固定件 A：signal-tally fact（解析 + 计数，返回 tally 对象）═════════
function flattenSignals(node, out = []) {          // 递归展平任意嵌套的子指标组
  if (!node || typeof node !== 'object') return out
  if (isLeaf(node)) { out.push(node.signal); return out }
  for (const v of Object.values(node)) flattenSignals(v, out)
  return out
}
export function registerTallyFact(engine) {
  engine.addFact('signal-tally', async (params, almanac) => {
    const tally = {}
    for (const k of params.all) tally[k] = 0       // ★ 先置零：防 path 取到 undefined（all = 该节点计票键）
    const batches = await Promise.all(params.sources.map(async src => {
      if (src.indicator) {                         // 引用派生 fact
        try { return [await almanac.factValue(`${src.indicator}-signal`)] }
        catch { return [src.default] }             // 派生规则全未命中 → 兜底（展开期已必填）
      }
      const v = await almanac.factValue('userInput', null, src.path)
      return src.group ? flattenSignals(v) : [v]   // group: 整组子指标 → 递归展平
    }))
    for (const s of batches.flat()) {
      if (tally[s] === undefined) tally[s] = 0     // 未知信号也不丢
      tally[s] += 1
    }
    return tally                                   // 例：{ 多: 2, 空: 0, 等待: 1 }
  }, { cache: true })                              // 同 params 只算一次
}
// ═════════ 3. 固定件 B：全局 success 处理器（派生结果写回 almanac）═════════
export function registerSuccessHandler(engine) {
  engine.on('success', (event, almanac) => {
    if (event.type === 'derived') {
      almanac.addFact(`${event.params.indicator}-signal`, event.params.signal)
    }
  })
}
// ═════════ 4. 装载器：节点表 → 规则（一次性，通用）═════════
export function buildRules(engine, cfg) {
  // 计票条件的唯一构造点（derive 与 top.decide 同构）：某信号计数 vs 阈值
  const tallyCondition = (sources, all) => w => ({
    fact: 'signal-tally',
    params: { sources, all },                     // 计票键逐节点：票源枚举并集；同一 sources 引用 → 同组条件共享缓存
    path: `$.${w.signal}`,                        // ★ 从 tally 对象取该信号计数
    operator: w.operator,
    value: w.value,
  })
  // 聚合节点（任意深度）的派生规则：priority = 节点 priority，越深越先跑
  for (const node of cfg.nodes) {
    const condition = tallyCondition(node.sources, node.tally)
    for (const d of node.derive) {
      engine.addRule({
        name: `${node.name}-derive-${d.signal}`,
        priority: node.priority,
        conditions: { all: (d.when || [d]).map(condition) },  // when: 多条件 AND（同 top.decide）；缺省 = 单条件 {operator, value}
        event: { type: 'derived', params: { indicator: node.name, signal: d.signal } },
      })
    }
  }
  // 根（top）的决策规则：priority = top.priority，最后跑
  const topCondition = tallyCondition(cfg.top.sources, cfg.top.tally)
  for (const dec of cfg.top.decide) {
    engine.addRule({
      name: `top-${dec.signal}`,
      priority: cfg.top.priority,
      conditions: { all: dec.when.map(topCondition) },
      event: { type: 'trade', params: { action: dec.signal } },
    })
  }
}
// ═════════ 5. 运行 + 嵌套镜像输出 ═══════
export const defaultInput = {                         // 零参运行的内置示例输入（argv[2] 缺省时）
  signals: {
    macd: { signal: '多', type: 2 },
    rsi:  { signal: '空', type: 2 },
    boll: {
      upper: { signal: '临界点提醒', type: 3 },
      mid:   { signal: '多', type: 2 },
      lower: { signal: '多', type: 2 },
    },
    vol: {
      obv: { signal: '多', type: 2 },
      vr:  { signal: '多', type: 2 },
      mfi: { signal: '等待', type: 5 },              // 过滤型：投不出方向票
    },
  },
}
// 对已展开节点表：装载 → 运行 → 渲染嵌套镜像树。cli.js 在 expand 与此之间插入
// rules-expanded.json debug dump；UI 集成（后续 issue）直接调下方 runEngine。
export async function runExpanded(config, userInput) {
  const engine = new Engine()
  registerTallyFact(engine)
  registerSuccessHandler(engine)
  buildRules(engine, config)
  const { events, almanac } = await engine.run({ userInput })   // ← run() 按顶层 key 注册 fact，须带花括号
  // 嵌套镜像：direct 仍是标量；聚合 → 无子节点标量，有子节点
  // {signal: 票, <已列名子节点>: 递归}（未声明嵌套的配置输出与两层版逐字节相同）。
  // #99：聚合子树无已填叶子（无输入）→ 该聚合树值空白（undefined，JSON 省略键，
  // 同未填 direct 行的既有形态）；有输入而未派生才回落 default。纯展示取值规则：
  // 无输入子聚合运行时仍投 default 票，决策面（tally/overall）不变。
  const byName = new Map(config.nodes.map(n => [n.name, n]))
  async function render(node) {
    if (!flattenSignals(await almanac.factValue('userInput', null, node.path)).length) return undefined
    let signal
    try { signal = await almanac.factValue(`${node.name}-signal`) }
    catch { signal = node.default }              // 未派生 → 默认值（构造时已必填）
    if (!node.children.length) return signal
    const out = { signal }
    for (const c of node.children) out[c] = await render(byName.get(c))
    return out
  }
  const tree = {}
  for (const d of config.directs) tree[d.name] = await almanac.factValue('userInput', null, d.path)
  for (const node of config.nodes) if (node.depth === 1) tree[node.name] = await render(node)
  const trade = events.find(e => e.type === 'trade')
  tree.overall = trade ? trade.params.action : config.top.default
  return { tree, events, overall: tree.overall }
}
// 一体入口：三件套（ADR 0002）expand → 运行 → {tree, events, overall}；signalTypes
// 直传 signal-type.json parse 出的数组（expandRules 内自转换）。
export async function runEngine(userInput, reduced, signalTypes) {
  return runExpanded(expandRules(reduced, userInput, signalTypes), userInput)
}
