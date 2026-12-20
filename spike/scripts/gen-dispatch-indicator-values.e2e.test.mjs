import { execFileSync } from 'node:child_process'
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

const clearOutputs = () => {
  for (const [, dir] of SETS) rmSync(join(dir, OUTPUT), { force: true })
}

test('single [sourceDir] run writes only that set', () => {
  clearOutputs()
  const tmp = mkdtempSync(join(tmpdir(), 'gen-dispatch-values-'))
  const sourceDir = join(tmp, 'set')
  cpSync(dirUrl('./config/2-nested'), sourceDir, { recursive: true })
  try {
    const before = readdirSync(sourceDir).sort()
    execFileSync(process.execPath, [script, sourceDir], { encoding: 'utf8' })
    expect(readdirSync(sourceDir).sort()).toEqual([...before, OUTPUT].sort())
    expect(readFileSync(join(sourceDir, OUTPUT), 'utf8')).toBe(`- name: 趋势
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
    for (const [name, dir] of SETS) {
      expect(existsSync(join(dir, OUTPUT)), name).toBe(false)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('no-arg run regenerates all 7 sets, idempotently', () => {
  clearOutputs()
  try {
    execFileSync(process.execPath, [script], { encoding: 'utf8' })
    const first = {}
    for (const [name, dir] of SETS) {
      expect(existsSync(join(dir, OUTPUT)), name).toBe(true)
      first[name] = readFileSync(join(dir, OUTPUT), 'utf8')
    }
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
    for (const [name, dir] of SETS) {
      const rows = load(readFileSync(join(dir, OUTPUT), 'utf8'))
      const top = rows.at(-1)
      expect(Object.keys(top), name).toEqual(['rule', 'values'])
      expect(top.rule, name).toBe(1)
    }

    execFileSync(process.execPath, [script], { encoding: 'utf8' })
    for (const [name, dir] of SETS) {
      expect(readFileSync(join(dir, OUTPUT), 'utf8'), name).toBe(first[name])
    }
  } finally {
    clearOutputs()
  }
})
