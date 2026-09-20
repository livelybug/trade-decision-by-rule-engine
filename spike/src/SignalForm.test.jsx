// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { SignalForm } from './SignalForm'

afterEach(cleanup)

// The fieldset of the array item whose prefilled name input matches.
const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')
const radioLabels = (fieldset) =>
  within(fieldset)
    .getAllByRole('radio')
    .map((r) => r.labels[0].textContent.trim())

test('type-1 indicator: radios show Chinese labels, NA prefilled', () => {
  render(<SignalForm />)
  const fs = itemFieldset('EMA89 + DKX')
  expect(radioLabels(fs)).toEqual(['多', '空', 'NA', '等待'])
  expect(within(fs).getByRole('radio', { name: 'NA' }).checked).toBe(true)
})

test('type-4 indicator: only its allowed options render', () => {
  render(<SignalForm />)
  expect(radioLabels(itemFieldset('MAs flatten or oscillate no trade'))).toEqual([
    'NA',
    '等待',
  ])
})

test('type-2 indicator: 临界点提醒 enum renders', () => {
  render(<SignalForm />)
  expect(radioLabels(itemFieldset('连续 4 根同向线'))).toEqual(['临界点提醒', 'NA'])
})

test('children render with their own constrained options', () => {
  render(<SignalForm />)
  expect(radioLabels(itemFieldset('No short fall close to S'))).toEqual([
    '不能空',
    '不能多',
    'NA',
    '等待',
  ])
})

test('lists locked: no add/remove/order buttons, only submit', () => {
  render(<SignalForm />)
  const buttons = screen.getAllByRole('button')
  expect(buttons).toHaveLength(1)
  expect(buttons[0].textContent).toBe('Submit')
})
