// mapper-acceptance.test.js — issue #80 acceptance (red tests):
//   T1: the live trio (src/generated formData/rules/signal-type) starts the
//   engine through the mapper pair toFacts + toEngineSignalType — the rich
//   {word, class} signal-type shape must not reach expandRules (today it
//   throws there on the S&R derive references).
//   T2: 3-sub-aggregates lockstep — the mapper path (formData rows filled by
//   name → toFacts + adapter → runEngine) and the CLI path (real cli.js child
//   process, issue #85's R5 repro input verbatim, all three args explicit)
//   must produce the identical nested-mirror tree; 形态 resolves as ONE
//   derived vote (a scalar), not flattened leaves.
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { buildArtifacts } from '../scripts/gen-ui-schemas.mjs'
import { runEngine } from './engine/index.js'
import { toEngineSignalType } from './engine/signal-type-adapter.js'
import { toFacts } from './to-facts.js'
import initialFormData from './generated/formData.json'
import generatedRules from './generated/rules.json'
import richSignalType from './generated/signal-type.json'

const run = promisify(execFile)
const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url))

// T1 现场三件套启动验收：初始 formData（全部未录入）+ generated/rules.json +
// 富形状 signal-type.json（[{type, signals: [{word, class}]}]）。经映射对
// （toFacts + toEngineSignalType）后引擎可启动并给出综合结论；今天富对象
// 直达 expandRules，在 S&R 的 derive 引用校验处 throw。
test('T1 现场三件套：初始表单经 toFacts + toEngineSignalType 后引擎可启动', async () => {
  const outcome = runEngine(
    toFacts(initialFormData),
    generatedRules,
    toEngineSignalType(richSignalType)
  )
  await expect(outcome).resolves.toHaveProperty('tree')
  await expect(outcome).resolves.toHaveProperty('overall')
})

// #85 R5 的手工复现输入（逐字）：叶子 {signal, type}；T2 的两条路径都以它为锚。
const REPRO_INPUT = {
  signals: {
    趋势: { signal: '多', type: 2 },
    波段: {
      动能: { signal: '空', type: 2 },
      形态: {
        临界位: { signal: '临界点提醒', type: 3 },
        过滤: { signal: '等待', type: 5 },
      },
    },
  },
}

// formData 行树按叶子名填 signal（组行递归）；行自带 type，填充后与 R5 复现
// 输入的叶子逐字段同形（{signal, type}）。
function fillByName(rows, signalOf) {
  for (const row of rows) {
    if (row.children) fillByName(row.children, signalOf)
    else row.signal = signalOf[row.name]
  }
}

// T2 嵌套锁步：同 yamls、同输入语义 —— 映射路径与 CLI 路径产出同一棵嵌套镜像
// 树（toStrictEqual 覆含 overall，即 形态 的一张派生票直通顶层）。
test('T2 3-sub-aggregates：映射路径与 CLI 锁步，形态为一张派生票', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'mapper80-'))
  try {
    // 与 gen-coverage.test.mjs 的 artifactsOf 相同：不读 out/（gitignored），
    // 从提交的 yamls 进程内构建四件产物
    const readYaml = (file) =>
      load(readFileSync(dir(`../scripts/config/3-sub-aggregates/${file}`), 'utf8'))
    const artifacts = buildArtifacts(
      readYaml('indicator.yaml'),
      readYaml('signal-type.yaml'),
      readYaml('rules.yaml'),
      readYaml('color.yaml')
    )

    // 映射路径：formData 行（趋势 / 波段{动能, 形态{临界位, 过滤}} 三层）按名
    // 填 signal（与 R5 复现完全一致：趋势=多, 动能=空, 临界位=临界点提醒,
    // 过滤=等待），走 toFacts + 适配器 + runEngine
    const rows = structuredClone(artifacts.formData.indicators)
    fillByName(rows, { 趋势: '多', 动能: '空', 临界位: '临界点提醒', 过滤: '等待' })
    const { tree: treeA } = await runEngine(
      toFacts({ indicators: rows }),
      artifacts.rules,
      toEngineSignalType(artifacts.signalType)
    )

    // CLI 路径：真实 cli.js 子进程，三参显式；input 与 signal-type 逐字取自 R5
    writeFileSync(join(tmp, 'rules.json'), JSON.stringify(artifacts.rules, null, 2) + '\n')
    writeFileSync(join(tmp, 'input.json'), JSON.stringify(REPRO_INPUT, null, 2) + '\n')
    writeFileSync(
      join(tmp, 'signal-type.json'),
      JSON.stringify(
        [
          { type: 1, signals: [] },
          { type: 2, signals: ['多', '空', 'NA'] },
          { type: 3, signals: ['临界点提醒', 'NA'] },
          { type: 5, signals: ['NA', '等待'] },
        ],
        null,
        2
      ) + '\n'
    )
    const { stdout } = await run(
      process.execPath,
      [
        dir('./engine/cli.js'),
        join(tmp, 'input.json'),
        join(tmp, 'rules.json'),
        join(tmp, 'signal-type.json'),
      ],
      { cwd: dir('..') }
    )
    const treeB = JSON.parse(stdout)

    // 锁步：整棵树逐字段一致（含 overall）
    expect(treeA).toStrictEqual(treeB)
    // 点检：波段.形态 是一张派生票（标量），不是展平的 临界位/过滤 叶子
    expect(typeof treeA.波段.形态).toBe('string')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
