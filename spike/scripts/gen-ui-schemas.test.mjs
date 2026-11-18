import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { buildArtifacts } from './gen-ui-schemas.mjs'

const readYaml = (file) =>
  load(
    readFileSync(
      new URL(`../config/${file}`, import.meta.url),
      'utf8'
    )
  )

const indicators = readYaml('indicator.yaml')
const signalTypes = readYaml('signal-type.yaml')
const rules = readYaml('rules.yaml')
const colors = readYaml('color.yaml')
const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
// The trailing `rule: 1` entry is the top binding (顶层综合), not a form row:
// it takes no id and never enters the three RJSF artifacts.
const formRows = indicators.slice(0, -1)

const DISABLED = { addable: false, orderable: false, removable: false }
const ID_HIDDEN = { 'ui:widget': 'hidden' }
const NAME_LOCKED = { 'ui:disabled': true, 'ui:options': { label: false } }
const SELECT = { 'ui:widget': 'select', 'ui:options': { label: false } }

// Per-row uiSchema entry: signal select only for types taking user input.
// type is hidden exactly like id (issue #39).
const expectedUi = (row) => {
  const expected = { id: ID_HIDDEN, type: ID_HIDDEN, name: NAME_LOCKED }
  if (signalsByType.get(row.type).length > 0) expected.signal = SELECT
  return expected
}

// Every tuple item's signal enum must equal its type's signals, order-exact,
// recursing into children tuples. Types with an empty signal set (integrator,
// type 1) take no user input: no signal property at all.
function checkTuple(items, rows, where) {
  expect(items, where).toHaveLength(rows.length)
  rows.forEach((row, i) => {
    const item = items[i]
    const signals = signalsByType.get(row.type)
    if (signals.length === 0) {
      expect(item.properties.signal, `${where}[${i}] (${row.name})`).toBeUndefined()
    } else {
      expect(item.properties.signal.enum, `${where}[${i}] (${row.name})`).toEqual(signals)
    }
    if (row.note) {
      expect(item.properties.note, `${where}[${i}].note`).toEqual({ type: 'string' })
    } else {
      expect(item.properties.note, `${where}[${i}].note`).toBeUndefined()
    }
    if (row.children) {
      checkTuple(item.properties.children.items, row.children, `${where}[${i}].children`)
    } else {
      expect(item.properties.children, `${where}[${i}].children`).toBeUndefined()
    }
  })
}

// formData must cover every row (and child) with flat sequential ids from 0
// and its indicator type (issue #39); signal stays empty (untouched).
function checkFormData(rows, dataRows, counter) {
  expect(dataRows).toHaveLength(rows.length)
  rows.forEach((row, i) => {
    const id = counter.next++
    expect(dataRows[i], `${id} (${row.name})`).toMatchObject({
      id,
      type: row.type,
      name: row.name,
    })
    expect(dataRows[i].signal, `${id} (${row.name})`).toBeUndefined()
    if (row.note) expect(dataRows[i].note).toBe(row.note)
    if (row.children) checkFormData(row.children, dataRows[i].children, counter)
  })
}

function findKeys(node, key, where = 'root', acc = []) {
  if (Array.isArray(node)) {
    node.forEach((n, i) => findKeys(n, key, `${where}[${i}]`, acc))
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === key) acc.push(where)
      findKeys(v, key, `${where}.${k}`, acc)
    }
  }
  return acc
}

test('real sample data: tuple enums match signal-type per type, order-exact', () => {
  const { schema } = buildArtifacts(indicators, signalTypes, rules, colors)
  checkTuple(schema.properties.indicators.items, formRows, 'indicators')
})

test('schema pins id/type/name by const, matching formData exactly', () => {
  const { schema, formData } = buildArtifacts(indicators, signalTypes, rules, colors)
  const check = (items, dataRows) => {
    items.forEach((item, i) => {
      expect(item.properties.id, `item ${i}`).toEqual({
        type: 'integer',
        const: dataRows[i].id,
      })
      expect(item.properties.type, `item ${i}`).toEqual({
        type: 'integer',
        const: dataRows[i].type,
      })
      expect(item.properties.name).toEqual({ type: 'string', const: dataRows[i].name })
      if (item.properties.children) check(item.properties.children.items, dataRows[i].children)
    })
  }
  check(schema.properties.indicators.items, formData.indicators)
})

test('schema uses const only: no default key anywhere', () => {
  const { schema } = buildArtifacts(indicators, signalTypes, rules, colors)
  expect(findKeys(schema, 'default')).toEqual([])
})

test('formData covers all indicators and children, ids from 0, signal empty', () => {
  const { formData } = buildArtifacts(indicators, signalTypes, rules, colors)
  checkFormData(formRows, formData.indicators, { next: 0 })
})

test('uiSchema: per-item entries match tuple length, dropdowns everywhere, arrays locked', () => {
  const { uiSchema } = buildArtifacts(indicators, signalTypes, rules, colors)
  const top = uiSchema.indicators
  expect(top['ui:options']).toEqual(DISABLED)
  expect(top.items).toHaveLength(formRows.length)
  formRows.forEach((row, i) => {
    expect(top.items[i], `items[${i}] (${row.name})`).toMatchObject(expectedUi(row))
    if (row.children) {
      const childUi = top.items[i].children
      expect(childUi['ui:options']).toEqual(DISABLED)
      expect(childUi.items).toHaveLength(row.children.length)
      childUi.items.forEach((c, j) => expect(c).toMatchObject(expectedUi(row.children[j])))
    } else {
      expect(top.items[i].children).toBeUndefined()
    }
  })
})

test('deterministic: two runs produce identical output', () => {
  expect(buildArtifacts(indicators, signalTypes, rules, colors)).toEqual(
    buildArtifacts(indicators, signalTypes, rules, colors)
  )
})

// Issue #17: rules.json — aggregates and top assembled from rules.yaml entries
// bound via indicator.yaml `rule: N`. Expected value transcribed from
// rules.yaml (single source of truth): no signalKinds, no priority. #85:
// rule 2 gains the unanimous 等待 derive; top gains the 不能多/不能空/
// 未就绪/临界点提醒 branches — every rule now covers its leaf words.
test('rules.json: aggregate entries and top come from the bound rules.yaml entries', () => {
  const { rules: out } = buildArtifacts(indicators, signalTypes, rules, colors)
  expect(out).toEqual({
    indicators: [
      {
        name: 'S&R(支撑阻力)',
        default: 'NA',
        derive: [
          { signal: '不能空', operator: 'equal', value: 1 },
          { signal: '不能多', operator: 'equal', value: 1 },
          { signal: '等待', operator: 'equal', value: 2 },
        ],
      },
      {
        name: 'Forecast',
        default: '未就绪',
        derive: [{ signal: '未就绪', operator: 'greaterThanInclusive', value: 1 }],
      },
    ],
    top: {
      default: '等待',
      decide: [
        {
          signal: '多',
          when: [
            { signal: '多', operator: 'greaterThanInclusive', value: 2 },
            { signal: '等待', operator: 'equal', value: 0 },
            { signal: '不能多', operator: 'equal', value: 0 },
          ],
        },
        {
          signal: '空',
          when: [
            { signal: '空', operator: 'greaterThanInclusive', value: 2 },
            { signal: '等待', operator: 'equal', value: 0 },
            { signal: '不能空', operator: 'equal', value: 0 },
          ],
        },
        {
          signal: '不能多',
          when: [
            { signal: '不能多', operator: 'greaterThanInclusive', value: 1 },
            { signal: '空', operator: 'lessThan', value: 2 },
          ],
        },
        {
          signal: '不能空',
          when: [
            { signal: '不能空', operator: 'greaterThanInclusive', value: 1 },
            { signal: '多', operator: 'lessThan', value: 2 },
            { signal: '不能多', operator: 'equal', value: 0 },
          ],
        },
        {
          signal: '未就绪',
          when: [
            { signal: '未就绪', operator: 'greaterThanInclusive', value: 1 },
            { signal: '多', operator: 'lessThan', value: 2 },
            { signal: '空', operator: 'lessThan', value: 2 },
            { signal: '不能多', operator: 'equal', value: 0 },
            { signal: '不能空', operator: 'equal', value: 0 },
            { signal: '临界点提醒', operator: 'equal', value: 0 },
          ],
        },
        {
          signal: '临界点提醒',
          when: [
            { signal: '临界点提醒', operator: 'greaterThanInclusive', value: 1 },
            { signal: '多', operator: 'lessThan', value: 2 },
            { signal: '空', operator: 'lessThan', value: 2 },
            { signal: '不能多', operator: 'equal', value: 0 },
            { signal: '不能空', operator: 'equal', value: 0 },
          ],
        },
      ],
    },
  })
})

// Issue #17 "恢复成功": consuming rules.yaml and recognizing the `rule` key
// must not perturb the three RJSF artifacts — regeneration stays byte-stable.
// Truth source: the five JSONs the pretest hook just regenerated into
// config/out (#92; untracked — regeneration is the restore).
// Issue #39: signal-type.json joins the set check.
const readGenerated = (file) =>
  JSON.parse(readFileSync(new URL(`../config/out/${file}`, import.meta.url), 'utf8'))

test('RJSF artifacts are unchanged by rules.yaml consumption', () => {
  const { schema, uiSchema, formData, signalType } = buildArtifacts(
    indicators,
    signalTypes,
    rules,
    colors
  )
  expect(schema).toEqual(readGenerated('schema.json'))
  expect(uiSchema).toEqual(readGenerated('uiSchema.json'))
  expect(formData).toEqual(readGenerated('formData.json'))
  expect(signalType).toEqual(readGenerated('signal-type.json'))
})

// Two extra source datasets beyond the shipped sample (issue #2 acceptance).
const indicatorsB = [
  { name: 'RSI 超买超卖', type: 2 },
  {
    name: '形态组合',
    type: 1,
    rule: 2,
    children: [
      { name: '子形态A', type: 1 },
      { name: '子形态B', type: 4 },
    ],
  },
  { rule: 1 },
]
const signalTypesB = [
  { type: 1, signals: ['多', '空', 'NA'] },
  { type: 2, signals: ['临界点提醒', 'NA'] },
  { type: 4, signals: ['NA'] },
]
// color.yaml stand-in covering exactly B's word universe (issue #39).
const colorsB = [
  { class: 'long', words: ['多'] },
  { class: 'short', words: ['空'] },
  { class: 'neutral', words: ['NA', '临界点提醒'] },
]
// topAllowed(B) = t2 ∪ t1(多,空,NA) ∪ t4 = {临界点提醒, 多, 空, NA}; both
// rules produce every non-NA word beneath them (#85 coverage).
const rulesB = [
  {
    rule: 1,
    default: 'NA',
    decide: [
      { signal: '临界点提醒', when: [{ signal: '临界点提醒', operator: 'greaterThanInclusive', value: 1 }] },
      { signal: '多', when: [{ signal: '多', operator: 'greaterThanInclusive', value: 1 }] },
      { signal: '空', when: [{ signal: '空', operator: 'greaterThanInclusive', value: 1 }] },
    ],
  },
  {
    rule: 2,
    default: 'NA',
    derive: [
      { signal: 'NA', operator: 'equal', value: 1 },
      { signal: '多', operator: 'greaterThanInclusive', value: 1 },
      { signal: '空', operator: 'greaterThanInclusive', value: 1 },
    ],
  },
]

test('dataset B: mixed-type children get their own enums and ids', () => {
  const { schema, uiSchema, formData } = buildArtifacts(indicatorsB, signalTypesB, rulesB, colorsB)
  const items = schema.properties.indicators.items
  expect(items).toHaveLength(2)
  expect(items[1].properties.children.items[0].properties.signal.enum).toEqual(['多', '空', 'NA'])
  expect(items[1].properties.children.items[1].properties.signal.enum).toEqual(['NA'])
  expect(uiSchema.indicators.items[1].children.items).toHaveLength(2)
  checkFormData(indicatorsB.slice(0, -1), formData.indicators, { next: 0 })
  expect(formData.indicators[1].children.map((c) => c.id)).toEqual([2, 3])
})

const indicatorsC = [{ name: '量能过滤', type: 4 }, { rule: 1 }]
const signalTypesC = [{ type: 4, signals: ['NA', '等待'] }]
// C's word universe is just t4's [NA, 等待].
const colorsC = [
  { class: 'neutral', words: ['NA'] },
  { class: 'not-ready', words: ['等待'] },
]
// topAllowed(C) = t4 = {NA, 等待}
const rulesC = [
  {
    rule: 1,
    default: '等待',
    decide: [{ signal: '等待', when: [{ signal: '等待', operator: 'greaterThanInclusive', value: 2 }] }],
  },
]

test('dataset C: single minimal indicator', () => {
  const { schema, formData } = buildArtifacts(indicatorsC, signalTypesC, rulesC, colorsC)
  expect(schema.properties.indicators.items).toHaveLength(1)
  expect(schema.properties.indicators.items[0].properties.signal.enum).toEqual(['NA', '等待'])
  expect(formData.indicators).toEqual([{ id: 0, type: 4, name: '量能过滤' }])
})

// Issue #8: source rows are closed structs — an unknown key fails the run
// naming the row and the key, instead of silently generating a form
// without that field.
const indicatorsD = [{ name: '加权均线', type: 2, weight: 3 }, { rule: 1 }]

test('dataset D: unknown indicator key fails with row name and key', () => {
  expect(() => buildArtifacts(indicatorsD, signalTypesB, rulesB, colorsB)).toThrow(
    'unknown key weight for indicator "加权均线"'
  )
})

test('dataset D: child rows are validated too', () => {
  const withChild = [
    { name: '形态组合', type: 1, rule: 2, children: [{ name: '子形态', type: 4, window: 5 }] },
    { rule: 1 },
  ]
  expect(() => buildArtifacts(withChild, signalTypesB, rulesB, colorsB)).toThrow(
    'unknown key window for indicator "子形态"'
  )
})

test('dataset E: unknown signal-type key fails with type and key', () => {
  const badTypes = [{ type: 2, signals: ['多'], description: 'known ignore', unit: '%' }]
  expect(() => buildArtifacts(indicatorsB, badTypes, rulesB, colorsB)).toThrow(
    'unknown key unit for signal type 2'
  )
})

// ── Issue #17: nested aggregation + allowed-set (fail-closed) contract ──

const nestedIndicators = [
  { name: '趋势', type: 2 },
  {
    name: '波段',
    type: 1,
    rule: 2,
    children: [
      { name: '动能', type: 2 },
      {
        name: '形态',
        type: 1,
        rule: 3,
        children: [
          { name: '头肩', type: 4 },
          { name: '双顶', type: 4 },
        ],
      },
    ],
  },
  { rule: 1 },
]
// 波段's allowed set = t2 ∪ t4 (recursive leaf-type union through 形态);
// every rule produces all non-NA words beneath it (#85 coverage), e.g. 形态
// derives 等待 equal 2 — unanimous across its two t4 children.
const nestedRules = [
  {
    rule: 1,
    default: '等待',
    decide: [
      { signal: '多', when: [{ signal: '多', operator: 'greaterThanInclusive', value: 2 }] },
      { signal: '空', when: [{ signal: '空', operator: 'greaterThanInclusive', value: 2 }] },
      { signal: '不能多', when: [{ signal: '不能多', operator: 'greaterThanInclusive', value: 1 }] },
      { signal: '不能空', when: [{ signal: '不能空', operator: 'greaterThanInclusive', value: 1 }] },
    ],
  },
  {
    rule: 2,
    default: '等待',
    derive: [
      { signal: '等待', operator: 'equal', value: 0 },
      { signal: '多', operator: 'greaterThanInclusive', value: 2 },
      { signal: '空', operator: 'greaterThanInclusive', value: 2 },
      { signal: '不能多', operator: 'greaterThanInclusive', value: 1 },
      { signal: '不能空', operator: 'greaterThanInclusive', value: 1 },
    ],
  },
  {
    rule: 3,
    default: 'NA',
    derive: [
      { signal: '不能多', operator: 'equal', value: 1 },
      { signal: '不能空', operator: 'equal', value: 1 },
      { signal: '等待', operator: 'equal', value: 2 },
    ],
  },
]

const clone = (x) => structuredClone(x)

test('nested: sub-aggregates are emitted under the parent entry', () => {
  const { rules: out } = buildArtifacts(nestedIndicators, signalTypes, nestedRules, colors)
  expect(out.indicators).toHaveLength(1)
  expect(out.indicators[0].name).toBe('波段')
  expect(out.indicators[0].indicators).toEqual([
    {
      name: '形态',
      default: 'NA',
      derive: [
        { signal: '不能多', operator: 'equal', value: 1 },
        { signal: '不能空', operator: 'equal', value: 1 },
        { signal: '等待', operator: 'equal', value: 2 },
      ],
    },
  ])
})

// #85 deletes the old loose reading this test used to assert: 波段 may still
// reference 等待 (it is in its subtree leaf-type union), but if 形态's rule
// never produces it, 头肩/双顶's 等待 votes are swallowed at the boundary.
test('nested: coverage rejects a sub-aggregate that swallows a descendant leaf word', () => {
  const bad = clone(nestedRules)
  bad[2].derive = bad[2].derive.filter((c) => c.signal !== '等待') // 形态 loses 等待
  expect(() => buildArtifacts(nestedIndicators, signalTypes, bad, colors)).toThrow(
    'rule 3 (indicator "形态") cannot produce 等待'
  )
})

test('nested: a signal outside the subtree leaf types fails', () => {
  const bad = clone(nestedRules)
  bad[1].derive[0].signal = '未就绪' // t6, not under 波段
  expect(() => buildArtifacts(nestedIndicators, signalTypes, bad, colors)).toThrow(
    'signal 未就绪 in rule 2 derive (indicator "波段") is not in the allowed set'
  )
})

test('rules.yaml: unknown entry key fails naming the rule number and key', () => {
  const bad = clone(rules)
  bad[1].weight = 2
  expect(() => buildArtifacts(indicators, signalTypes, bad, colors)).toThrow('unknown key weight for rule 2')
})

test('rules.yaml: unknown key in a derive condition fails', () => {
  const bad = clone(rules)
  bad[1].derive[0].note = 'x'
  expect(() => buildArtifacts(indicators, signalTypes, bad, colors)).toThrow(
    'unknown key note in a derive condition of rule 2'
  )
})

test('rules.yaml: unknown key in a decide branch or its when conditions fails', () => {
  const bad = clone(rules)
  bad[0].decide[0].priority = 5
  expect(() => buildArtifacts(indicators, signalTypes, bad, colors)).toThrow(
    'unknown key priority in a decide branch of rule 1'
  )
  const badWhen = clone(rules)
  badWhen[0].decide[0].when[0].weight = 1
  expect(() => buildArtifacts(indicators, signalTypes, badWhen, colors)).toThrow(
    'unknown key weight in a when condition of rule 1'
  )
})

test('rules.yaml: duplicate rule numbers fail', () => {
  const bad = clone(rules)
  bad.push(clone(bad[1]))
  expect(() => buildArtifacts(indicators, signalTypes, bad, colors)).toThrow(
    'duplicate rule number 2 in rules.yaml'
  )
})

test('rules.yaml: derive and decide are mutually exclusive, default required', () => {
  const both = clone(rules)
  both[1].decide = clone(rules[0].decide)
  expect(() => buildArtifacts(indicators, signalTypes, both, colors)).toThrow(
    'rule 2 must have exactly one of derive or decide'
  )
  const neither = clone(rules)
  delete neither[1].derive
  expect(() => buildArtifacts(indicators, signalTypes, neither, colors)).toThrow(
    'rule 2 must have exactly one of derive or decide'
  )
  const noDefault = clone(rules)
  delete noDefault[1].default
  expect(() => buildArtifacts(indicators, signalTypes, noDefault, colors)).toThrow(
    'rule 2 is missing a string "default"'
  )
})

test('aggregate binding a decide rule fails; top rule must use decide', () => {
  const badIndicators = clone(indicators)
  badIndicators[4].rule = 1 // S&R binds the top decide rule
  expect(() => buildArtifacts(badIndicators, signalTypes, rules, colors)).toThrow(
    'rule 1 referenced by aggregate "S&R(支撑阻力)" must use derive'
  )
  const badTop = clone(rules)
  badTop[0] = {
    rule: 1,
    default: '等待',
    derive: [{ signal: '多', operator: 'greaterThanInclusive', value: 2 }],
  }
  expect(() => buildArtifacts(indicators, signalTypes, badTop, colors)).toThrow(
    'rule 1 (top binding) must use decide, not derive'
  )
})

test('aggregate without a rule binding fails; leaf with one fails; non-integer fails', () => {
  const noBinding = clone(indicators)
  delete noBinding[4].rule
  expect(() => buildArtifacts(noBinding, signalTypes, rules, colors)).toThrow(
    'aggregate indicator "S&R(支撑阻力)" is missing its rule binding'
  )
  const leafBinding = clone(indicators)
  leafBinding[0].rule = 2
  expect(() => buildArtifacts(leafBinding, signalTypes, rules, colors)).toThrow(
    'non-aggregate indicator "EMA89 + DKX" must not carry a rule binding'
  )
  const strBinding = clone(indicators)
  strBinding[4].rule = '2'
  expect(() => buildArtifacts(strBinding, signalTypes, rules, colors)).toThrow(
    'rule binding of "S&R(支撑阻力)" must be an integer, got "2"'
  )
})

test('indicator.yaml reference to an undefined rule number fails', () => {
  const bad = clone(indicators)
  bad[4].rule = 9
  expect(() => buildArtifacts(bad, signalTypes, rules, colors)).toThrow(
    'rule 9 referenced by indicator "S&R(支撑阻力)" is not defined in rules.yaml'
  )
})

test('duplicate indicator names fail; names must not contain a dot', () => {
  const dup = clone(indicators)
  dup[1].name = dup[0].name
  expect(() => buildArtifacts(dup, signalTypes, rules, colors)).toThrow(
    'duplicate indicator name "EMA89 + DKX"'
  )
  const dotted = clone(indicators)
  dotted[0].name = 'EMA.89'
  expect(() => buildArtifacts(dotted, signalTypes, rules, colors)).toThrow(
    `indicator name "EMA.89" must not contain '.'`
  )
})

test('top binding must exist, be last, and be rule 1', () => {
  const missing = clone(indicators).slice(0, -1)
  expect(() => buildArtifacts(missing, signalTypes, rules, colors)).toThrow(
    'indicator.yaml is missing the top binding (`rule: 1`) as its last entry'
  )
  const notLast = clone(indicators)
  notLast.push(notLast.splice(notLast.length - 2, 1)[0]) // swap marker before Forecast
  expect(() => buildArtifacts(notLast, signalTypes, rules, colors)).toThrow(
    'top binding (`rule: 1`) must be the last indicator.yaml entry'
  )
  const wrongNumber = clone(indicators)
  wrongNumber[wrongNumber.length - 1].rule = 2
  expect(() => buildArtifacts(wrongNumber, signalTypes, rules, colors)).toThrow(
    'top binding must be rule 1, got 2'
  )
})

test('aggregate signal outside its allowed set fails (derive and default)', () => {
  const badDerive = clone(rules)
  badDerive[1].derive[0].signal = '未就绪' // t6, not under S&R (t4 only)
  expect(() => buildArtifacts(indicators, signalTypes, badDerive, colors)).toThrow(
    'signal 未就绪 in rule 2 derive (indicator "S&R(支撑阻力)") is not in the allowed set'
  )
  const badDefault = clone(rules)
  badDefault[1].default = '多' // 多 ∉ t4
  expect(() => buildArtifacts(indicators, signalTypes, badDefault, colors)).toThrow(
    'signal 多 in rule 2 default (indicator "S&R(支撑阻力)") is not in the allowed set'
  )
})

// topAllowed(B) = t2 ∪ t1(多,空,NA) ∪ t4(NA) = {临界点提醒, 多, 空, NA}
test('top signal outside the whole-tree allowed set fails (default, decide, when)', () => {
  const badDefault = clone(rulesB)
  badDefault[0].default = '等待'
  expect(() => buildArtifacts(indicatorsB, signalTypesB, badDefault, colorsB)).toThrow(
    'signal 等待 in rule 1 default (top) is not in the allowed set'
  )
  const badDecide = clone(rulesB)
  badDecide[0].decide[0].signal = '等待'
  expect(() => buildArtifacts(indicatorsB, signalTypesB, badDecide, colorsB)).toThrow(
    'signal 等待 in rule 1 decide (top) is not in the allowed set'
  )
  const badWhen = clone(rulesB)
  badWhen[0].decide[0].when[0].signal = '未就绪'
  expect(() => buildArtifacts(indicatorsB, signalTypesB, badWhen, colorsB)).toThrow(
    'signal 未就绪 in rule 1 decide when (top) is not in the allowed set'
  )
})

// ── Issue #39: color.yaml coverage + signal-type.json contract ──

test('signal-type.json: per-word class, order-preserving, type-1 empty entry kept', () => {
  const { signalType } = buildArtifacts(indicators, signalTypes, rules, colors)
  expect(signalType).toEqual([
    { type: 1, signals: [] },
    {
      type: 2,
      signals: [
        { word: '多', class: 'long' },
        { word: '空', class: 'short' },
        { word: 'NA', class: 'neutral' },
        { word: '等待', class: 'not-ready' },
      ],
    },
    {
      type: 3,
      signals: [
        { word: '临界点提醒', class: 'neutral' },
        { word: 'NA', class: 'neutral' },
      ],
    },
    {
      type: 4,
      signals: [
        { word: '不能空', class: 'long' },
        { word: '不能多', class: 'short' },
        { word: 'NA', class: 'neutral' },
        { word: '等待', class: 'not-ready' },
      ],
    },
    {
      type: 5,
      signals: [
        { word: 'NA', class: 'neutral' },
        { word: '等待', class: 'not-ready' },
      ],
    },
    {
      type: 6,
      signals: [
        { word: 'NA', class: 'neutral' },
        { word: '未就绪', class: 'not-ready' },
      ],
    },
  ])
})

test('a signal word with no color.yaml class fails', () => {
  const bad = clone(colors)
  bad.find((c) => c.class === 'long').words = [] // 多 / 不能空 lose their class
  expect(() => buildArtifacts(indicators, signalTypes, rules, bad)).toThrow(
    'signal word 多 has no class in color.yaml'
  )
})

test('a word under two color classes fails naming both', () => {
  const bad = [
    { class: 'long', words: ['多'] },
    { class: 'short', words: ['多'] },
  ]
  expect(() => buildArtifacts(indicators, signalTypes, rules, bad)).toThrow(
    'word 多 appears under classes long and short'
  )
})

test('a stale color.yaml word fails', () => {
  const bad = clone(colors)
  bad[0].words.push('已弃用') // no signal type uses it
  expect(() => buildArtifacts(indicators, signalTypes, rules, bad)).toThrow(
    'color.yaml word 已弃用 is stale (no signal type uses it)'
  )
})

test('color.yaml: unknown key fails with class and key', () => {
  const bad = clone(colors)
  bad.find((c) => c.class === 'long').hue = 'crimson'
  expect(() => buildArtifacts(indicators, signalTypes, rules, bad)).toThrow(
    'unknown key hue for color class long'
  )
})

test('color.yaml: duplicate class fails', () => {
  const bad = clone(colors)
  bad.push({ class: 'long', words: [] })
  expect(() => buildArtifacts(indicators, signalTypes, rules, bad)).toThrow(
    'duplicate color class long'
  )
})

// ── Issue #85: fail-closed rule coverage — an aggregate is a word boundary,
// only its rule's output (derive signals + default; decide signals + default
// at top) crosses it into any parent's tally. Every word of the leaf types
// beneath a rule must be producible or it is silently swallowed and no
// ancestor can count it. NA is exempt: 不适用 is not a vote (#86). ──

// 形态 (rule 3) sits over t3 ∪ t4; 波段 (rule 2) and top over the whole
// tree. Every rule produces its full required set: the fixture is complete.
const coverageIndicators = [
  { name: '趋势', type: 2 },
  {
    name: '波段',
    type: 1,
    rule: 2,
    children: [
      { name: '动能', type: 2 },
      {
        name: '形态',
        type: 1,
        rule: 3,
        children: [
          { name: '头肩', type: 3 },
          { name: '双顶', type: 4 },
        ],
      },
    ],
  },
  { rule: 1 },
]
const coverageTypes = [
  { type: 1, signals: [] },
  { type: 2, signals: ['多', '空', 'NA'] },
  { type: 3, signals: ['临界点提醒', 'NA'] },
  { type: 4, signals: ['不能空', '等待', 'NA'] },
]
// color.yaml stand-in covering exactly the fixture's word universe (#39).
const coverageColors = [
  { class: 'long', words: ['多', '不能空'] },
  { class: 'short', words: ['空'] },
  { class: 'neutral', words: ['NA', '临界点提醒'] },
  { class: 'not-ready', words: ['等待'] },
]
const coverageRules = [
  {
    rule: 1,
    default: '等待',
    decide: [
      { signal: '多', when: [{ signal: '多', operator: 'greaterThanInclusive', value: 2 }] },
      { signal: '空', when: [{ signal: '空', operator: 'greaterThanInclusive', value: 2 }] },
      {
        signal: '临界点提醒',
        when: [{ signal: '临界点提醒', operator: 'greaterThanInclusive', value: 1 }],
      },
      { signal: '不能空', when: [{ signal: '不能空', operator: 'greaterThanInclusive', value: 1 }] },
    ],
  },
  {
    rule: 2,
    default: '等待',
    derive: [
      { signal: '多', operator: 'greaterThanInclusive', value: 2 },
      { signal: '空', operator: 'greaterThanInclusive', value: 2 },
      { signal: '临界点提醒', operator: 'greaterThanInclusive', value: 1 },
      { signal: '不能空', operator: 'equal', value: 1 },
    ],
  },
  {
    rule: 3,
    default: 'NA',
    derive: [
      { signal: '临界点提醒', operator: 'greaterThanInclusive', value: 1 },
      { signal: '不能空', operator: 'equal', value: 1 },
      { signal: '等待', operator: 'greaterThanInclusive', value: 1 },
    ],
  },
]

test('coverage: aggregate missing a leaf word fails naming rule, indicator, and word', () => {
  const bad = clone(coverageRules)
  bad[2].derive = bad[2].derive.filter((c) => c.signal !== '不能空') // 形态 loses 不能空
  expect(() => buildArtifacts(coverageIndicators, coverageTypes, bad, coverageColors)).toThrow(
    'rule 3 (indicator "形态") cannot produce 不能空'
  )
})

test('coverage: top missing a word fails naming rule 1 (top)', () => {
  const bad = clone(coverageRules)
  bad[0].decide = bad[0].decide.filter((b) => b.signal !== '临界点提醒')
  expect(() => buildArtifacts(coverageIndicators, coverageTypes, bad, coverageColors)).toThrow(
    'rule 1 (top) cannot produce 临界点提醒'
  )
})

test('coverage: the complete fixture builds without throw', () => {
  expect(() =>
    buildArtifacts(coverageIndicators, coverageTypes, coverageRules, coverageColors)
  ).not.toThrow()
})

test('coverage: NA is exempt at aggregates and top', () => {
  // t7 = ['多', 'NA']: required minus NA is just {多}, producible everywhere
  // without a single NA-producing derive/branch (defaults are 多).
  const indicators = [
    { name: '聚合', type: 1, rule: 2, children: [{ name: '叶甲', type: 7 }] },
    { rule: 1 },
  ]
  const types = [
    { type: 1, signals: [] },
    { type: 7, signals: ['多', 'NA'] },
  ]
  const colors = [
    { class: 'long', words: ['多'] },
    { class: 'neutral', words: ['NA'] },
  ]
  const rules = [
    {
      rule: 1,
      default: '多',
      decide: [{ signal: '多', when: [{ signal: '多', operator: 'greaterThanInclusive', value: 1 }] }],
    },
    { rule: 2, default: '多', derive: [{ signal: '多', operator: 'greaterThanInclusive', value: 1 }] },
  ]
  expect(() => buildArtifacts(indicators, types, rules, colors)).not.toThrow()
})

test('coverage: allowed-set errors stay primary over coverage errors', () => {
  // Both faults at once — a derive word outside the subtree leaf types and a
  // top coverage hole: the allowed-set message wins because aggregates are
  // assembled (ruleEntry) before checkCoverage runs.
  const bad = clone(coverageRules)
  bad[2].derive[1].signal = '未就绪' // not in 形态's subtree leaf types
  bad[0].decide = bad[0].decide.filter((b) => b.signal !== '临界点提醒')
  expect(() => buildArtifacts(coverageIndicators, coverageTypes, bad, coverageColors)).toThrow(
    'is not in the allowed set'
  )
})
