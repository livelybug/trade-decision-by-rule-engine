// hit-rules.test.js — #43 hitRules 单元：fired events → 面板行（humanize 名称 +
// 配置条件摘要）。期望文本来自实测 runEngine 事件夹具与 config/out/rules.json。
import { expect, test } from 'vitest'
import { hitRules } from './hit-rules.js'
import rules from '@config/out/rules.json'

test('derived + trade events map to humanized names and config summaries', () => {
  const events = [
    { type: 'derived', params: { indicator: 'Forecast', signal: '未就绪' } },
    { type: 'trade', params: { action: '多' } },
  ]
  expect(hitRules(events, rules)).toEqual([
    { name: 'Forecast → 未就绪', cond: '未就绪 ≥ 1' },
    { name: '顶层综合 → 多', cond: '多 ≥ 2 且 等待 = 0 且 不能多 = 0' },
  ])
})

test('no events → empty list', () => {
  expect(hitRules([], rules)).toEqual([])
})

test('equal / lessThan operators in S&R derive and top decide', () => {
  const events = [
    { type: 'derived', params: { indicator: 'S&R(支撑阻力)', signal: '不能多' } },
    { type: 'trade', params: { action: '不能多' } },
  ]
  expect(hitRules(events, rules)).toEqual([
    { name: 'S&R(支撑阻力) → 不能多', cond: '不能多 = 1' },
    { name: '顶层综合 → 不能多', cond: '不能多 ≥ 1 且 空 < 2' },
  ])
})
