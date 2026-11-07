import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { load } from 'js-yaml'
import {
  assignColors,
  formatColorYaml,
  planAssignment,
  runAssignColors,
  toBackup,
} from './assign-colors.mjs'

const SAMPLE_DIR = fileURLToPath(new URL('../../docs/FRD/sample-data/', import.meta.url))

// The canonical color.yaml bytes (issue #39 class table). formatColorYaml must
// reproduce them exactly, so a scripted run never perturbs a settled file.
const CANONICAL = `- class: long
  color: red
  note: 看多，或明确限制做空
  words: [多, 不能空]
- class: short
  color: green
  note: 看空，或明确限制做多
  words: [空, 不能多]
- class: neutral
  color: grey
  note: 无方向含义（不适用/仅提醒），也是兜底
  words: [NA, 临界点提醒]
- class: not-ready
  color: orange
  note: 数据或条件未就绪，暂不给方向
  words: [等待, 未就绪]
`

const signalTypes = load(readFileSync(join(SAMPLE_DIR, 'signal-type.yaml'), 'utf8'))
const colorEntries = load(CANONICAL)

// First-seen union of the shipped signal-type.yaml signals.
const WORDS = ['多', '空', 'NA', '等待', '临界点提醒', '不能空', '不能多', '未就绪']
const ASSIGNMENTS = {
  多: 'long',
  空: 'short',
  NA: 'neutral',
  等待: 'not-ready',
  临界点提醒: 'neutral',
  不能空: 'long',
  不能多: 'short',
  未就绪: 'not-ready',
}

// runAssignColors tests run against temp copies — never the real sample dir
// (which must not grow a color.backup.json here).
const fixtureDirs = []
function fixtureDir({ signalTypeYaml, colorYaml = CANONICAL } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'assign-colors-'))
  fixtureDirs.push(dir)
  writeFileSync(
    join(dir, 'signal-type.yaml'),
    signalTypeYaml ?? readFileSync(join(SAMPLE_DIR, 'signal-type.yaml'), 'utf8')
  )
  writeFileSync(join(dir, 'color.yaml'), colorYaml)
  return dir
}

// The pinned console lines are captured instead of printed.
let logs
beforeEach(() => {
  logs = []
  vi.spyOn(console, 'log').mockImplementation((line) => logs.push(line))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  while (fixtureDirs.length) rmSync(fixtureDirs.pop(), { recursive: true, force: true })
})

const clone = (x) => structuredClone(x)

// The batched prompt buildRubric emits for a todo list (issue #68): the
// color.yaml class/note rubric plus the words as a JSON array, answered by one
// JSON object (word→class).
const rubricFor = (words) =>
  `把交易信号词归入恰好一个类别。\n\n类别（class: 判据）：\n- long: 看多，或明确限制做空\n- short: 看空，或明确限制做多\n- neutral: 无方向含义（不适用/仅提醒），也是兜底\n- not-ready: 数据或条件未就绪，暂不给方向\n\n信号词：${JSON.stringify(words)}\n\n只输出一个 JSON 对象（信号词→类别名），形如 {"信号词": "类别名"}：键与信号词完全一致，值只能取类别名（long/short/neutral/not-ready），不要任何其他文字。`

// A recording fake llm: pushes each asked rubric into `calls`, answers the
// fixed raw text.
const recordingLlm = (calls, answer) => async (rubric) => (calls.push(rubric), answer)

// ── planAssignment ──

test('shipped sample data: all 8 words assigned in first-seen order, no todo, no stale', () => {
  const plan = planAssignment(signalTypes, colorEntries)
  expect(plan.words).toEqual(WORDS)
  expect(plan.assigned).toEqual(ASSIGNMENTS)
  expect(plan.todo).toEqual([])
  expect(plan.stale).toEqual([])
})

test('planAssignment splits todo (current − assigned) from stale (assigned − current)', () => {
  const types = [
    { type: 2, signals: ['多', '新词', 'NA'] },
    { type: 3, signals: ['NA'] },
  ]
  const plan = planAssignment(types, colorEntries)
  expect(plan.words).toEqual(['多', '新词', 'NA'])
  expect(plan.todo).toEqual(['新词'])
  expect(plan.stale).toEqual(['不能空', '空', '不能多', '临界点提醒', '等待', '未就绪'])
})

test('color.yaml validation fails closed: unknown key, duplicate class, duplicate word in one class, word under two classes', () => {
  const extraKey = clone(colorEntries)
  extraKey[0].hue = 'red'
  expect(() => planAssignment(signalTypes, extraKey)).toThrow('unknown key hue for color class long')

  const dupClass = clone(colorEntries)
  dupClass.push({ class: 'long', color: 'red', note: 'x', words: [] })
  expect(() => planAssignment(signalTypes, dupClass)).toThrow('duplicate color class long')

  const dupWordSameClass = clone(colorEntries)
  dupWordSameClass[0].words.push('多')
  expect(() => planAssignment(signalTypes, dupWordSameClass)).toThrow(
    'duplicate word 多 in color class long'
  )

  const dupWord = clone(colorEntries)
  dupWord[1].words.push('多')
  expect(() => planAssignment(signalTypes, dupWord)).toThrow(
    'word 多 appears under classes long and short'
  )
})

test('signal-type validation fails closed: unknown key, missing type, missing/scalar/non-string signals, duplicate word in one type', () => {
  const typoKey = clone(signalTypes)
  typoKey[1] = { type: 2, signal: ['多', '空', 'NA', '等待'] }
  expect(() => planAssignment(typoKey, colorEntries)).toThrow('unknown key signal for signal type 2')

  const missingType = clone(signalTypes)
  delete missingType[1].type
  expect(() => planAssignment(missingType, colorEntries)).toThrow(
    'signal type entry is missing "type"'
  )

  const missingSignals = clone(signalTypes)
  delete missingSignals[1].signals
  expect(() => planAssignment(missingSignals, colorEntries)).toThrow(
    'signals for signal type 2 must be a list'
  )

  const scalarSignals = clone(signalTypes)
  scalarSignals[1].signals = '多'
  expect(() => planAssignment(scalarSignals, colorEntries)).toThrow(
    'signals for signal type 2 must be a list'
  )

  const nonStringSignals = clone(signalTypes)
  nonStringSignals[1].signals = ['多', 2]
  expect(() => planAssignment(nonStringSignals, colorEntries)).toThrow(
    'signals for signal type 2 must contain only strings'
  )

  const dupSignal = clone(signalTypes)
  dupSignal[1].signals.push('多')
  expect(() => planAssignment(dupSignal, colorEntries)).toThrow(
    'duplicate signal word 多 for signal type 2'
  )
})

// ── assignColors (pure, injected fake LLM — no network) ──

test('rubric is built from color.yaml class/note lines; new word appended to its class', async () => {
  const types = [{ type: 2, signals: ['多', '新词'] }]
  const asked = []
  const { entries, words, assignments, todoCount, staleCount } = await assignColors(
    planAssignment(types, colorEntries),
    colorEntries,
    async (rubric) => {
      asked.push(rubric)
      return '{"新词": "neutral"}'
    }
  )
  expect(asked).toEqual([rubricFor(['新词'])])
  // NA/临界点提醒 are stale in this mini fixture, so only the new word
  // remains on neutral.
  expect(entries.find((e) => e.class === 'neutral').words).toEqual(['新词'])
  expect(words).toEqual(['多', '新词'])
  expect(assignments).toEqual({ 多: 'long', 新词: 'neutral' })
  expect(todoCount).toBe(1)
  expect(staleCount).toBe(7)
})

test('all todo words classified in one llm call; prompt and raw answer logged', async () => {
  const types = [{ type: 2, signals: ['多', '新词A', '新词B', '空'] }]
  const calls = []
  const { assignments, todoCount } = await assignColors(
    planAssignment(types, colorEntries),
    colorEntries,
    // Multi-line JSON stays valid after trim() — the answer is parsed, not
    // assumed to be single-line.
    async (rubric) => {
      calls.push(rubric)
      return '{"新词A": "long",\n"新词B": "not-ready"}'
    }
  )
  expect(calls).toEqual([rubricFor(['新词A', '新词B'])])
  expect(assignments).toEqual({ 多: 'long', 空: 'short', 新词A: 'long', 新词B: 'not-ready' })
  expect(todoCount).toBe(2)
  expect(logs).toEqual([
    `colors: llm prompt\n${rubricFor(['新词A', '新词B'])}`,
    'colors: llm answer\n{"新词A": "long",\n"新词B": "not-ready"}',
  ])
})

test('hallucinated answer throws with word and answer, nothing returned', async () => {
  const types = [{ type: 2, signals: ['多', '新词'] }]
  await expect(
    assignColors(planAssignment(types, colorEntries), colorEntries, async () => '{"新词": "bullish"}')
  ).rejects.toThrow('LLM answered "bullish" for word "新词" — not a class in color.yaml')
})

test('non-JSON answer throws naming the raw answer', async () => {
  const types = [{ type: 2, signals: ['多', '新词'] }]
  await expect(
    assignColors(planAssignment(types, colorEntries), colorEntries, async () => 'long')
  ).rejects.toThrow('LLM did not answer with a JSON object (word→class): long')
})

test('answer naming an unasked word throws, naming that word', async () => {
  const types = [{ type: 2, signals: ['多', '新词'] }]
  await expect(
    assignColors(planAssignment(types, colorEntries), colorEntries, async () => '{"别的词": "long"}')
  ).rejects.toThrow('LLM answered "long" for word "别的词" — not a word it was asked')
})

test('answer missing a todo word throws naming the word', async () => {
  const types = [{ type: 2, signals: ['多', '新词'] }]
  await expect(
    assignColors(planAssignment(types, colorEntries), colorEntries, async () => '{}')
  ).rejects.toThrow('LLM gave no class for word "新词"')
})

// ── formatColorYaml / toBackup (canonical byte formats) ──

test('formatColorYaml round-trips the canonical bytes untouched', () => {
  expect(formatColorYaml(colorEntries)).toBe(CANONICAL)
})

test('the shipped color.yaml is already canonical — a scripted rewrite is a byte-level no-op', () => {
  const raw = readFileSync(join(SAMPLE_DIR, 'color.yaml'), 'utf8')
  expect(formatColorYaml(load(raw))).toBe(raw)
})

test('formatColorYaml quotes only words with YAML-special characters or edge spaces', () => {
  const entries = [
    { class: 'x', color: 'red', note: 'n', words: ['a,b', 'plain', ' leading', 'with#hash'] },
  ]
  expect(formatColorYaml(entries)).toBe(
    '- class: x\n  color: red\n  note: n\n  words: ["a,b", plain, " leading", "with#hash"]\n'
  )
})

test('toBackup: 2-space JSON + trailing newline, rubric mirrored minus words, assignments keyed in word order', () => {
  expect(
    toBackup(['多', 'NA'], { NA: 'neutral', 多: 'long' }, [
      { class: 'long', color: 'red', note: '看多，或明确限制做空', words: ['多'] },
    ])
  ).toBe(
    '{\n  "rubric": [\n    {\n      "class": "long",\n      "color": "red",\n      "note": "看多，或明确限制做空"\n    }\n  ],\n  "words": [\n    "多",\n    "NA"\n  ],\n  "assignments": {\n    "多": "long",\n    "NA": "neutral"\n  }\n}\n'
  )
})

// ── runAssignColors (temp dirs, injected fake LLM — no network) ──

// #61 Task 2 / #58 Part 3 decision table: a missing backup is drift (unknown
// state) → every word re-asked from scratch; a clean both-checks-match run
// stays offline (see the current-backup test below).
test('deleted backup: full regenerate — every word re-asked, backup written', async () => {
  const dir = fixtureDir()
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: recordingLlm(calls, JSON.stringify(ASSIGNMENTS)) })
  expect(calls).toEqual([rubricFor(WORDS)])
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(CANONICAL)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(
    toBackup(WORDS, ASSIGNMENTS, colorEntries)
  )
  expect(logs).toEqual([
    `colors: llm prompt\n${rubricFor(WORDS)}`,
    `colors: llm answer\n${JSON.stringify(ASSIGNMENTS)}`,
    'colors: regenerated 8 word(s) under current rubric',
    'colors: backup written',
  ])
})

// Same shape as the shipped signal-type.yaml plus one new word 强势突破 after
// 多 in type 2.
const WITH_NEW_WORD = `- type: 2
  signals: [多, 强势突破, 空, NA, 等待]
- type: 4
  signals: [不能空, 不能多, NA, 等待]
- type: 6
  signals: [NA, 未就绪]
- type: 3
  signals: [临界点提醒, NA]
`
// First-seen union order of WITH_NEW_WORD (type 3, holding 临界点提醒, is last).
const WITH_NEW_WORD_UNION = ['多', '强势突破', '空', 'NA', '等待', '不能空', '不能多', '未就绪', '临界点提醒']

test('one new signal word: full re-ask of every word, lists rebuilt as exactly the deduplicated union', async () => {
  const dir = fixtureDir({ signalTypeYaml: WITH_NEW_WORD })
  writeFileSync(join(dir, 'color.backup.json'), toBackup(WORDS, ASSIGNMENTS, colorEntries))
  const assignments = { ...ASSIGNMENTS, 强势突破: 'long' }
  // #68 batches the whole todo list — here every word, the new one is drift —
  // into ONE call answered by one JSON object.
  const raw = JSON.stringify(assignments)
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: recordingLlm(calls, raw) })
  expect(calls).toEqual([rubricFor(WITH_NEW_WORD_UNION)])
  // Lists are rebuilt from scratch in first-seen union order — 强势突破 slots
  // after 多, not appended at the end.
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(
    CANONICAL.replace('  words: [多, 不能空]', '  words: [多, 强势突破, 不能空]')
  )
  const backup = JSON.parse(readFileSync(join(dir, 'color.backup.json'), 'utf8'))
  expect(backup.words).toEqual(WITH_NEW_WORD_UNION)
  expect(backup.assignments).toEqual(assignments)
  expect(logs).toEqual([
    `colors: llm prompt\n${rubricFor(WITH_NEW_WORD_UNION)}`,
    `colors: llm answer\n${raw}`,
    'colors: regenerated 9 word(s) under current rubric',
    'colors: backup refreshed',
  ])
})

test('rejected LLM answer: color.yaml and color.backup.json both untouched', async () => {
  const dir = fixtureDir({ signalTypeYaml: WITH_NEW_WORD })
  writeFileSync(join(dir, 'color.backup.json'), '{"words":["多"],"assignments":{"多":"long"}}\n')
  const yamlBefore = readFileSync(join(dir, 'color.yaml'), 'utf8')
  const backupBefore = readFileSync(join(dir, 'color.backup.json'), 'utf8')
  await expect(
    runAssignColors({ sourceDir: dir, llm: async () => '{"强势突破": "看多"}' })
  ).rejects.toThrow('LLM answered "看多" for word "强势突破" — not a class in color.yaml')
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(yamlBefore)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(backupBefore)
  // The prompt and raw answer are logged (auditable) before the throw. The
  // hand-written backup carries no rubric mirror (CHECK 1) and the new word
  // fails CHECK 2 — both drift — so the rejected answer rides a
  // full-regenerate prompt over the whole union.
  expect(logs).toEqual([
    `colors: llm prompt\n${rubricFor(WITH_NEW_WORD_UNION)}`,
    'colors: llm answer\n{"强势突破": "看多"}',
  ])
})

// Drift with no injected llm constructs the real caller, which fails closed
// on a missing key — before any write (the backup-less fixture is drift).
test('missing API key on a regenerate path: named fail-closed error, both files untouched', async () => {
  vi.stubEnv('LLM_API_KEY', '')
  vi.stubEnv('DEEPSEEK_API_KEY', '')
  const dir = fixtureDir()
  await expect(runAssignColors({ sourceDir: dir })).rejects.toThrow(
    "no LLM API key: set DEEPSEEK_API_KEY (or LLM_API_KEY), or hand-assign every word's class in color.yaml"
  )
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(CANONICAL)
  expect(existsSync(join(dir, 'color.backup.json'))).toBe(false)
  expect(logs).toEqual([])
})

// A backup that parses as JSON but is missing its rubric fails CHECK 1 →
// drift without any warning; only a JSON parse failure warns by name.
test('unparseable backup: named warning, full regenerate overwrites the bad backup', async () => {
  const dir = fixtureDir()
  writeFileSync(join(dir, 'color.backup.json'), '{not json')
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: recordingLlm(calls, JSON.stringify(ASSIGNMENTS)) })
  expect(calls).toEqual([rubricFor(WORDS)])
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(
    toBackup(WORDS, ASSIGNMENTS, colorEntries)
  )
  expect(logs[0]).toMatch(/^colors: color\.backup\.json unparseable \(/)
  expect(logs.slice(1)).toEqual([
    `colors: llm prompt\n${rubricFor(WORDS)}`,
    `colors: llm answer\n${JSON.stringify(ASSIGNMENTS)}`,
    'colors: regenerated 8 word(s) under current rubric',
    'colors: backup refreshed',
  ])
})

// Issue #51's destructive prune: a `signals:` → `signal:` typo used to mean
// "type 2 has no signals", so 多/空 went stale and were wiped from color.yaml
// with exit 0. Validation must fire — naming the type — before any write.
test('malformed signal-type.yaml: named error before any write, color.yaml and color.backup.json untouched', async () => {
  const dir = fixtureDir({
    signalTypeYaml: readFileSync(join(SAMPLE_DIR, 'signal-type.yaml'), 'utf8').replace(
      '  signals: [多, 空, NA, 等待]',
      '  signal: [多, 空, NA, 等待]'
    ),
  })
  writeFileSync(join(dir, 'color.backup.json'), '{"words":["多"],"assignments":{"多":"long"}}\n')
  const yamlBefore = readFileSync(join(dir, 'color.yaml'), 'utf8')
  const backupBefore = readFileSync(join(dir, 'color.backup.json'), 'utf8')
  const calls = []
  await expect(
    runAssignColors({ sourceDir: dir, llm: async () => (calls.push(1), 'long') })
  ).rejects.toThrow('unknown key signal for signal type 2')
  expect(calls).toHaveLength(0)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(yamlBefore)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(backupBefore)
  expect(logs).toEqual([])
})

// A word repeated inside one class's own list is a validation error (#72),
// not a drift condition: it throws before any LLM call or write, so the
// duplicate can never silently survive CHECK 2's set-equality forever.
test('same-class duplicate word: named error before any LLM call or write, both files untouched', async () => {
  const dir = fixtureDir({
    colorYaml: CANONICAL.replace('  words: [多, 不能空]', '  words: [多, 不能空, 多]'),
  })
  writeFileSync(join(dir, 'color.backup.json'), toBackup(WORDS, ASSIGNMENTS, colorEntries))
  const yamlBefore = readFileSync(join(dir, 'color.yaml'), 'utf8')
  const backupBefore = readFileSync(join(dir, 'color.backup.json'), 'utf8')
  const calls = []
  await expect(
    runAssignColors({ sourceDir: dir, llm: async () => (calls.push(1), 'long') })
  ).rejects.toThrow('duplicate word 多 in color class long')
  expect(calls).toHaveLength(0)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(yamlBefore)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(backupBefore)
  expect(logs).toEqual([])
})

// A word repeated inside one type's own signals list is a validation error
// (same blind-spot shape as the same-class duplicate above): the first-seen
// union silently dedupes it, so the backup would never show it — reject it
// in validation, before any LLM call or write. Cross-type repeats (NA under
// several types) stay legal; only one type's own list is checked.
test('duplicate signal word in one type: named error before any LLM call or write, both files untouched', async () => {
  const dir = fixtureDir({
    signalTypeYaml: readFileSync(join(SAMPLE_DIR, 'signal-type.yaml'), 'utf8').replace(
      '  signals: [多, 空, NA, 等待]',
      '  signals: [多, 多, 空, NA, 等待]'
    ),
  })
  writeFileSync(join(dir, 'color.backup.json'), toBackup(WORDS, ASSIGNMENTS, colorEntries))
  const yamlBefore = readFileSync(join(dir, 'color.yaml'), 'utf8')
  const backupBefore = readFileSync(join(dir, 'color.backup.json'), 'utf8')
  const calls = []
  await expect(
    runAssignColors({ sourceDir: dir, llm: async () => (calls.push(1), 'long') })
  ).rejects.toThrow('duplicate signal word 多 for signal type 2')
  expect(calls).toHaveLength(0)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(yamlBefore)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(backupBefore)
  expect(logs).toEqual([])
})

// CHECK 2 word drift via a stale color.yaml word: the prune path collapsed
// into regeneration — lists are rebuilt from the union, so 旧词 just vanishes.
test('stale word: full regenerate rebuilds lists from the union, stale word vanishes', async () => {
  const dir = fixtureDir({
    colorYaml: CANONICAL.replace('  words: [多, 不能空]', '  words: [多, 不能空, 旧词]'),
  })
  writeFileSync(join(dir, 'color.backup.json'), toBackup(['多'], { 多: 'long' }, colorEntries))
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: recordingLlm(calls, JSON.stringify(ASSIGNMENTS)) })
  expect(calls).toEqual([rubricFor(WORDS)])
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(CANONICAL)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(
    toBackup(WORDS, ASSIGNMENTS, colorEntries)
  )
  expect(logs).toEqual([
    `colors: llm prompt\n${rubricFor(WORDS)}`,
    `colors: llm answer\n${JSON.stringify(ASSIGNMENTS)}`,
    'colors: regenerated 8 word(s) under current rubric',
    'colors: backup refreshed',
  ])
})

// Rubric edits (class/color/note) fail CHECK 1 → every word re-asked under the
// new rubric; the backup's rubric mirror carries the edit afterwards.
test.each([
  ['note', 0, '看多，或明确限制做多'],
  ['color', 0, 'crimson'],
  ['class', 2, '中性'],
])('%s edit: full re-ask of every word under the new rubric, backup refreshed', async (
  field,
  index,
  value
) => {
  const dir = fixtureDir()
  writeFileSync(join(dir, 'color.backup.json'), toBackup(WORDS, ASSIGNMENTS, colorEntries))
  const edited = clone(colorEntries)
  edited[index][field] = value
  writeFileSync(join(dir, 'color.yaml'), formatColorYaml(edited))
  const answers = { ...ASSIGNMENTS }
  if (field === 'class') {
    for (const word of Object.keys(answers)) if (answers[word] === 'neutral') answers[word] = '中性'
  }
  // The one prompt carries the edited rubric (rubricFor pins only the
  // canonical bytes), so the asked words are pulled back out of it; class and
  // note edits show up in its text, a color edit does not (color is not in
  // the prompt rubric).
  const raw = JSON.stringify(answers)
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: recordingLlm(calls, raw) })
  expect(calls).toHaveLength(1)
  expect(JSON.parse(calls[0].match(/信号词：(\[[^\]]*\])/)[1])).toEqual(WORDS)
  if (field !== 'color') expect(calls[0]).toContain(value)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(formatColorYaml(edited))
  const backup = JSON.parse(readFileSync(join(dir, 'color.backup.json'), 'utf8'))
  expect(backup.rubric[index][field]).toBe(value)
  expect(logs).toEqual([
    `colors: llm prompt\n${calls[0]}`,
    `colors: llm answer\n${raw}`,
    'colors: regenerated 8 word(s) under current rubric',
    'colors: backup refreshed',
  ])
})

// #58 Part 3's designed edge, pinned as a non-regression for #72: CHECK 2 is
// set-equality, so an intra-class reorder is neither drift nor a validation
// error — the hand-ordered list survives a clean run byte-for-byte.
test('intra-class reorder stays allowed: no drift, no rewrite, hand order survives', async () => {
  const reordered = CANONICAL.replace('  words: [多, 不能空]', '  words: [不能空, 多]')
  const dir = fixtureDir({ colorYaml: reordered })
  const current = toBackup(WORDS, ASSIGNMENTS, colorEntries)
  writeFileSync(join(dir, 'color.backup.json'), current)
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: async () => (calls.push(1), 'long') })
  expect(calls).toHaveLength(0)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(reordered)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(current)
  expect(logs).toEqual([
    'colors: assigned 0 new word(s), pruned 0 stale word(s)',
    'colors: backup current',
  ])
})

test('both checks match: zero llm calls, color.yaml and backup byte-unchanged, logs as today', async () => {
  const dir = fixtureDir()
  const current = toBackup(WORDS, ASSIGNMENTS, colorEntries)
  writeFileSync(join(dir, 'color.backup.json'), current)
  const calls = []
  await runAssignColors({ sourceDir: dir, llm: async () => (calls.push(1), 'long') })
  expect(calls).toHaveLength(0)
  expect(readFileSync(join(dir, 'color.yaml'), 'utf8')).toBe(CANONICAL)
  expect(readFileSync(join(dir, 'color.backup.json'), 'utf8')).toBe(current)
  expect(logs).toEqual([
    'colors: assigned 0 new word(s), pruned 0 stale word(s)',
    'colors: backup current',
  ])
})
