// cli-form.test.js — #91 CLI 契约：
//   T1 等价：现场三件套（src/generated formData/rules/signal-type，富形状）
//   满填后经真实子进程跑 cli-form.js，stdout 树必须与进程内同链
//   runEngine(toFacts + toEngineSignalType) 的 tree 深等 —— cli-form 只是
//   薄壳，不得引入任何额外行为。
//   T2 缺参：零参 → stderr 一行 usage + exit 1。
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import { runEngine } from './engine/index.js'
import { toEngineSignalType } from './engine/signal-type-adapter.js'
import { toFacts } from './to-facts.js'
import formData from './generated/formData.json'
import generatedRules from './generated/rules.json'
import richSignalType from './generated/signal-type.json'

const run = promisify(execFile)
const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url))

// 满填（同 gen-coverage 满填约定，#91 就地重实现 ~10 行，helper 未导出）：
// 每个叶子行（无 children）signal = 自身 type 的第一个非 NA 词；词源
// signal-type.json（string 与 {word, class} 混用合法，取 word）。组行不动。
function fillFirstNonNA(rows, wordsByType) {
  for (const row of rows) {
    if (row.children) fillFirstNonNA(row.children, wordsByType)
    else row.signal = wordsByType.get(row.type).find(w => w !== 'NA')
  }
}

// T1 子进程与进程内锁步：同 filled formData、同 rules、同富形状 signal-type，
// 两条路径产出同一棵嵌套镜像树（toStrictEqual 含 overall）。
test('T1 现场三件套满填：cli-form 子进程 stdout = 进程内 runEngine 链的 tree', async () => {
  const wordsByType = new Map(
    richSignalType.map(t => [t.type, t.signals.map(w => (typeof w === 'string' ? w : w.word))])
  )
  const filled = structuredClone(formData)
  fillFirstNonNA(filled.indicators, wordsByType)

  const expected = await runEngine(
    toFacts(filled),
    generatedRules,
    toEngineSignalType(richSignalType)
  )

  const tmp = mkdtempSync(join(tmpdir(), 'cliform91-'))
  try {
    const tmpFilled = join(tmp, 'formData.json')
    writeFileSync(tmpFilled, JSON.stringify(filled, null, 2) + '\n')
    const { stdout } = await run(
      process.execPath,
      ['src/cli-form.js', tmpFilled, 'src/generated/rules.json', 'src/generated/signal-type.json'],
      { cwd: dir('..') }
    )
    expect(JSON.parse(stdout)).toStrictEqual(expected.tree)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

// T2 缺参：零参 exit 1，stderr 带 usage 行。
test('T2 缺参：零参 → usage + exit 1', async () => {
  await expect(run(process.execPath, ['src/cli-form.js'], { cwd: dir('..') }))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('usage') })
})
