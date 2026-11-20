// cli.samples.test.js — 样例全量回归（原 tests/rule-verify/trade-fixed.samples.test.js，
// #38 移植）：把 README「Expected outputs」的每次配对（cases 2–10）
// 实跑一遍，stdout 逐字节断言。样例 JSON 漂移或机制改动破坏样例，皆在此炸出并定位
// 到具体 case。期望输出与 README 同步维护（README 是文档源，本文件是其可执行锚）；
// 脚本默认三件套（default/rules.json + 内置输入 + default/signal-type.json）由 cli.test.js 端到端覆盖，
// 此处不重复。
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const run = promisify(execFile)
const engineDir = fileURLToPath(new URL('./', import.meta.url))
const j = o => JSON.stringify(o, null, 2) + '\n'
// [名称, CLI 参数, 期望输出] —— 与 README cases 2–10 一一对应；
// cases 2–7 三件套各自整体住在 pairings/N/（共享文件按 ADR 0002 逐份字节副本）
const cases = [
  ['case 2：input-rsi-long + rules-legacy', ['pairings/2/input-rsi-long.json', 'pairings/2/rules-legacy.json', 'pairings/2/signal-type-legacy.json'],
    { macd: 'long', rsi: 'long', boll: 'long', vol: 'long', overall: 'long' }],
  ['case 3：input-timing-probe + rules-legacy', ['pairings/3/input-timing-probe.json', 'pairings/3/rules-legacy.json', 'pairings/3/signal-type-legacy.json'],
    { macd: 'wait', rsi: 'wait', boll: 'long', vol: 'long', overall: 'long' }],
  ['case 4：input-nested + rules-nested', ['pairings/4/input-nested.json', 'pairings/4/rules-nested.json', 'pairings/4/signal-type-legacy.json'],
    { macd: 'long', rsi: 'short', boll: { signal: 'long', speed: 'long', range: 'wait' }, vol: 'long', overall: 'wait' }],
  ['case 5：input-nested-timing-probe + rules-nested', ['pairings/5/input-nested-timing-probe.json', 'pairings/5/rules-nested.json', 'pairings/5/signal-type-legacy.json'],
    { macd: 'wait', rsi: 'wait', boll: { signal: 'long', speed: 'long', range: 'long' }, vol: 'long', overall: 'long' }],
  ['case 6：input-nested-missing + rules-nested', ['pairings/6/input-nested-missing.json', 'pairings/6/rules-nested.json', 'pairings/6/signal-type-legacy.json'],
    { macd: 'long', rsi: 'long', boll: { signal: 'long', speed: 'long' }, vol: 'long', overall: 'long' }],  // range 子树缺席 → 空白（#99，此前 default wait）
  ['case 7：input-rsi-long + rules-nested', ['pairings/7/input-rsi-long.json', 'pairings/7/rules-nested.json', 'pairings/7/signal-type-legacy.json'],
    { macd: 'long', rsi: 'long', boll: { signal: 'long' }, vol: 'long', overall: 'long' }],  // speed/range 子树缺席 → 空白（#99，此前 default wait×2）
  ['case 8：sample_config/3', ['sample_config/3/input.json', 'sample_config/3/rules.json', 'sample_config/3/signal-type.json'],
    { macd: 'long', rsi: 'long', mom: { signal: 'long', trend: 'long', momentum: 'wait' }, overall: 'long' }],
  ['case 9：sample_config/4', ['sample_config/4/input.json', 'sample_config/4/rules.json', 'sample_config/4/signal-type.json'],
    { macd: 'long', boll: { signal: 'wait', speed: { signal: 'long', band: 'long' } }, vol: 'long', overall: 'long' }],
  ['case 10：sample_config/5（FRD 转写）', ['sample_config/5/input.json', 'sample_config/5/rules.json', 'sample_config/5/signal-type.json'],
    { 'EMA89 + DKX': '空', 'HHHL / LHLL': '多', '连续 4 根同向线': '临界点提醒', 'Dows 123': '空',
      'MAs flatten or oscillate no trade': '等待', 'HTF(+1) MAs flatten or oscillate no trade': '等待',
      'S&R(支撑阻力)': 'NA', 'Forecast': '未就绪', 'overall': '等待' }],
]
for (const [name, args, expected] of cases) {
  test(`样例 e2e：${name}`, async () => {
    const { stdout } = await run(process.execPath, ['cli.js', ...args], { cwd: engineDir })
    expect(stdout).toBe(j(expected))
  })
}
