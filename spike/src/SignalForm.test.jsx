// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react'
import { SignalForm } from './SignalForm'
import initialFormData from '@config/out/formData.json'
import { runEngine } from './engine/index.js'
import { toFacts } from './to-facts.js'
import { toEngineSignalType } from './engine/signal-type-adapter.js'
import rules from '@config/out/rules.json'
import signalTypes from '@config/out/signal-type.json'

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

// #42：type-1 聚合行无自身信号输入，信号词是引擎派生只读展示 —— span.rollup
// 落在该行 fieldset 内（词 → 配置色内联；NA→neutral→grey，未就绪→not-ready→orange）。
test('type-1 aggregate rows take no signal input: no own combobox, rollup span from tree', () => {
  render(<SignalForm tree={{ 'S&R(支撑阻力)': 'NA', Forecast: '未就绪' }} />)
  for (const name of ['S&R(支撑阻力)', 'Forecast']) {
    const fs = itemFieldset(name)
    // Comboboxes of nested children (inside _children_ fieldsets) don't count.
    const own = within(fs)
      .queryAllByRole('combobox')
      .filter((s) => !s.closest("fieldset[id*='_children_']"))
    expect(own, name).toHaveLength(0)
    const span = fs.querySelector('.rollup')
    expect(span, name).not.toBeNull()
    expect(span.textContent, name).toBe(name === 'S&R(支撑阻力)' ? 'NA' : '未就绪')
    expect(span.style.color, name).toBe(name === 'S&R(支撑阻力)' ? 'grey' : 'orange')
  }
})

test('leaf rows never get a rollup span', () => {
  render(<SignalForm tree={{ 'S&R(支撑阻力)': 'NA', Forecast: '未就绪', 'EMA89 + DKX': '多' }} />)
  expect(itemFieldset('EMA89 + DKX').querySelector('.rollup')).toBeNull()
})

test('no tree: no rollup span anywhere (first engine answer not landed yet)', () => {
  render(<SignalForm />)
  expect(document.querySelectorAll('.rollup')).toHaveLength(0)
})

test('unknown word: span renders uncolored (CSS muted fallback)', () => {
  render(<SignalForm tree={{ 'S&R(支撑阻力)': '外星词' }} />)
  const span = itemFieldset('S&R(支撑阻力)').querySelector('.rollup')
  expect(span.textContent).toBe('外星词')
  expect(span.style.color).toBe('')
})

// #42 竞态：S&R 的 不能空/不能多 两条 derive 阈值同为 eq 1，混合录入两条都
// 命中（同优先级，次序不定）——展示词必是二者之一，绝不第三个词。
test('race: mixed fill derives one of the two fired words, never a third', async () => {
  const filled = structuredClone(initialFormData)
  const sr = filled.indicators.find((row) => row.name === 'S&R(支撑阻力)')
  sr.children[0].signal = '不能空'
  sr.children[1].signal = '不能多'
  const { tree } = await runEngine(toFacts(filled), rules, toEngineSignalType(signalTypes))
  render(<SignalForm value={filled} tree={tree} />)
  expect(['不能空', '不能多']).toContain(itemFieldset('S&R(支撑阻力)').querySelector('.rollup').textContent)
})

// #42 回归：tree 常在挂载后才到（App 的引擎首答是异步的）。Form 内部按
// deepEquals 复用 registry——模板若闭包 tree 则永远「相等」，旧模板（闭包
// null）被一直沿用，span 永不出现。模板必须身份稳定、活数据走 formContext。
test('late tree: spans appear after mount, not only at mount', () => {
  const { rerender } = render(<SignalForm />)
  expect(document.querySelectorAll('.rollup')).toHaveLength(0)
  rerender(<SignalForm tree={{ 'S&R(支撑阻力)': 'NA', Forecast: '未就绪' }} />)
  expect(itemFieldset('S&R(支撑阻力)').querySelector('.rollup').textContent).toBe('NA')
  expect(itemFieldset('S&R(支撑阻力)').querySelector('.rollup').style.color).toBe('grey')
  expect(itemFieldset('Forecast').querySelector('.rollup').textContent).toBe('未就绪')
  expect(itemFieldset('Forecast').querySelector('.rollup').style.color).toBe('orange')
})

// #99：聚合子树无已填叶子 → 引擎树值 undefined → 行空白（无 span，非 default
// 词）；填一条子行后该聚合照常出派生词，未填的聚合（Forecast）同屏仍空白。
test('no-input aggregate (#99): blank row, no span; filled aggregate shows its word', async () => {
  const pristine = await runEngine(toFacts(initialFormData), rules, toEngineSignalType(signalTypes))
  const { rerender } = render(<SignalForm value={initialFormData} tree={pristine.tree} />)
  expect(document.querySelectorAll('.rollup')).toHaveLength(0)

  const filled = structuredClone(initialFormData)
  const sr = filled.indicators.find((row) => row.name === 'S&R(支撑阻力)')
  sr.children[0].signal = '不能空'
  const reran = await runEngine(toFacts(filled), rules, toEngineSignalType(signalTypes))
  rerender(<SignalForm value={filled} tree={reran.tree} />)
  expect(itemFieldset('S&R(支撑阻力)').querySelector('.rollup').textContent).toBe('不能空')
  expect(itemFieldset('Forecast').querySelector('.rollup')).toBeNull()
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
