// cli.gen.test.js — 生成的 rules.json 语义验证（原 tests/rule-verify/
// trade-fixed.gen.test.js，issue #18 语义 + #38 移植）：#17 生成器产出的
// src/generated/rules.json 在此被直接引用（不做副本——副本会静默漂移，验证对象必须
// 是生成物本身），配 sample_config/gen/ 手写样例输入（指标名与 indicator.yaml 一致）
// 逐场景实跑，验证 ADR 0001 已定语义：多数决 ≥2 容忍 1 票反向、任何等待一票否决、
// 不能多/不能空/未就绪否决、无命中默认等待。期望输出与 README「Generated rules.json
// verification（issue #18）」同步维护；一条命令的复现方式亦记录在该节。指标行序 =
// indicator.yaml 序（直接指标先、聚合后）。
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const run = promisify(execFile)
const engineDir = fileURLToPath(new URL('./', import.meta.url))
const j = o => JSON.stringify(o, null, 2) + '\n'
const GEN_RULES = '../generated/rules.json'   // 生成物原件，单一事实来源
// [场景, 输入, 期望输出] —— 除双触发外全部逐字节断言
const cases = [
  ['多数决：2多1空 → 多（≥2 容忍 1 票反向）', 'input-majority.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': 'NA', 'Forecast': 'NA', 'overall': '多' }],
  ['任何等待一票否决：t5 过滤票 等待 → 综合 等待', 'input-wait-veto.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': '等待', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': 'NA', 'Forecast': 'NA', 'overall': '等待' }],
  ['S&R 否决：不能多 → 2多多数被否 → 综合 等待', 'input-no-long.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': '不能多', 'Forecast': 'NA', 'overall': '等待' }],
  ['S&R 否决：不能空 → 2空多数被否 → 综合 等待', 'input-no-short.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': '不能空', 'Forecast': 'NA', 'overall': '等待' }],
  ['Forecast 否决：未就绪 → 综合 等待', 'input-not-ready.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': 'NA', 'Forecast': '未就绪', 'overall': '等待' }],
  ['无规则命中 → top.default 等待（1多1空1NA 均无多数）', 'input-no-hit.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒', 'Dows 123': 'NA',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': 'NA', 'Forecast': 'NA', 'overall': '等待' }],
]
for (const [name, input, expected] of cases) {
  test(`生成的 rules.json：${name}`, async () => {
    const { stdout } = await run(process.execPath,
      ['cli.js', `sample_config/gen/${input}`, GEN_RULES, 'default/signal-type.json'],
      { cwd: engineDir })
    expect(stdout).toBe(j(expected))
  })
}
// S&R 双触发（不能空+不能多同时命中）：两条 derive 各 equal 1 同时为真、竞写
// 同一 fact —— S&R 自身值不定（已知竞态，rules.yaml 已声明接受，引擎要求同节点
// derive 互斥）。它只投一票：无论落在不能空还是不能多，该方向被否决；本输入
// 方向票 1多1空 均无多数，故综合恒为 等待。若方向有多数，综合会随竞态翻转
// ——竞态只被「接受」、不被「依赖」。
test('生成的 rules.json：S&R 双触发 → 综合 等待（已知竞态，S&R 值不定）', async () => {
  const { stdout } = await run(process.execPath,
    ['cli.js', 'sample_config/gen/input-sr-double.json', GEN_RULES, 'default/signal-type.json'],
    { cwd: engineDir })
  const tree = JSON.parse(stdout)
  expect(['不能空', '不能多']).toContain(tree['S&R(支撑阻力)'])
  tree['S&R(支撑阻力)'] = '不能空|不能多'                       // 归一竞态值后整树比对
  expect(tree).toEqual(
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒', 'Dows 123': 'NA',
      'MAs flatten or oscillate no trade': 'NA', 'HTF(+1) MAs flatten or oscillate no trade': 'NA',
      'S&R(支撑阻力)': '不能空|不能多', 'Forecast': 'NA', 'overall': '等待' })
})
