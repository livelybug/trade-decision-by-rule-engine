// e2e.mjs — #91 无 UI 端到端 runner：一个配置集一条命令跑完整链
//   gen（colors + ui-schemas 全链）→ 满填 formData → cli-form（toFacts → runEngine）。
// `npm run e2e -- <setDir>`（spike/ 下运行，如 scripts/config/2-nested）。
// Inputs: argv[2] = 必填 setDir（相对 CWD）；outDir = <setDir>/out。
// 成功: exit 0，out/ 里五个 gen JSON + 满填后的 formData.json + result.json（=
// cli-form stdout 的树，同时打印）。无内容断言——是工作流 runner 不是测试。
// Failure: 缺参 → stderr 一行 usage + exit 1；子步骤失败 → 透传其退出码。
// gen 的副作用（重写的 color.yaml、新 color.backup.json）按设计留在盘上，不回滚。
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')

if (process.argv.length < 3) {
  console.error('usage: npm run e2e -- <setDir>')
  process.exit(1)
}
const outDir = join(process.argv[2], 'out')

// 1) gen 全链（npm run gen -- <setDir> <outDir>，含 colors + ui-schemas）。
const gen = spawnSync('npm', ['run', 'gen', '--', process.argv[2], outDir], {
  stdio: 'inherit',
})
if (gen.status !== 0) process.exit(gen.status ?? 1)

// 2) 满填：叶子行 signal = 其类型的第一个非 "NA" 词（#86 NA 不投票；规则同
// gen-coverage.test.mjs 的满填约定，就地写回——out/ 可再生）。聚合行不动。
// signal-type.json 两种形状均合法：signals 为 string[] 或 {word,class}[]。
const formData = JSON.parse(fs.readFileSync(join(outDir, 'formData.json'), 'utf8'))
const wordsByType = new Map(
  JSON.parse(fs.readFileSync(join(outDir, 'signal-type.json'), 'utf8')).map((t) => [
    t.type,
    t.signals.map((w) => (typeof w === 'string' ? w : w.word)),
  ])
)
const fill = (rows) => {
  for (const row of rows) {
    if (row.children) fill(row.children)
    else {
      const word = wordsByType.get(row.type)?.find((w) => w !== 'NA')
      if (!word) throw new Error(`leaf "${row.name}" (type ${row.type}) has no non-NA word`)
      row.signal = word
    }
  }
}
fill(formData.indicators)
fs.writeFileSync(join(outDir, 'formData.json'), JSON.stringify(formData, null, 2) + '\n')

// 3) cli-form 子进程跑引擎；stdout 树存 result.json 并原样打印（stderr 直通）。
const run = spawnSync(
  process.execPath,
  [
    join(root, 'src/cli-form.js'),
    join(outDir, 'formData.json'),
    join(outDir, 'rules.json'),
    join(outDir, 'signal-type.json'),
  ],
  { stdio: ['inherit', 'pipe', 'inherit'] }
)
if (run.status !== 0) process.exit(run.status ?? 1)
fs.writeFileSync(join(outDir, 'result.json'), run.stdout)
process.stdout.write(run.stdout)
