// cli.js — 引擎的命令行入口（#38 自 tests/rule-verify/trade-fixed.js 的 main()
// 移植为薄壳，机制全在 index.js）：
//   node cli.js [input.json] [rules.json] [signal-type.json]   （三参均可选）
//   - argv[2]: input JSON（缺省 = defaultInput 内置示例）；每个叶子内嵌信号
//     类型：{ "signal": "多", "type": 2 } —— type N 查 signal-type.json 对应枚举
//   - argv[3]: reduced rules JSON（缺省 = 旁边 default/rules.json）
//   - argv[4]: signal-type JSON（缺省 = ../../config/out/signal-type.json，经旁边
//     signal-type-adapter.js 转为 engine 字符串形状，#80）
// stdout（嵌套镜像树）与旧 trade-fixed.js 逐字节相同；展开节点表仍每次运行
// dump 到旁边 rules-expanded.json（gitignored，debug 用）。路径相对当前目录解析。
import fs from 'node:fs'
import { defaultInput, expandRules, runExpanded } from './index.js'
import { toEngineSignalType } from './signal-type-adapter.js'

const userInput = process.argv[2]
  ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  : defaultInput
const reduced = JSON.parse(fs.readFileSync(process.argv[3] || new URL('default/rules.json', import.meta.url), 'utf8'))
const signalTypes = process.argv[4]
  ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8'))
  : toEngineSignalType(JSON.parse(fs.readFileSync(new URL('../../config/out/signal-type.json', import.meta.url), 'utf8')))
const config = expandRules(reduced, userInput, signalTypes)
fs.writeFileSync(new URL('rules-expanded.json', import.meta.url), JSON.stringify(config, null, 2))  // debug
const { tree } = await runExpanded(config, userInput)
console.log(JSON.stringify(tree, null, 2))
