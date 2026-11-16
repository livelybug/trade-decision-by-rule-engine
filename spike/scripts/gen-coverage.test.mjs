// gen-coverage.test.mjs — issue #85 red-test catalog R3 (regression net,
// cases #6–#11) + R5 (engine CLI acceptance, case #19):
//   R3: each of the six yaml sources (live + 1-flat/2-nested/3-sub +
//   e2e 3/4-level) generates in-process through buildArtifacts; signal-type
//   is adapted from the UI {word, class} shape back to the engine
//   string-array shape, paired with a fully-filled synthetic input (every
//   leaf = the first non-NA word of its type); expandRules must not throw —
//   once the coverage invariant (producible ⊇ leaf-word union, NA excluded)
//   holds, the engine's startup tally-key validation cannot fire by
//   construction.
//   R5: the fixed 3-sub-aggregates runs through the real cli.js child
//   process (issue #85's manual red repro, committed); the nested
//   sub-aggregate 形态 resolves as ONE derived vote (not flattened leaves).
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { buildArtifacts } from './gen-ui-schemas.mjs'
import { expandRules } from '../src/engine/index.js'

const run = promisify(execFile)
const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url))

// Red-test catalog row order (#6 1-flat, #7 2-nested, #8 3-sub, #9 live,
// #10/#11 e2e)
const SOURCES = [
  ['1-flat', './config/1-flat'],
  ['2-nested', './config/2-nested'],
  ['3-sub-aggregates', './config/3-sub-aggregates'],
  ['live', '../../docs/FRD/sample-data'],
  ['e2e/3-level', './e2e/3-level'],
  ['e2e/4-level', './e2e/4-level'],
]

// Generate the four yamls in-process (same buildArtifacts path as
// gen:ui-schemas).
function artifactsOf(sourceDir) {
  const readYaml = (file) => load(readFileSync(join(sourceDir, file), 'utf8'))
  return buildArtifacts(
    readYaml('indicator.yaml'),
    readYaml('signal-type.yaml'),
    readYaml('rules.yaml'),
    readYaml('color.yaml')
  )
}

// Adapt signal-type from the UI shape [{type, signals: [{word, class}]}] back
// to the engine shape [{type, signals: [words]}] (same shape as the
// signal-type.json of the cli.js trio).
const engineSignalTypes = (signalType) =>
  signalType.map((t) => ({ type: t.type, signals: t.signals.map((w) => w.word) }))

// Fully-filled input: recurse the formData row tree; leaf = the first non-NA
// word of its type, aggregate = a nested object keyed by child names; a leaf
// type with no non-NA word throws (should not happen).
function filledSignals(rows, wordsByType) {
  const out = {}
  for (const row of rows) {
    if (row.children) {
      out[row.name] = filledSignals(row.children, wordsByType)
    } else {
      const word = wordsByType.get(row.type).find((w) => w !== 'NA')
      if (!word) throw new Error(`leaf "${row.name}" (type ${row.type}) has no non-NA word`)
      out[row.name] = { signal: word, type: row.type }
    }
  }
  return out
}

test.each(SOURCES)('R3 %s: generated rules.json + fully-filled input expand without throw', (name, rel) => {
  const artifacts = artifactsOf(dir(rel))
  const signalTypes = engineSignalTypes(artifacts.signalType)
  const wordsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  const input = { signals: filledSignals(artifacts.formData.indicators, wordsByType) }
  expect(() => expandRules(artifacts.rules, input, signalTypes)).not.toThrow()
})

// Tree arithmetic (single-branch fire after the #85 fix): 波段 tally 空=1
// (动能), 临界点提醒=1 (形态's derived vote) → the 多/空 derives (≥2) fail,
// the new 临界点提醒 derive (≥1) fires → 波段 = 临界点提醒; top tally 多=1
// (趋势), 临界点提醒=1 (波段's derived vote) → the 多/空 branches (≥2) fail
// and the new 临界点提醒 branch [≥1, 多<2, 空<2] fires alone → overall =
// 临界点提醒 (red-test catalog #19 says 等待, which contradicts this
// arithmetic; the assertion takes the observed value).
test('R5 3-sub-aggregates: cli.js resolves 形态 as one derived vote', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gen85-'))
  try {
    const artifacts = artifactsOf(dir('./config/3-sub-aggregates'))
    writeFileSync(join(tmp, 'rules.json'), JSON.stringify(artifacts.rules, null, 2) + '\n')
    // input and signal-type verbatim from issue #85's manual red repro
    writeFileSync(
      join(tmp, 'input.json'),
      JSON.stringify(
        {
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
        },
        null,
        2
      ) + '\n'
    )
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
        dir('../src/engine/cli.js'),
        join(tmp, 'input.json'),
        join(tmp, 'rules.json'),
        join(tmp, 'signal-type.json'),
      ],
      { cwd: dir('..') }
    )
    const tree = JSON.parse(stdout)
    expect(tree.趋势).toBe('多')
    // 波段 aggregate: its own derived vote 临界点提醒; 形态 is ONE derived
    // vote (a scalar), not the flattened 临界位/过滤 leaves
    expect(tree.波段.signal).toBe('临界点提醒')
    expect(tree.波段.形态).toBe('临界点提醒')
    expect(tree.overall).toBe('临界点提醒')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
