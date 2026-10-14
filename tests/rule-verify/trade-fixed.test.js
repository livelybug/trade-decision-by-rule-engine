// trade-fixed.test.js — #30 内部清理的行为锚点：先于清理落地，清理后必须原样通过。
// 四层钉住（对应清理的三处 seam + 端到端）：
//   1. expandRules(默认三件套) ≡ rules-expanded-snapshot.json —— 节点表/计票键/
//      sources 逐字段（叶子判定 subtreeUnion/isLeaf 的行为面）
//   2. buildRules 装载后 engine.rules 快照 ≡ rules-engine-snapshot.json —— derive
//      与 top.decide 的条件构造（fact/params/path/operator/value 逐字段）
//   3. 计票键引用断言：引用 ∉ 键 → throw 含指标名（复用 failed-config #27/#28
//      夹具）；空键（子树缺席）→ 改对照全枚举并集，宽门放行不 throw
//   4. 子进程端到端：零参 / "" rules.json signal-type.json 两种运行 stdout 逐字节
//      = README 期望输出
// 快照有意变更时的再生成（在 tests/ 下；两份快照均锚定零参默认三件套，与
// rules-expanded.json 那份每次运行被覆写的 debug dump 无关）：
//   node -e 'const{Engine}=require("json-rules-engine");const{expandRules,buildRules,
//   defaultInput}=require("./rule-verify/trade-fixed.js");const fs=require("fs");
//   const st=new Map(JSON.parse(fs.readFileSync("rule-verify/signal-type.json","utf8"))
//   .map(e=>[e.type,e.signals]));
//   const cfg=expandRules(JSON.parse(fs.readFileSync("rule-verify/rules.json","utf8")),
//   defaultInput,st);
//   fs.writeFileSync("rule-verify/rules-expanded-snapshot.json",JSON.stringify(cfg,null,2)+"\n");
//   const e=new Engine();buildRules(e,cfg);
//   fs.writeFileSync("rule-verify/rules-engine-snapshot.json",
//   JSON.stringify(e.rules.map(r=>r.toJSON(false)),null,2)+"\n")'
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { Engine } = require('json-rules-engine')
const { expandRules, buildRules, defaultInput } = require('./trade-fixed.js')

const read = rel => JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'))
const signalTypes = new Map(read('signal-type.json').map(e => [e.type, e.signals]))
const expandDefault = () => expandRules(read('rules.json'), defaultInput, signalTypes)
const fixture = rel => read(path.join('../failed-config', rel))

test('expandRules：默认三件套节点表 ≡ rules-expanded-snapshot.json（计票键/sources 行为锚）', () => {
  assert.deepStrictEqual(expandDefault(), read('rules-expanded-snapshot.json'))
})

test('buildRules：装载后规则形状 ≡ rules-engine-snapshot.json（条件构造行为锚）', () => {
  const engine = new Engine()
  buildRules(engine, expandDefault())
  assert.deepStrictEqual(engine.rules.map(r => r.toJSON(false)), read('rules-engine-snapshot.json'))
})

test('计票键断言：引用 ∉ 所在节点计票键 → throw 且报错含指标名（#27/#28 夹具）', () => {
  assert.throws(() => expandRules(fixture('repro-27/rules-bad.json'), fixture('repro-27/input-full.json'), signalTypes),
    /"vol" references "garbage" which is not in its tally key/)
  assert.throws(() => expandRules(fixture('cross-type/rules-cross-type.json'), fixture('repro-27/input-full.json'), signalTypes),
    /"vol" references "临界点提醒" which is not in its tally key/)
  assert.throws(() => expandRules(fixture('repro-28/rules-bad-decide.json'), fixture('repro-28/input-all-duo.json'), signalTypes),
    /"top\.decide\[0\]" references "满仓梭哈"/)
  assert.throws(() => expandRules(fixture('repro-28/rules-bad-when.json'), fixture('repro-28/input-all-duo.json'), signalTypes),
    /"top" references "满仓梭哈"/)
})

test('计票键断言：空键（子树缺席）→ 宽门放行，不 throw（#27 知情取舍）', () => {
  const cfg = expandRules(fixture('cross-type/rules-cross-type.json'), fixture('repro-27/input-absent.json'), signalTypes)
  assert.deepStrictEqual(cfg.nodes.find(n => n.name === 'vol').tally, [])  // 宽门前提：键确为空
})

const run = promisify(execFile)
test('端到端：零参与带参运行 stdout 逐字节 = 期望输出', async () => {
  const expected = JSON.stringify({
    macd: '多', rsi: '空', boll: '多', vol: '等待', overall: '等待',
  }, null, 2) + '\n'
  const zeroArg = await run(process.execPath, ['trade-fixed.js'], { cwd: __dirname })
  assert.equal(zeroArg.stdout, expected)
  const explicit = await run(process.execPath, ['trade-fixed.js', '', 'rules.json', 'signal-type.json'], { cwd: __dirname })
  assert.equal(explicit.stdout, expected)
})
