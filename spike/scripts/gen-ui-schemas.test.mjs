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
const RADIO = { 'ui:widget': 'radio' }

// Every tuple item's signal enum must equal its type's signals, order-exact,
// recursing into children tuples.
function checkTuple(items, rows, where) {
  expect(items, where).toHaveLength(rows.length)
  rows.forEach((row, i) => {
    const item = items[i]
    expect(item.properties.signal.enum, `${where}[${i}] (${row.name})`).toEqual(
      signalsByType.get(row.type)
    )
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

// formData must cover every row (and child) with sequential ids and signal NA.
function checkFormData(rows, dataRows, prefix = '') {
  expect(dataRows).toHaveLength(rows.length)
  rows.forEach((row, i) => {
    const id = prefix ? `${prefix}.${i + 1}` : `${i + 1}`
    expect(dataRows[i], `${id} (${row.name})`).toMatchObject({
      id,
      name: row.name,
      signal: 'NA',
    })
    if (row.note) expect(dataRows[i].note).toBe(row.note)
    if (row.children) checkFormData(row.children, dataRows[i].children, id)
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

test('schema stays pure structure: no default key anywhere', () => {
  const { schema } = buildArtifacts(indicators, signalTypes)
  expect(findKeys(schema, 'default')).toEqual([])
})

test('formData covers all indicators and children, ids sequential, signal NA', () => {
  const { formData } = buildArtifacts(indicators, signalTypes)
  checkFormData(indicators, formData.indicators)
})

test('uiSchema: per-item entries match tuple length, radio everywhere, arrays locked', () => {
  const { uiSchema } = buildArtifacts(indicators, signalTypes)
  const top = uiSchema.indicators
  expect(top['ui:options']).toEqual(DISABLED)
  expect(top.items).toHaveLength(indicators.length)
  indicators.forEach((row, i) => {
    expect(top.items[i].signal, `items[${i}] (${row.name})`).toEqual(RADIO)
    if (row.children) {
      const childUi = top.items[i].children
      expect(childUi['ui:options']).toEqual(DISABLED)
      expect(childUi.items).toHaveLength(row.children.length)
      childUi.items.forEach((c) => expect(c.signal).toEqual(RADIO))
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
  checkFormData(indicatorsB, formData.indicators)
  expect(formData.indicators[1].children.map((c) => c.id)).toEqual(['2.1', '2.2'])
})

const indicatorsC = [{ name: '量能过滤', type: 4 }]
const signalTypesC = [{ type: 4, signals: ['NA', '等待'] }]

test('dataset C: single minimal indicator', () => {
  const { schema, formData } = buildArtifacts(indicatorsC, signalTypesC)
  expect(schema.properties.indicators.items).toHaveLength(1)
  expect(schema.properties.indicators.items[0].properties.signal.enum).toEqual(['NA', '等待'])
  expect(formData.indicators).toEqual([{ id: '1', name: '量能过滤', signal: 'NA' }])
})
