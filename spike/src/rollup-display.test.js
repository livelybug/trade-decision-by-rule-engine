// rollup-display.test.js — #42 derivedOf 单元：聚合行展示词取值。
//   tree 是 runEngine() 的嵌套镜像树：无已列名子聚合的聚合 → 标量；
//   有 → {signal, <子聚合>: 递归}。展示层只取该聚合自身一层的词。
import { expect, test } from 'vitest'
import { derivedOf } from './rollup-display.js'

test('scalar aggregate (live config shape): word passes through', () => {
  expect(derivedOf({ 'S&R(支撑阻力)': 'NA', overall: '未就绪' }, 'S&R(支撑阻力)')).toBe('NA')
})

test('nested sub-aggregate (3-level shape): {signal, …} unwraps to .signal', () => {
  const tree = { 波段: { signal: '等待', 形态: 'NA' }, overall: '等待' }
  expect(derivedOf(tree, '波段')).toBe('等待')
})

test('deep sub-aggregate (形态 under 波段): found by unique name, scalar returned', () => {
  const tree = { 波段: { signal: '等待', 形态: 'NA' }, overall: '等待' }
  expect(derivedOf(tree, '形态')).toBe('NA')
})

test('row absent from the tree → undefined', () => {
  expect(derivedOf({ Forecast: '未就绪' }, 'S&R(支撑阻力)')).toBeUndefined()
})

// #99：无输入聚合是树里值 undefined 的键（引擎 render 直接落 undefined；过
// JSON 则省略键，同上例形态）→ 空白。
test('no-input aggregate (#99): key present with value undefined → undefined', () => {
  expect(derivedOf({ 'S&R(支撑阻力)': undefined, Forecast: '未就绪' }, 'S&R(支撑阻力)')).toBeUndefined()
})

test('no tree yet (first engine answer in flight) → undefined', () => {
  expect(derivedOf(null, 'Forecast')).toBeUndefined()
})
