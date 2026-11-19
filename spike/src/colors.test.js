import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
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

// 3-sub-aggregates 验收集：scripts/config/*/out/ 按约定不入库（#92），测试内
// 用真生成器 gen-ui-schemas 现场烘焙 out/signal-type.json（生成器只写 outDir，
// 不碰集合本身）。烘焙核对 bakeCheck 让期望与输入来自两个不同文件——生成物
// {word,class} 对 color.yaml 词表；烘焙错了在此抛错，不会被同源期望值掩盖。
const fixtureDir = new URL('../scripts/config/3-sub-aggregates/', import.meta.url)
const fixtureColorYamlText = readFileSync(new URL('color.yaml', fixtureDir), 'utf8')
const genUiSchemas = fileURLToPath(new URL('../scripts/gen-ui-schemas.mjs', import.meta.url))

function bakeFixture() {
  const outDir = mkdtempSync(join(tmpdir(), 'colors-3sub-'))
  try {
    const run = spawnSync(
      process.execPath,
      [genUiSchemas, fileURLToPath(fixtureDir), outDir],
      { encoding: 'utf8' },
    )
    if (run.status !== 0) throw new Error(run.stderr)
    return JSON.parse(readFileSync(join(outDir, 'signal-type.json'), 'utf8'))
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

// 烘焙核对：每对 {word, class} 必须与 color.yaml 词表一致。
function bakeCheck(baked, entries) {
  for (const { signals } of baked) {
    for (const { word, class: cls } of signals) {
      const source = entries.find((e) => e.words.includes(word))
      if (source?.class !== cls)
        throw new Error(`${word}: baked ${cls}, color.yaml 词表是 ${source?.class}`)
    }
  }
}

test('3-sub-aggregates 验收：真生成器烘焙 + 颜色跟词走，不跟下拉位置走', () => {
  const baked = bakeFixture()
  bakeCheck(baked, load(fixtureColorYamlText))
  const fixture = makeColorResolver(fixtureColorYamlText, baked)
  expect(fixture.wordColor('多')).toBe('red')
  expect(fixture.wordColor('空')).toBe('green')
  expect(fixture.wordColor('临界点提醒')).toBe('grey')
  expect(fixture.wordColor('NA')).toBe('grey')
  expect(fixture.wordColor('等待')).toBe('orange')
  // type 3 首词（临界点提醒）grey，type 2 首词（多）red——同是各自下拉的第一个词。
  const type2 = baked.find((t) => t.type === 2)
  const type3 = baked.find((t) => t.type === 3)
  expect(type3.signals[0].word).toBe('临界点提醒')
  expect(fixture.wordColor(type3.signals[0].word)).toBe('grey')
  expect(type2.signals[0].word).toBe('多')
  expect(fixture.wordColor(type2.signals[0].word)).toBe('red')
  // NA 落在 type 2/3/5 三处，处处 grey。
  expect(
    baked.filter((t) => t.signals.some((s) => s.word === 'NA')).map((t) => t.type),
  ).toEqual([2, 3, 5])
  expect(fixture.wordColor('NA')).toBe('grey')
})

// 抓错演示（变异）：烘焙物里把第一对的 class 写反，核对必须抛错——
// 证明 bakeCheck 真能失败，不是恒过。
test('bakeCheck 抓得住烘焙错误：class 写反即抛', () => {
  const baked = bakeFixture()
  const first = baked.flatMap((t) => t.signals)[0]
  first.class = first.class === 'long' ? 'short' : 'long'
  expect(() => bakeCheck(baked, load(fixtureColorYamlText))).toThrow(first.word)
})
