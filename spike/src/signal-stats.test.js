import { expect, test } from 'vitest'
import { signalStats } from './signal-stats'
import initialFormData from '@config/out/formData.json'

// Flat formData with one indicator row per given signal value.
const flat = (signals) => ({
  indicators: signals.map((s, i) => ({ id: i, name: `row ${i}`, signal: s })),
})

test('initial formData: 12 rows, none filled, no conclusion', () => {
  expect(signalStats(initialFormData)).toEqual({ total: 12, filled: 0, conclusion: null })
})

test('two long-class signals (多 + 不能空) conclude long', () => {
  expect(signalStats(flat(['多', '不能空']))).toEqual({ total: 2, filled: 2, conclusion: 'long' })
})

test('多 vs 空 tie concludes neutral', () => {
  expect(signalStats(flat(['多', '空']))).toEqual({ total: 2, filled: 2, conclusion: 'neutral' })
})

test('short majority (空 + 不能多) concludes short despite neutral rows', () => {
  expect(signalStats(flat(['空', '不能多', '多', '观望']))).toEqual({
    total: 4,
    filled: 4,
    conclusion: 'short',
  })
})

test('only neutral-class filled: filled > 0, conclusion neutral', () => {
  expect(signalStats(flat(['NA', '等待', '临界点提醒', 'unknown value']))).toEqual({
    total: 4,
    filled: 4,
    conclusion: 'neutral',
  })
})

test('children count toward total and filled', () => {
  const formData = JSON.parse(JSON.stringify(initialFormData))
  formData.indicators[4].children[0].signal = '多'
  expect(signalStats(formData)).toEqual({ total: 12, filled: 1, conclusion: 'long' })
})

test('empty-string signal is unfilled; missing indicators guard', () => {
  expect(signalStats(flat([''])).filled).toBe(0)
  expect(signalStats({})).toEqual({ total: 0, filled: 0, conclusion: null })
})

// #82：横幅文案词（做多/做空/观望）不在配置的 signal-type 里 → 兜底 neutral，不计多空票。
test('banner labels 做多/做空 are not signal words: neutral, not votes', () => {
  expect(signalStats(flat(['做多']))).toEqual({ total: 1, filled: 1, conclusion: 'neutral' })
  expect(signalStats(flat(['做空']))).toEqual({ total: 1, filled: 1, conclusion: 'neutral' })
})

test('not-ready word 未就绪: filled but no vote → neutral', () => {
  expect(signalStats(flat(['未就绪']))).toEqual({ total: 1, filled: 1, conclusion: 'neutral' })
})
