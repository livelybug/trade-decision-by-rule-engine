// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { SignalForm } from './SignalForm'

afterEach(cleanup)

// The fieldset of the array item whose prefilled (disabled) name input matches.
const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')
const optionLabels = (fieldset) =>
  within(fieldset)
    .getAllByRole('option')
    .map((o) => o.textContent)

test('type-2 indicator: dropdown shows Chinese options, empty until touched', () => {
  render(<SignalForm />)
  const fs = itemFieldset('EMA89 + DKX')
  expect(within(fs).getByRole('combobox').value).toBe('')
  expect(optionLabels(fs)).toEqual(['', '多', '空', 'NA', '等待'])
})

test('type-1 integrator rows take no signal input: no own combobox', () => {
  render(<SignalForm />)
  for (const name of ['S&R(支撑阻力)', 'Forecast']) {
    const fs = itemFieldset(name)
    // Comboboxes of nested children (inside _children_ fieldsets) don't count.
    const own = within(fs)
      .queryAllByRole('combobox')
      .filter((s) => !s.closest("fieldset[id*='_children_']"))
    expect(own, name).toHaveLength(0)
  }
})

test('type-5 indicator: only its allowed options render', () => {
  render(<SignalForm />)
  expect(optionLabels(itemFieldset('MAs flatten or oscillate no trade'))).toEqual([
    '',
    'NA',
    '等待',
  ])
})

test('type-3 indicator: 临界点提醒 enum renders', () => {
  render(<SignalForm />)
  expect(optionLabels(itemFieldset('连续 4 根同向线'))).toEqual(['', '临界点提醒', 'NA'])
})

test('children render with their own constrained options', () => {
  render(<SignalForm />)
  expect(optionLabels(itemFieldset('No short fall close to S'))).toEqual([
    '',
    '不能空',
    '不能多',
    'NA',
    '等待',
  ])
  expect(optionLabels(itemFieldset('SL too small'))).toEqual(['', 'NA', '未就绪'])
})

test('script-owned fields: id hidden, name disabled', () => {
  render(<SignalForm />)
  const fs = itemFieldset('EMA89 + DKX')
  expect(fs.querySelector('input[type="hidden"]').value).toBe('0')
  expect(within(fs).getByDisplayValue('EMA89 + DKX').disabled).toBe(true)
})

test('name/signal keys hidden: no label elements render, only values', () => {
  render(<SignalForm />)
  const fs = itemFieldset('EMA89 + DKX')
  expect(fs.querySelectorAll('label')).toHaveLength(0)
})

test('lists locked: no add/remove/order/submit buttons render', () => {
  render(<SignalForm />)
  expect(screen.queryAllByRole('button')).toHaveLength(0)
})
