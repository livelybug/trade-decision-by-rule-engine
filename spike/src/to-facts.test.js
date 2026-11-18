import { expect, test } from 'vitest'
import { toFacts } from './to-facts'
import initialFormData from '@config/out/formData.json'

// Flat formData with one indicator row per given signal value (uniform leaf type 2).
const flat = (signals) => ({
  indicators: signals.map((s, i) => ({ id: i, type: 2, name: `row ${i}`, signal: s })),
})

// FRD 完整样例（docs/FRD/charcters/map-input-to-raw-nested-facts.md）：全部已录入，
// 含嵌套 children；每行 type 对齐真实 formData（组行 type 1，叶子按指标各型）。
const frdFull = {
  indicators: [
    { id: 0, type: 2, name: 'EMA89 + DKX', signal: '空' },
    { id: 1, type: 2, name: 'HHHL / LHLL', signal: '多' },
    { id: 2, type: 3, name: '连续 4 根同向线', signal: '临界点提醒' },
    { id: 3, type: 2, name: 'Dows 123', signal: '空' },
    {
      id: 4,
      type: 1,
      name: 'S&R(支撑阻力)',
      children: [
        { id: 5, type: 4, name: 'No short fall close to S', signal: '等待' },
        { id: 6, type: 4, name: 'No long up close to R', signal: 'NA' },
      ],
    },
    { id: 7, type: 5, name: 'MAs flatten or oscillate no trade', signal: '等待' },
    { id: 8, type: 5, name: 'HTF(+1) MAs flatten or oscillate no trade', signal: '等待' },
    {
      id: 9,
      type: 1,
      name: 'Forecast',
      children: [
        { id: 10, type: 6, name: 'Expected price movement', signal: 'NA' },
        { id: 11, type: 6, name: 'SL too small', signal: '未就绪' },
      ],
    },
  ],
}

test('初始 formData：全部未录入，叶子皆为 {}，组子行直挂组键（无 children 包装）', () => {
  expect(toFacts(initialFormData)).toStrictEqual({
    signals: {
      'EMA89 + DKX': {},
      'HHHL / LHLL': {},
      '连续 4 根同向线': {},
      'Dows 123': {},
      'S&R(支撑阻力)': {
        'No short fall close to S': {},
        'No long up close to R': {},
      },
      'MAs flatten or oscillate no trade': {},
      'HTF(+1) MAs flatten or oscillate no trade': {},
      Forecast: { 'Expected price movement': {}, 'SL too small': {} },
    },
  })
})

// 规格文档的输入→输出示例：部分填写（嵌套已录、另有未录入行与 NA 不适用行）。
// 已录叶子 = {signal, type}；type 只落在已录叶子上，未录入/NA 行整叶 {}。
test('部分填写：已录叶子含 type，嵌套子行直挂组键；未录入/NA 行皆映射为 {}', () => {
  const partial = {
    indicators: [
      { id: 1, type: 2, name: 'HHHL / LHLL', signal: '多' },
      {
        id: 4,
        type: 1,
        name: 'S&R(支撑阻力)',
        children: [
          { id: 5, type: 4, name: 'No short fall close to S', signal: '等待' },
          { id: 6, type: 4, name: 'No long up close to R', signal: 'NA' },
        ],
      },
      { id: 7, type: 5, name: 'MAs flatten or oscillate no trade' },
    ],
  }
  expect(toFacts(partial)).toStrictEqual({
    signals: {
      'HHHL / LHLL': { signal: '多', type: 2 },
      'S&R(支撑阻力)': {
        'No short fall close to S': { signal: '等待', type: 4 },
        'No long up close to R': {},
      },
      'MAs flatten or oscillate no trade': {},
    },
  })
})

// NA = 不适用，不是一张票：同未录入映射为 {}。这是映射层唯一的硬编码
// 枚举字面量（FRD 无枚举转换表规则的唯一文档化例外，#86）。
// signal 值原样直传（未知词不翻译）；type 随已录叶子透传（引擎缺 type 即
// throw），未录/NA 不带 type。
test('signal 值原样直传（NA 除外）：NA 同未录入映射为 {}；type 随已录叶子透传', () => {
  expect(toFacts(flat(['多', 'NA', 'unknown value']))).toStrictEqual({
    signals: {
      'row 0': { signal: '多', type: 2 },
      'row 1': {},
      'row 2': { signal: 'unknown value', type: 2 },
    },
  })
})

test('空串 signal 视为未录入（不带 type）；空入参守卫', () => {
  expect(
    toFacts({
      indicators: [
        { id: 0, type: 2, name: 'row 0', signal: '' },
        { id: 1, type: 2, name: 'row 1', signal: '多' },
      ],
    }),
  ).toStrictEqual({
    signals: { 'row 0': {}, 'row 1': { signal: '多', type: 2 } },
  })
  expect(toFacts({})).toStrictEqual({ signals: {} })
})

test('FRD 完整样例映射为键控嵌套 facts 1：已录叶含 type，组子行直挂', () => {
  expect(toFacts(frdFull)).toStrictEqual({
    signals: {
      'EMA89 + DKX': { signal: '空', type: 2 },
      'HHHL / LHLL': { signal: '多', type: 2 },
      '连续 4 根同向线': { signal: '临界点提醒', type: 3 },
      'Dows 123': { signal: '空', type: 2 },
      'S&R(支撑阻力)': {
        'No short fall close to S': { signal: '等待', type: 4 },
        'No long up close to R': {},
      },
      'MAs flatten or oscillate no trade': { signal: '等待', type: 5 },
      'HTF(+1) MAs flatten or oscillate no trade': { signal: '等待', type: 5 },
      Forecast: {
        'Expected price movement': {},
        'SL too small': { signal: '未就绪', type: 6 },
      },
    },
  })
})
