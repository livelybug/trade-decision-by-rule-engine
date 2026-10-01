// Issue #17 e2e: run the real generator script (file in → files out) against
// two extra yaml source sets — 3-level and 4-level nesting — and assert all
// four artifacts. Engine-side decision semantics are issue #18's scope.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const script = fileURLToPath(new URL('./gen-ui-schemas.mjs', import.meta.url))
const fixture = (name) => fileURLToPath(new URL(`./e2e/${name}`, import.meta.url))

const TOP_DECIDE = [
  {
    signal: '多',
    when: [
      { signal: '多', operator: 'greaterThanInclusive', value: 2 },
      { signal: '等待', operator: 'equal', value: 0 },
      { signal: '不能多', operator: 'equal', value: 0 },
      { signal: '未就绪', operator: 'equal', value: 0 },
    ],
  },
  {
    signal: '空',
    when: [
      { signal: '空', operator: 'greaterThanInclusive', value: 2 },
      { signal: '等待', operator: 'equal', value: 0 },
      { signal: '不能空', operator: 'equal', value: 0 },
      { signal: '未就绪', operator: 'equal', value: 0 },
    ],
  },
]

function generate(sourceDir) {
  const outDir = mkdtempSync(join(tmpdir(), 'gen-ui-schemas-'))
  execFileSync(process.execPath, [script, sourceDir, outDir], { encoding: 'utf8' })
  return outDir
}

function readOut(outDir, file) {
  return JSON.parse(readFileSync(join(outDir, file), 'utf8'))
}

// Both fixture sets share the same top decide shape and the same 预测 rule;
// they differ in how deep the 波段 branch nests (形态 → 头肩/双顶 vs
// 形态 → 中继 → 旗形/三角).
test('e2e 3-level: script emits all four artifacts, rules.json nests one level deep', () => {
  const outDir = generate(fixture('3-level'))
  try {
    expect(readdirSync(outDir).sort()).toEqual(['formData.json', 'rules.json', 'schema.json', 'uiSchema.json'])
    expect(readOut(outDir, 'rules.json')).toEqual({
      indicators: [
        {
          name: '波段',
          default: '等待',
          indicators: [
            {
              name: '形态',
              default: 'NA',
              derive: [
                { signal: '不能多', operator: 'equal', value: 1 },
                { signal: '不能空', operator: 'equal', value: 1 },
              ],
            },
          ],
          derive: [
            { signal: '多', operator: 'greaterThanInclusive', value: 2 },
            { signal: '空', operator: 'greaterThanInclusive', value: 2 },
          ],
        },
        {
          name: '预测',
          default: 'NA',
          derive: [{ signal: '未就绪', operator: 'greaterThanInclusive', value: 1 }],
        },
      ],
      top: { default: '等待', decide: TOP_DECIDE },
    })
    // The top binding takes no id; ids stay flat-sequential over form rows.
    expect(readOut(outDir, 'formData.json')).toEqual({
      indicators: [
        { id: 0, name: '趋势' },
        {
          id: 1,
          name: '波段',
          children: [
            { id: 2, name: '动能' },
            {
              id: 3,
              name: '形态',
              children: [
                { id: 4, name: '头肩' },
                { id: 5, name: '双顶' },
              ],
            },
          ],
        },
        {
          id: 6,
          name: '预测',
          children: [
            { id: 7, name: '目标位' },
            { id: 8, name: '止损' },
          ],
        },
      ],
    })
    // Aggregates (type 1) render no signal input at any depth.
    const schema = readOut(outDir, 'schema.json')
    expect(schema.properties.indicators.items).toHaveLength(3)
    expect(schema.properties.indicators.items[1].properties.signal).toBeUndefined()
    expect(schema.properties.indicators.items[1].properties.children.items[1].properties.signal).toBeUndefined()
    expect(schema.properties.indicators.items[1].properties.children.items[1].properties.children.items[0].properties.signal.enum).toEqual(['不能空', '不能多', 'NA', '等待'])
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})

test('e2e 4-level: rules.json nests two levels deep', () => {
  const outDir = generate(fixture('4-level'))
  try {
    expect(readOut(outDir, 'rules.json')).toEqual({
      indicators: [
        {
          name: '波段',
          default: '等待',
          indicators: [
            {
              name: '形态',
              default: 'NA',
              indicators: [
                {
                  name: '中继',
                  default: 'NA',
                  derive: [{ signal: '不能多', operator: 'equal', value: 1 }],
                },
              ],
              derive: [
                { signal: '等待', operator: 'equal', value: 1 },
                { signal: '不能多', operator: 'equal', value: 1 },
              ],
            },
          ],
          derive: [
            { signal: '多', operator: 'greaterThanInclusive', value: 2 },
            { signal: '空', operator: 'greaterThanInclusive', value: 2 },
          ],
        },
        {
          name: '预测',
          default: 'NA',
          derive: [{ signal: '未就绪', operator: 'greaterThanInclusive', value: 1 }],
        },
      ],
      top: { default: '等待', decide: TOP_DECIDE },
    })
    const formData = readOut(outDir, 'formData.json')
    expect(formData.indicators[1].children[1].children[0].children.map((c) => c.name)).toEqual(['旗形', '三角'])
    expect(formData.indicators[1].children[1].children[0].id).toBe(4)
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})

test('e2e: regeneration is idempotent (byte-identical artifacts)', () => {
  const first = generate(fixture('3-level'))
  const second = generate(fixture('3-level'))
  try {
    for (const file of readdirSync(first)) {
      expect(readFileSync(join(second, file), 'utf8'), file).toBe(readFileSync(join(first, file), 'utf8'))
    }
  } finally {
    rmSync(first, { recursive: true, force: true })
    rmSync(second, { recursive: true, force: true })
  }
})
