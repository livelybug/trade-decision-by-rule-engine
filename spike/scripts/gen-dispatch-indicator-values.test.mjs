import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { buildIndicatorValues } from './gen-dispatch-indicator-values.mjs'

const readYaml = (set, file) =>
  load(readFileSync(new URL(`./config/${set}/${file}`, import.meta.url), 'utf8'))

const signals = [
  { type: 1, signals: [] },
  { type: 2, signals: ['多', '空', 'NA'] },
  { type: 5, signals: ['NA', '等待'] },
]

test('2-nested fixture output matches the issue #101 contract example', () => {
  const out = buildIndicatorValues(
    readYaml('2-nested', 'indicator.yaml'),
    readYaml('2-nested', 'signal-type.yaml')
  )
  expect(out).toBe(`- name: 趋势
  type: 2
  values: [多, 空, NA]
- name: 连续同向线
  type: 3
  values: [临界点提醒, NA]
- name: 位置
  type: 1
  values: [NA, 等待, 临界点提醒]
  children:
    - name: 支撑阻力
      type: 5
      values: [NA, 等待]
    - name: 临界位
      type: 3
      values: [临界点提醒, NA]
  rule: 2
- rule: 1
  values: [多, 空, NA, 临界点提醒, 等待]
`)
})

test('aggregate union recurses through sub-aggregates, first-appearance order, deduped', () => {
  const out = buildIndicatorValues(
    readYaml('3-sub-aggregates', 'indicator.yaml'),
    readYaml('3-sub-aggregates', 'signal-type.yaml')
  )
  // 波段 covers 动能's type 2 words plus 形态's leaves (type 3 + type 5).
  expect(out).toMatch(/- name: 波段\n {2}type: 1\n {2}values: \[多, 空, NA, 临界点提醒, 等待\]\n/)
  expect(out).toMatch(/- name: 形态\n {6}type: 1\n {6}values: \[临界点提醒, NA, 等待\]\n/)
  // Every leaf row carries its type's list verbatim, NA included.
  expect(out).toMatch(/- name: 临界位\n {10}type: 3\n {10}values: \[临界点提醒, NA\]\n/)
  expect(out).toMatch(/- name: 过滤\n {10}type: 5\n {10}values: \[NA, 等待\]\n/)
})

test('source key order kept, values right after type, note preserved, minimal top binding', () => {
  const indicators = [
    { name: '趋势', type: 2, note: '方向指标' },
    {
      name: '位置',
      type: 1,
      children: [{ name: '支撑阻力', type: 5, note: '子行备注' }],
      note: '聚合行备注',
      rule: 2,
    },
    { rule: 1 },
  ]
  const out = buildIndicatorValues(indicators, signals)
  expect(out).toBe(`- name: 趋势
  type: 2
  values: [多, 空, NA]
  note: 方向指标
- name: 位置
  type: 1
  values: [NA, 等待]
  children:
    - name: 支撑阻力
      type: 5
      values: [NA, 等待]
      note: 子行备注
  note: 聚合行备注
  rule: 2
- rule: 1
  values: [多, 空, NA, 等待]
`)
  const top = load(out).at(-1)
  expect(Object.keys(top)).toEqual(['rule', 'values'])
  expect(top).toEqual({ rule: 1, values: ['多', '空', 'NA', '等待'] })
})

test('output is byte-stable across calls', () => {
  const first = buildIndicatorValues(
    readYaml('3-sub-aggregates', 'indicator.yaml'),
    readYaml('3-sub-aggregates', 'signal-type.yaml')
  )
  const second = buildIndicatorValues(
    readYaml('3-sub-aggregates', 'indicator.yaml'),
    readYaml('3-sub-aggregates', 'signal-type.yaml')
  )
  expect(second).toBe(first)
})

const valid = [
  { name: '趋势', type: 2 },
  { name: '位置', type: 1, children: [{ name: '支撑阻力', type: 5 }], rule: 2 },
  { rule: 1 },
]

test('fail-closed: unknown indicator key names the row and key', () => {
  const topLevel = [{ name: '趋势', type: 2, weight: 1 }, valid[1], valid[2]]
  expect(() => buildIndicatorValues(topLevel, signals)).toThrow(
    'unknown key weight for indicator "趋势"'
  )
  const child = [
    valid[0],
    { name: '位置', type: 1, children: [{ name: '支撑阻力', type: 5, window: 1 }], rule: 2 },
    valid[2],
  ]
  expect(() => buildIndicatorValues(child, signals)).toThrow(
    'unknown key window for indicator "支撑阻力"'
  )
})

test('fail-closed: unknown signal type names the row', () => {
  const leaf = [{ name: '趋势', type: 9 }, valid[1], valid[2]]
  expect(() => buildIndicatorValues(leaf, signals)).toThrow('unknown signal type 9 for "趋势"')
  const child = [
    valid[0],
    { name: '位置', type: 1, children: [{ name: '支撑阻力', type: 9 }], rule: 2 },
    valid[2],
  ]
  expect(() => buildIndicatorValues(child, signals)).toThrow('unknown signal type 9 for "支撑阻力"')
  const aggregate = [{ name: '位置', type: 9, children: [{ name: '支撑阻力', type: 5 }], rule: 2 }, valid[2]]
  expect(() => buildIndicatorValues(aggregate, signals)).toThrow('unknown signal type 9 for "位置"')
})

test('fail-closed: aggregate missing rule, rule on non-aggregate', () => {
  const noRule = [
    valid[0],
    { name: '位置', type: 1, children: [{ name: '支撑阻力', type: 5 }] },
    valid[2],
  ]
  expect(() => buildIndicatorValues(noRule, signals)).toThrow(
    'aggregate indicator "位置" is missing its rule binding'
  )
  const leafRule = [{ name: '趋势', type: 2, rule: 2 }, valid[1], valid[2]]
  expect(() => buildIndicatorValues(leafRule, signals)).toThrow(
    'non-aggregate indicator "趋势" must not carry a rule binding'
  )
})

test('fail-closed: top binding must exist, be last, and be rule 1', () => {
  expect(() => buildIndicatorValues(valid.slice(0, -1), signals)).toThrow(
    'indicator.yaml is missing the top binding (`rule: 1`) as its last entry'
  )
  expect(() => buildIndicatorValues([valid[0], { rule: 1 }, valid[1]], signals)).toThrow(
    'top binding (`rule: 1`) must be the last indicator.yaml entry'
  )
  expect(() => buildIndicatorValues([valid[0], valid[1], { rule: 2 }], signals)).toThrow(
    'top binding must be rule 1, got 2'
  )
})
