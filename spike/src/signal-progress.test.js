import { expect, test } from 'vitest'
import { signalProgress } from './signal-progress'
import initialFormData from '@config/out/formData.json'

// Flat formData with one indicator row per given signal value.
const flat = (signals) => ({
  indicators: signals.map((s, i) => ({ id: i, name: `row ${i}`, signal: s })),
})

test('initial formData: 12 rows, none filled', () => {
  expect(signalProgress(initialFormData)).toEqual({ total: 12, filled: 0 })
})

test('NA counts as filled', () => {
  expect(signalProgress(flat(['NA', '等待']))).toEqual({ total: 2, filled: 2 })
})

test('children count toward total and filled', () => {
  const formData = JSON.parse(JSON.stringify(initialFormData))
  formData.indicators[4].children[0].signal = '多'
  expect(signalProgress(formData)).toEqual({ total: 12, filled: 1 })
})

test('empty-string signal is unfilled; missing indicators guard', () => {
  expect(signalProgress(flat([''])).filled).toBe(0)
  expect(signalProgress({})).toEqual({ total: 0, filled: 0 })
})
