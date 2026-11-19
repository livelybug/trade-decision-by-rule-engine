// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react'
import { SignalForm } from './SignalForm'
import initialFormData from '@config/out/formData.json'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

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

test('onChange debugs the mapped facts alongside formData', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
  render(<SignalForm />)
  fireEvent.change(within(itemFieldset('EMA89 + DKX')).getByRole('combobox'), {
    target: { value: '1' }, // 空
  })
  expect(debug).toHaveBeenCalledWith('formData', expect.objectContaining({ indicators: expect.any(Array) }))
  expect(debug).toHaveBeenCalledWith('facts', expect.objectContaining({
    signals: expect.objectContaining({ 'EMA89 + DKX': { signal: '空', type: 2 } }),
  }))
})

test('controlled usage: onChange still debugs mapped facts and forwards formData', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
  const onChange = vi.fn()
  render(<SignalForm value={initialFormData} onChange={onChange} />)
  fireEvent.change(within(itemFieldset('EMA89 + DKX')).getByRole('combobox'), {
    target: { value: '1' }, // 空
  })
  expect(debug).toHaveBeenCalledWith('facts', expect.objectContaining({
    signals: expect.objectContaining({ 'EMA89 + DKX': { signal: '空', type: 2 } }),
  }))
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ indicators: expect.any(Array) }))
})

// #82：选中值的颜色只来自配置（word → class → color token），由组件内联下发；
// 不再靠 CSS 按下拉下标着色。DOM option value 仍是 RJSF indexed 下标。
test('select color from config: t2 多 (index 0) → red', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('EMA89 + DKX')).getByRole('combobox')
  fireEvent.change(select, { target: { value: '0' } })
  expect(select.style.color).toBe('red')
})

test('select color from config: t3 临界点提醒 (index 0) → grey, not red', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('连续 4 根同向线')).getByRole('combobox')
  fireEvent.change(select, { target: { value: '0' } })
  expect(select.style.color).toBe('grey')
})

test('select color from config: t4 child 不能空 (index 0) → red', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('No short fall close to S')).getByRole('combobox')
  fireEvent.change(select, { target: { value: '0' } })
  expect(select.style.color).toBe('red')
})

test('select color from config: t5 等待 (index 1) → orange', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('MAs flatten or oscillate no trade')).getByRole('combobox')
  fireEvent.change(select, { target: { value: '1' } })
  expect(select.style.color).toBe('orange')
})

test('select color from config: t6 未就绪 (index 1) → orange', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('SL too small')).getByRole('combobox')
  fireEvent.change(select, { target: { value: '1' } })
  expect(select.style.color).toBe('orange')
})

test('empty select carries no inline color', () => {
  render(<SignalForm />)
  const select = within(itemFieldset('EMA89 + DKX')).getByRole('combobox')
  expect(select.style.color).toBe('')
})
