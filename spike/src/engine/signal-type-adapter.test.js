import { expect, test } from 'vitest'
import { toEngineSignalType } from './signal-type-adapter'

// #80：UI 侧 signalType 是富形状 [{type, signals: [{word, class}]}]，class 仅供着色；
// 引擎要的是纯字符串形状 [{type, signals: [string]}]。toEngineSignalType 做形状适配：
// 富对象取 word、丢 class，字符串原样透传（同一 signals 数组内混用两种形状合法）。
// 两个消费者：UI 内存中调 runEngine 前转换、cli.js 的默认第三参。输入不被改动。

// 镜像 src/generated/signal-type.json 的富形状（type 4/5 词汇与 2/3 重复，略）。
const rich = [
  { type: 1, signals: [] },
  {
    type: 2,
    signals: [
      { word: '多', class: 'long' },
      { word: '空', class: 'short' },
      { word: 'NA', class: 'neutral' },
      { word: '等待', class: 'not-ready' },
    ],
  },
  {
    type: 3,
    signals: [
      { word: '临界点提醒', class: 'neutral' },
      { word: 'NA', class: 'neutral' },
    ],
  },
  {
    type: 6,
    signals: [
      { word: 'NA', class: 'neutral' },
      { word: '未就绪', class: 'not-ready' },
    ],
  },
]

test('富形状 {word, class} → 引擎字符串形状：type 与顺序保留，class 全部丢弃', () => {
  expect(toEngineSignalType(rich)).toStrictEqual([
    { type: 1, signals: [] },
    { type: 2, signals: ['多', '空', 'NA', '等待'] },
    { type: 3, signals: ['临界点提醒', 'NA'] },
    { type: 6, signals: ['NA', '未就绪'] },
  ])
})

// 已是引擎形状（src/engine/default/signal-type.json）则原样透传；type 1 空 signals 一并钉住。
test('字符串数组透传：已是引擎形状的输入返回深度相等结果（含 type 1 空 signals）', () => {
  const engineShaped = [
    { type: 1, signals: [] },
    { type: 2, signals: ['多', '空', 'NA', '等待'] },
    { type: 3, signals: ['临界点提醒', 'NA'] },
    { type: 4, signals: ['不能空', '不能多', 'NA', '等待'] },
    { type: 5, signals: ['NA', '等待'] },
    { type: 6, signals: ['NA', '未就绪'] },
  ]
  expect(toEngineSignalType(engineShaped)).toStrictEqual(engineShaped)
})

test('混合形状：同一 signals 数组内字符串与 {word, class} 并存', () => {
  expect(
    toEngineSignalType([{ type: 2, signals: ['多', { word: 'NA', class: 'neutral' }] }])
  ).toStrictEqual([{ type: 2, signals: ['多', 'NA'] }])
})

// UI 保留富形状原对象用于着色，适配器不得改动输入。
test('不改动输入：调用后原富形状数组保持不变', () => {
  const before = structuredClone(rich)
  toEngineSignalType(rich)
  expect(rich).toStrictEqual(before)
})
