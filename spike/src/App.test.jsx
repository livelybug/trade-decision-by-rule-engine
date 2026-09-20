// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react'
import App from './App'

afterEach(cleanup)

const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')
const selectOf = (name) => within(itemFieldset(name)).getByRole('combobox')

test('banner: progress and conclusion update live as signals are entered', () => {
  render(<App />)
  const progress = screen.getByRole('status')
  expect(progress.textContent).toBe('0/ 11')
  expect(screen.getByText('未输入').className).toContain('off')

  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } })
  expect(progress.textContent).toBe('1/ 11')
  expect(screen.getByText('做多').className).toContain('long')

  fireEvent.change(selectOf('HHHL / LHLL'), { target: { value: '1' } })
  expect(progress.textContent).toBe('2/ 11')
  expect(screen.getByText('观望').className).toContain('neutral')
})

test('banner: short majority wins once short-class signals outnumber long', () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多 → long
  fireEvent.change(selectOf('No short fall close to S'), { target: { value: '1' } }) // 不能多 → short
  fireEvent.change(selectOf('No long up close to R'), { target: { value: '1' } }) // 不能多 → short
  expect(screen.getByText('做空').className).toContain('short')
  expect(screen.getByRole('status').textContent).toBe('3/ 11')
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
  expect(screen.getByRole('status').textContent).toBe('1/ 11')

  fireEvent.click(screen.getByText('重置'))
  fireEvent.click(screen.getByText('确认重置'))
  expect(screen.queryByText('重置全部信号？')).toBeNull()
  expect(selectOf('EMA89 + DKX').value).toBe('')
  expect(screen.getByRole('status').textContent).toBe('0/ 11')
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
