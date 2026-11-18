// cli-form.js — #91 表单链 CLI 薄壳（机制全在 engine/index.js 与映射层）：
//   node cli-form.js <formData.json> <rules.json> <signal-type.json>（三参必填）
// 输入：formData 表单树（原始行树，经 toFacts → 引擎事实）+ reduced rules +
// signal-type.json（富形状 [{type, signals: (string|{word,class})[]}] 均合法，
// 经 toEngineSignalType 取 word，纯字符串文件即无操作）。进程内组合
// runEngine(toFacts(…), rules, toEngineSignalType(…))，stdout = 嵌套镜像树。
// 缺任一参数 → stderr 一行 usage + exit 1；无 debug dump、无缺省路径（那是
// cli.js 的行为，这里三参一律显式）。
import fs from 'node:fs'
import { runEngine } from './engine/index.js'
import { toEngineSignalType } from './engine/signal-type-adapter.js'
import { toFacts } from './to-facts.js'

if (process.argv.length < 5) {
  console.error('usage: node cli-form.js <formData.json> <rules.json> <signal-type.json>')
  process.exit(1)
}
const facts = toFacts(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')))
const rules = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
const signalTypes = toEngineSignalType(JSON.parse(fs.readFileSync(process.argv[4], 'utf8')))
const { tree } = await runEngine(facts, rules, signalTypes)
console.log(JSON.stringify(tree, null, 2))
