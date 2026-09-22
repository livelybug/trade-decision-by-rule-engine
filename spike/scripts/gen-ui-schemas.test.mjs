import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { buildArtifacts } from './gen-ui-schemas.mjs'

const readYaml = (file) =>
  load(
    readFileSync(
      new URL(`../../docs/FRD/sample-data/${file}`, import.meta.url),
      'utf8'
    )
  )

const indicators = readYaml('indicator.yaml')
const signalTypes = readYaml('signal-type.yaml')
const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))

const DISABLED = { addable: false, orderable: false, removable: false }
const ID_HIDDEN = { 'ui:widget': 'hidden' }
const NAME_LOCKED = { 'ui:disabled': true, 'ui:options': { label: false } }
const SELECT = { 'ui:widget': 'select', 'ui:options': { label: false } }

// Per-row uiSchema entry: signal select only for types taking user input.
const expectedUi = (row) => {
  const expected = { id: ID_HIDDEN, name: NAME_LOCKED }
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

// formData must cover every row (and child) with flat sequential ids from 0;
// signal stays empty (untouched).
function checkFormData(rows, dataRows, counter) {
  expect(dataRows).toHaveLength(rows.length)
  rows.forEach((row, i) => {
    const id = counter.next++
    expect(dataRows[i], `${id} (${row.name})`).toMatchObject({ id, name: row.name })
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
  const { schema } = buildArtifacts(indicators, signalTypes)
  checkTuple(schema.properties.indicators.items, indicators, 'indicators')
})

test('schema pins id/name by const, matching formData exactly', () => {
  const { schema, formData } = buildArtifacts(indicators, signalTypes)
  const check = (items, dataRows) => {
    items.forEach((item, i) => {
      expect(item.properties.id, `item ${i}`).toEqual({
        type: 'integer',
        const: dataRows[i].id,
      })
      expect(item.properties.name).toEqual({ type: 'string', const: dataRows[i].name })
      if (item.properties.children) check(item.properties.children.items, dataRows[i].children)
    })
  }
  check(schema.properties.indicators.items, formData.indicators)
})

test('schema uses const only: no default key anywhere', () => {
  const { schema } = buildArtifacts(indicators, signalTypes)
  expect(findKeys(schema, 'default')).toEqual([])
})

test('formData covers all indicators and children, ids from 0, signal empty', () => {
  const { formData } = buildArtifacts(indicators, signalTypes)
  checkFormData(indicators, formData.indicators, { next: 0 })
})

test('uiSchema: per-item entries match tuple length, dropdowns everywhere, arrays locked', () => {
  const { uiSchema } = buildArtifacts(indicators, signalTypes)
  const top = uiSchema.indicators
  expect(top['ui:options']).toEqual(DISABLED)
  expect(top.items).toHaveLength(indicators.length)
  indicators.forEach((row, i) => {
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
  expect(buildArtifacts(indicators, signalTypes)).toEqual(
    buildArtifacts(indicators, signalTypes)
  )
})

// Two extra source datasets beyond the shipped sample (issue #2 acceptance).
const indicatorsB = [
  { name: 'RSI 超买超卖', type: 2 },
  {
    name: '形态组合',
    type: 1,
    children: [
      { name: '子形态A', type: 1 },
      { name: '子形态B', type: 4 },
    ],
  },
]
const signalTypesB = [
  { type: 1, signals: ['多', '空', 'NA'] },
  { type: 2, signals: ['临界点提醒', 'NA'] },
  { type: 4, signals: ['NA'] },
]

test('dataset B: mixed-type children get their own enums and ids', () => {
  const { schema, uiSchema, formData } = buildArtifacts(indicatorsB, signalTypesB)
  const items = schema.properties.indicators.items
  expect(items).toHaveLength(2)
  expect(items[1].properties.children.items[0].properties.signal.enum).toEqual(['多', '空', 'NA'])
  expect(items[1].properties.children.items[1].properties.signal.enum).toEqual(['NA'])
  expect(uiSchema.indicators.items[1].children.items).toHaveLength(2)
  checkFormData(indicatorsB, formData.indicators, { next: 0 })
  expect(formData.indicators[1].children.map((c) => c.id)).toEqual([2, 3])
})

const indicatorsC = [{ name: '量能过滤', type: 4 }]
const signalTypesC = [{ type: 4, signals: ['NA', '等待'] }]

test('dataset C: single minimal indicator', () => {
  const { schema, formData } = buildArtifacts(indicatorsC, signalTypesC)
  expect(schema.properties.indicators.items).toHaveLength(1)
  expect(schema.properties.indicators.items[0].properties.signal.enum).toEqual(['NA', '等待'])
  expect(formData.indicators).toEqual([{ id: 0, name: '量能过滤' }])
})

// Issue #8: source rows are closed structs — an unknown key fails the run
// naming the row and the key, instead of silently generating a form
// without that field.
const indicatorsD = [{ name: '加权均线', type: 2, weight: 3 }]

test('dataset D: unknown indicator key fails with row name and key', () => {
  expect(() => buildArtifacts(indicatorsD, signalTypesB)).toThrow(
    'unknown key weight for indicator "加权均线"'
  )
})

test('dataset D: child rows are validated too', () => {
  const withChild = [
    { name: '形态组合', type: 1, children: [{ name: '子形态', type: 4, window: 5 }] },
  ]
  expect(() => buildArtifacts(withChild, signalTypesB)).toThrow(
    'unknown key window for indicator "子形态"'
  )
})

test('dataset E: unknown signal-type key fails with type and key', () => {
  const badTypes = [{ type: 2, signals: ['多'], description: 'known ignore', unit: '%' }]
  expect(() => buildArtifacts(indicatorsB, badTypes)).toThrow(
    'unknown key unit for signal type 2'
  )
})
