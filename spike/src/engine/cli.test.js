// cli.test.js — CLI 契约（#38）：3 参调用（均可选），stdout 与旧
// tests/rule-verify/trade-fixed.js 逐字节相同；三文件契约（ADR 0002）不变。
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const run = promisify(execFile)
const engineDir = fileURLToPath(new URL('./', import.meta.url))

test('端到端：零参与带参运行 stdout 逐字节 = 期望输出', async () => {
  const expected = JSON.stringify({
    macd: '多', rsi: '空', boll: '多', vol: '等待', overall: '等待',
  }, null, 2) + '\n'
  const zeroArg = await run(process.execPath, ['cli.js'], { cwd: engineDir })
  expect(zeroArg.stdout).toBe(expected)
  const explicit = await run(process.execPath, ['cli.js', '', 'default/rules.json', 'default/signal-type.json'], { cwd: engineDir })
  expect(explicit.stdout).toBe(expected)
})
