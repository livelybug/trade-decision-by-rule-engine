import { expect, test } from 'vitest'
import { toFacts } from './to-facts'
import initialFormData from './generated/formData.json'

// Flat formData with one indicator row per given signal value.
const flat = (signals) => ({
  indicators: signals.map((s, i) => ({ id: i, name: `row ${i}`, signal: s })),
})

// FRD 完整样例（docs/FRD/charcters/map-input-to-raw-nested-facts.md）：全部已录入，含嵌套 children。
const frdFull = {
  indicators: [
    { id: 0, name: 'EMA89 + DKX', signal: '空' },
    { id: 1, name: 'HHHL / LHLL', signal: '多' },
    { id: 2, name: '连续 4 根同向线', signal: '临界点提醒' },
    { id: 3, name: 'Dows 123', signal: '空' },
    {
      id: 4,
      name: 'S&R(支撑阻力)',
      children: [
        { id: 5, name: 'No short fall close to S', signal: '等待' },
        { id: 6, name: 'No long up close to R', signal: 'NA' },
      ],
    },
    { id: 7, name: 'MAs flatten or oscillate no trade', signal: '等待' },
    { id: 8, name: 'HTF(+1) MAs flatten or oscillate no trade', signal: '等待' },
    {
      id: 9,
      name: 'Forecast',
      children: [
        { id: 10, name: 'Expected price movement', signal: 'NA' },
        { id: 11, name: 'SL too small', signal: '未就绪' },
      ],
    },
  ],
}

test('初始 formData：全部未录入，叶子皆为 {}，树形与指标树一致', () => {
  expect(toFacts(initialFormData)).toStrictEqual({
    signals: {
      'EMA89 + DKX': {},
      'HHHL / LHLL': {},
      '连续 4 根同向线': {},
      'Dows 123': {},
      'S&R(支撑阻力)': {
        children: { 'No short fall close to S': {}, 'No long up close to R': {} },
      },
      'MAs flatten or oscillate no trade': {},
      'HTF(+1) MAs flatten or oscillate no trade': {},
      Forecast: { children: { 'Expected price movement': {}, 'SL too small': {} } },
    },
  })
})

// 规格文档的输入→输出示例：部分填写（嵌套已录、另有未录入行与 NA 不适用行）。
test('部分填写：嵌套已录 + 未录入/NA 行并存，两者皆映射为 {}', () => {
  const partial = {
    indicators: [
      { id: 1, name: 'HHHL / LHLL', signal: '多' },
      {
        id: 4,
        name: 'S&R(支撑阻力)',
        children: [
          { id: 5, name: 'No short fall close to S', signal: '等待' },
          { id: 6, name: 'No long up close to R', signal: 'NA' },
        ],
      },
      { id: 7, name: 'MAs flatten or oscillate no trade' },
    ],
  }
  expect(toFacts(partial)).toStrictEqual({
    signals: {
      'HHHL / LHLL': { signal: '多' },
      'S&R(支撑阻力)': {
        children: {
          'No short fall close to S': { signal: '等待' },
          'No long up close to R': {},
        },
      },
      'MAs flatten or oscillate no trade': {},
    },
  })
})

// NA = 不适用，不是一张票：同未录入映射为 {}。这是映射层唯一的硬编码
// 枚举字面量（FRD 无枚举转换表规则的唯一文档化例外，#86）。
test('signal 值原样直传（NA 除外）：NA 同未录入映射为 {}', () => {
  expect(toFacts(flat(['多', 'NA', 'unknown value']))).toStrictEqual({
    signals: {
      'row 0': { signal: '多' },
      'row 1': {},
      'row 2': { signal: 'unknown value' },
    },
  })
})

test('空串 signal 视为未录入；空入参守卫', () => {
  expect(toFacts({ indicators: [{ id: 0, name: 'row 0', signal: '' }] })).toStrictEqual({
    signals: { 'row 0': {} },
  })
  expect(toFacts({})).toStrictEqual({ signals: {} })
})

test('FRD 完整样例映射为键控嵌套 facts 1', () => {
  expect(toFacts(frdFull)).toStrictEqual({
    signals: {
      'EMA89 + DKX': { signal: '空' },
      'HHHL / LHLL': { signal: '多' },
      '连续 4 根同向线': { signal: '临界点提醒' },
      'Dows 123': { signal: '空' },
      'S&R(支撑阻力)': {
        children: {
          'No short fall close to S': { signal: '等待' },
          'No long up close to R': {},
        },
      },
      'MAs flatten or oscillate no trade': { signal: '等待' },
      'HTF(+1) MAs flatten or oscillate no trade': { signal: '等待' },
      Forecast: {
        children: {
          'Expected price movement': {},
          'SL too small': { signal: '未就绪' },
        },
      },
    },
  })
})
