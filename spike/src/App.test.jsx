// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react'
import App from './App'

afterEach(cleanup)

const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')
const selectOf = (name) => within(itemFieldset(name)).getByRole('combobox')

test('banner: progress and conclusion update live as signals are entered', () => {
  render(<App />)
  const progress = screen.getByRole('status')
  expect(progress.textContent).toBe('0/ 12')
  expect(screen.getByText('未输入').className).toContain('off')

  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } })
  expect(progress.textContent).toBe('1/ 12')
  expect(screen.getByText('做多').className).toContain('long')

  fireEvent.change(selectOf('HHHL / LHLL'), { target: { value: '1' } })
  expect(progress.textContent).toBe('2/ 12')
  expect(screen.getByText('观望').className).toContain('neutral')
})

test('banner: short majority wins once short-class signals outnumber long', () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多 → long
  fireEvent.change(selectOf('No short fall close to S'), { target: { value: '1' } }) // 不能多 → short
  fireEvent.change(selectOf('No long up close to R'), { target: { value: '1' } }) // 不能多 → short
  expect(screen.getByText('做空').className).toContain('short')
  expect(screen.getByRole('status').textContent).toBe('3/ 12')
})

test('reset: confirm modal states the cost, cancel keeps data, confirm restores initial', () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } })

  fireEvent.click(screen.getByText('重置'))
  expect(screen.getByText('重置全部信号？')).toBeTruthy()
  expect(document.getElementById('modal-desc').textContent).toBe(
    '此操作将清空 1 个已填信号，全部行回到初始值，且无法撤销。'
  )

  fireEvent.click(screen.getByText('取消'))
  expect(screen.queryByText('重置全部信号？')).toBeNull()
  expect(selectOf('EMA89 + DKX').value).toBe('0')
  expect(screen.getByRole('status').textContent).toBe('1/ 12')

  fireEvent.click(screen.getByText('重置'))
  fireEvent.click(screen.getByText('确认重置'))
  expect(screen.queryByText('重置全部信号？')).toBeNull()
  expect(selectOf('EMA89 + DKX').value).toBe('')
  expect(screen.getByRole('status').textContent).toBe('0/ 12')
  expect(screen.getByText('未输入')).toBeTruthy()
})

test('rules panel: toggle reveals the hit-rules list', () => {
  render(<App />)
  const btn = screen.getByText('命中规则')
  expect(screen.queryByText('方向性多数派')).toBeNull()
  fireEvent.click(btn)
  expect(screen.getByText('方向性多数派')).toBeTruthy()
  expect(btn.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(btn)
  expect(screen.queryByText('方向性多数派')).toBeNull()
})

// #82：结论横幅的颜色同样只来自配置（class → color token），内联下发。
test('banner conclusion color: long 做多 → red, short-majority 做空 → green', () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多 → long
  expect(screen.getByText('做多').style.color).toBe('red')

  fireEvent.change(selectOf('No short fall close to S'), { target: { value: '1' } }) // 不能多 → short
  fireEvent.change(selectOf('No long up close to R'), { target: { value: '1' } }) // 不能多 → short
  expect(screen.getByText('做空').style.color).toBe('green')
})

test('banner conclusion color: tie 观望 → grey; 未输入 keeps no inline color', () => {
  render(<App />)
  expect(screen.getByText('未输入').style.color).toBe('')

  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多 → long
  fireEvent.change(selectOf('HHHL / LHLL'), { target: { value: '1' } }) // 空 → short, tie
  expect(screen.getByText('观望').style.color).toBe('grey')
})

// #82 验收：App.css 里不再残留写死的信号值颜色映射——按枚举下标着色的
// select 规则与 .concl-word 的类着色规则都删掉，颜色只由配置内联下发。
// .concl-word.off 留下（未输入是 UI 态，不是信号类）。
test('App.css keeps no hardcoded signal-color mapping', () => {
  // jsdom 下 import.meta.url 不是 file: URL，vitest 又把 CSS import 桩成空串，
  // 故按 vitest 进程 cwd（spike/）直读源文件。
  const css = readFileSync('src/App.css', 'utf8')
  expect(css).not.toContain('option:checked[value=')
  expect(css).not.toMatch(/\.concl-word\.(long|short|neutral)\b/)
  expect(css).toContain('.concl-word.off')
})
