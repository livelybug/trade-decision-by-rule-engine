import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'

const script = fileURLToPath(new URL('./gen-dispatch-indicator-values.mjs', import.meta.url))
const dirUrl = (path) => fileURLToPath(new URL(path, import.meta.url))
const OUTPUT = 'indicator.values.yaml'

const SETS = [
  ['live', dirUrl('../config')],
  ['1-flat', dirUrl('./config/1-flat')],
  ['2-nested', dirUrl('./config/2-nested')],
  ['3-sub-aggregates', dirUrl('./config/3-sub-aggregates')],
  ['3-level', dirUrl('./e2e/3-level')],
  ['4-level', dirUrl('./e2e/4-level')],
  ['mixed-direction', dirUrl('./e2e/mixed-direction')],
]

const valuesByName = (text) => {
  const rows = load(text)
  const map = {}
  const walk = (list) => {
    for (const row of list) {
      if (row.name) map[row.name] = row.values
      if (row.children) walk(row.children)
    }
  }
  walk(rows)
  map['<top>'] = rows.at(-1).values
  return map
}

test('no-arg run fails with usage requiring <sourceDir>', () => {
  const res = spawnSync(process.execPath, [script], { encoding: 'utf8' })
  expect(res.status).toBe(1)
  expect(res.stderr.trim()).toBe('usage: npm run gen:dispatch_indicator_values -- <sourceDir>')
  expect(res.stdout).toBe('')
})

test('each of the 7 sets in a tmp copy writes exactly that set, idempotently', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'gen-dispatch-values-'))
  try {
    const copies = SETS.map(([name, realDir]) => {
      const dir = join(tmp, name)
      cpSync(realDir, dir, { recursive: true })
      return { name, dir, before: readdirSync(dir).sort() }
    })

    // First run writes exactly its own set; the other copies stay untouched.
    const [firstSet, ...rest] = copies
    execFileSync(process.execPath, [script, firstSet.dir], { encoding: 'utf8' })
    expect(existsSync(join(firstSet.dir, OUTPUT))).toBe(true)
    for (const { name, dir } of rest) {
      expect(existsSync(join(dir, OUTPUT)), name).toBe(false)
    }
    for (const { dir } of rest) {
      execFileSync(process.execPath, [script, dir], { encoding: 'utf8' })
    }
    for (const { name, dir, before } of copies) {
      expect(existsSync(join(dir, OUTPUT)), name).toBe(true)
      expect(readdirSync(dir).sort(), name).toEqual([...before, OUTPUT].sort())
    }

    const first = {}
    for (const { name, dir } of copies) first[name] = readFileSync(join(dir, OUTPUT), 'utf8')

    expect(first['2-nested']).toBe(`- name: 趋势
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

    const live = valuesByName(first.live)
    expect(live['EMA89 + DKX']).toEqual(['多', '空', 'NA', '等待'])
    expect(live['S&R(支撑阻力)']).toEqual(['不能空', '不能多', 'NA', '等待'])
    expect(live['<top>']).toEqual(['多', '空', 'NA', '等待', '临界点提醒', '不能空', '不能多', '未就绪'])

    expect(valuesByName(first['1-flat'])['<top>']).toEqual(['多', '空', 'NA', '等待'])

    expect(valuesByName(first['2-nested'])['位置']).toEqual(['NA', '等待', '临界点提醒'])

    const sub = valuesByName(first['3-sub-aggregates'])
    expect(sub['波段']).toEqual(['多', '空', 'NA', '临界点提醒', '等待'])
    expect(sub['形态']).toEqual(['临界点提醒', 'NA', '等待'])

    const three = valuesByName(first['3-level'])
    expect(three['动能']).toEqual(['多', '空', 'NA', '等待'])
    expect(three['波段']).toEqual(['多', '空', 'NA', '等待', '不能空', '不能多'])
    expect(three['预测']).toEqual(['NA', '未就绪'])
    expect(three['<top>']).toEqual(['多', '空', 'NA', '等待', '不能空', '不能多', '未就绪'])

    const four = valuesByName(first['4-level'])
    expect(four['中继']).toEqual(['NA', '等待', '不能空', '不能多'])
    expect(four['波段']).toEqual(['多', '空', 'NA', '等待', '不能空', '不能多'])
    expect(four['预测']).toEqual(['NA', '未就绪'])

    const mixed = valuesByName(first['mixed-direction'])
    expect(mixed['快线']).toEqual(['多', '空', 'NA', '等待'])
    expect(mixed['方向']).toEqual(['多', '空', 'NA', '等待'])
    expect(mixed['<top>']).toEqual(['多', '空', 'NA', '等待'])

    // Top binding stays minimal: only rule: 1 + values.
    for (const { name, dir } of copies) {
      const rows = load(readFileSync(join(dir, OUTPUT), 'utf8'))
      const top = rows.at(-1)
      expect(Object.keys(top), name).toEqual(['rule', 'values'])
      expect(top.rule, name).toBe(1)
    }

    for (const { name, dir } of copies) {
      execFileSync(process.execPath, [script, dir], { encoding: 'utf8' })
      expect(readFileSync(join(dir, OUTPUT), 'utf8'), name).toBe(first[name])
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
