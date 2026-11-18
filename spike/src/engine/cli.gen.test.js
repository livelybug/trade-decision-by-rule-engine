// cli.gen.test.js — 生成的 rules.json 语义验证（原 tests/rule-verify/
// trade-fixed.gen.test.js，issue #18 语义 + #38 移植）：#17 生成器产出的
// config/out/rules.json 在此被直接引用（不做副本——副本会静默漂移，验证对象必须
// 是生成物本身），配 sample_config/gen/ 手写样例输入（指标名与 indicator.yaml 一致）
// 逐场景实跑，验证 ADR 0001 已定语义：多数决 ≥2 容忍 1 票反向、任何等待一票否决、
// 无命中默认等待（fail-closed）；#85 起无方向的否决（不能多/不能空）升为结论、
// Forecast 未就绪在无多数无否决时升为结论、无方向无否决时 临界点提醒 信息性结论
// （未就绪仍不否决已成多数，#86 决策 a——多数场景 Forecast 未就绪 照常 多）。NA =
// 不适用不是票（#86）：样例输入不再携带 NA 叶子，聚合空 children（整组不适用）只投
// default；未填行 = {}（#86 mapper 未填形态）：零票，空枚举经宽门并入全枚举并集
// ——input-not-ready 的 连续 4 根同向线 即其钉（树中省略该行）。期望输出与
// README「Generated rules.json verification（issue #18）」同步维护；一条命令的复现
// 方式亦记录在该节。指标行序 = indicator.yaml 序（直接指标先、聚合后）。
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const run = promisify(execFile)
const engineDir = fileURLToPath(new URL('./', import.meta.url))
const j = o => JSON.stringify(o, null, 2) + '\n'
const GEN_RULES = '../../config/out/rules.json'   // 生成物原件，单一事实来源
// [场景, 输入, 期望输出] —— 除双触发外全部逐字节断言
const cases = [
  ['多数决：2多1空 → 多（≥2 容忍 1 票反向）', 'input-majority.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'S&R(支撑阻力)': 'NA', 'Forecast': '未就绪', 'overall': '多' }],
  ['任何等待一票否决：t5 等待 + S&R 一致等待 → 综合 等待', 'input-wait-veto.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': '等待',
      'S&R(支撑阻力)': '等待', 'Forecast': '未就绪', 'overall': '等待' }],
  ['S&R 否决升为结论：不能多 → 2多多数被否 → 综合 不能多', 'input-no-long.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'S&R(支撑阻力)': '不能多', 'Forecast': '未就绪', 'overall': '不能多' }],
  ['S&R 否决升为结论：不能空 → 2空多数被否 → 综合 不能空', 'input-no-short.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'S&R(支撑阻力)': '不能空', 'Forecast': '未就绪', 'overall': '不能空' }],
  ['无多数 + Forecast 未就绪 → 综合 未就绪（#85）', 'input-not-ready.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空',
      'S&R(支撑阻力)': 'NA', 'Forecast': '未就绪', 'overall': '未就绪' }],
  ['无方向无否决 → 临界点提醒 信息性结论（1多1空 均无多数）', 'input-no-hit.json',
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒',
      'S&R(支撑阻力)': 'NA', 'Forecast': '未就绪', 'overall': '临界点提醒' }],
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
// derive 互斥）。它只投一票；#85 起无方向的否决升为结论，故综合恒随竞态胜者
// （落在不能多 → 综合 不能多；落在不能空 → 综合 不能空），不再落回 等待。竞态
// 仍只被「接受」、不被「依赖」：断言两值集合 + 综合 = S&R 自身值，不断言单次落点。
test('生成的 rules.json：S&R 双触发 → 否决升为结论，综合 = 竞态值（不能空|不能多）', async () => {
  const { stdout } = await run(process.execPath,
    ['cli.js', 'sample_config/gen/input-sr-double.json', GEN_RULES, 'default/signal-type.json'],
    { cwd: engineDir })
  const tree = JSON.parse(stdout)
  expect(['不能空', '不能多']).toContain(tree['S&R(支撑阻力)'])
  expect(tree.overall).toBe(tree['S&R(支撑阻力)'])       // #85：否决升为结论，综合随竞态胜者
  tree['S&R(支撑阻力)'] = '不能空|不能多'                   // 归一竞态值后整树比对
  tree.overall = '不能空|不能多'
  expect(tree).toEqual(
    { 'EMA89 + DKX': '多', 'HHHL / LHLL': '空', '连续 4 根同向线': '临界点提醒',
      'S&R(支撑阻力)': '不能空|不能多', 'Forecast': '未就绪', 'overall': '不能空|不能多' })
})
