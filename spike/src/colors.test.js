import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { load } from 'js-yaml'
import { colors, makeColorResolver } from './colors'

// #82：UI 颜色只来自配置。word → class（out/signal-type.json 展平）→
// color token（color.yaml）。期望值全部是核对过两个配置文件后钉死的字面量：
// long→red [多, 不能空]，short→green [空]，neutral→grey [NA]，
// not-ready→orange [等待, 未就绪]。
test('active 配置集 wordColor 锚点：词 → class → 色', () => {
  expect(colors.wordColor('多')).toBe('red')
  expect(colors.wordColor('空')).toBe('green')
  expect(colors.wordColor('NA')).toBe('grey')
  expect(colors.wordColor('等待')).toBe('orange')
  expect(colors.wordColor('不能空')).toBe('red')
  expect(colors.wordColor('未就绪')).toBe('orange')
  expect(colors.wordColor('')).toBeUndefined()
  expect(colors.wordColor('unknown value')).toBeUndefined()
})

// color.yaml 四个 class 各自的色 token；未知 class → undefined。
test('active 配置集 classColor：四个 class 各归其色', () => {
  expect(colors.classColor('long')).toBe('red')
  expect(colors.classColor('short')).toBe('green')
  expect(colors.classColor('neutral')).toBe('grey')
  expect(colors.classColor('not-ready')).toBe('orange')
  expect(colors.classColor('nope')).toBeUndefined()
})

// out/signal-type.json type 6 的词：未就绪 → not-ready。
test('active 配置集 wordClassOf：词 → class', () => {
  expect(colors.wordClassOf('未就绪')).toBe('not-ready')
})

// 3-sub-aggregates 验收集（无 out/）：现场按 assign-colors 的口径拼 word→class
// ——每个 type 的词，配 color.yaml 里 words 含该词的 class。
const fixtureDir = new URL('../scripts/config/3-sub-aggregates/', import.meta.url)
const fixtureColorYamlText = readFileSync(new URL('color.yaml', fixtureDir), 'utf8')
const fixtureEntries = load(fixtureColorYamlText)
const fixtureSignalTypes = load(readFileSync(new URL('signal-type.yaml', fixtureDir), 'utf8')).map(
  (t) => ({
    type: t.type,
    signals: t.signals.map((word) => ({
      word,
      class: fixtureEntries.find((e) => e.words.includes(word)).class,
    })),
  }),
)

test('3-sub-aggregates 验收：颜色跟词走，不跟下拉位置走', () => {
  const fixture = makeColorResolver(fixtureColorYamlText, fixtureSignalTypes)
  expect(fixture.wordColor('多')).toBe('red')
  expect(fixture.wordColor('空')).toBe('green')
  expect(fixture.wordColor('临界点提醒')).toBe('grey')
  expect(fixture.wordColor('NA')).toBe('grey')
  expect(fixture.wordColor('等待')).toBe('orange')
  // type 3 首词（临界点提醒）grey，type 2 首词（多）red——同是各自下拉的第一个词。
  const type2 = fixtureSignalTypes.find((t) => t.type === 2)
  const type3 = fixtureSignalTypes.find((t) => t.type === 3)
  expect(type3.signals[0].word).toBe('临界点提醒')
  expect(fixture.wordColor(type3.signals[0].word)).toBe('grey')
  expect(type2.signals[0].word).toBe('多')
  expect(fixture.wordColor(type2.signals[0].word)).toBe('red')
  // NA 落在 type 2/3/5 三处，处处 grey。
  expect(
    fixtureSignalTypes.filter((t) => t.signals.some((s) => s.word === 'NA')).map((t) => t.type),
  ).toEqual([2, 3, 5])
  expect(fixture.wordColor('NA')).toBe('grey')
})
