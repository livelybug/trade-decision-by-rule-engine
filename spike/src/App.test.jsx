// @vitest-environment jsdom
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import App from './App'
import { derivedOf } from './rollup-display'
import initialFormData from '@config/out/formData.json'
import signalTypes from '@config/out/signal-type.json'

afterEach(cleanup)

// #41：横幅结论 = 引擎对当前表单态的 overall（raw 词：多/空/等待/未就绪…），
// 异步接线（落盘前保留旧词）。引擎词与 <option> 文案同名，横幅断言一律以
// .concl-word 选择器收窄；颜色走 word → class → color 配置链（#82）。
const conclWord = (word) => screen.getByText(word, { selector: '.concl-word' })
const findConclWord = (word) => screen.findByText(word, { selector: '.concl-word' })

const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')
const selectOf = (name) => within(itemFieldset(name)).getByRole('combobox')
const rows = () => [...document.getElementById('rules-panel').querySelectorAll('.rule')]
// epic #19：旧静态占位文案在 spike/src 零残留（拆串书写以避开 grep 检查）
const PLACEHOLDER = ['方向性', '多数派'].join('')

test('banner: progress updates live; conclusion = engine overall (async)', async () => {
  render(<App />)
  const progress = screen.getByRole('status')
  expect(progress.textContent).toBe('0/ 10')
  expect(conclWord('未输入').className).toContain('off')

  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多
  expect(progress.textContent).toBe('1/ 10')
  // 一票 多 未达多数，Forecast 默认投 未就绪 → 橙（not-ready）
  expect((await findConclWord('未就绪')).style.color).toBe('orange')

  fireEvent.change(selectOf('HHHL / LHLL'), { target: { value: '1' } }) // 空
  expect(progress.textContent).toBe('2/ 10')
  // 多空各一票仍未达多数 → 未就绪 不变
  expect(conclWord('未就绪').style.color).toBe('orange')
})

test('banner color: two 多 reach majority → 多 red', async () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('Dows 123'), { target: { value: '0' } }) // 多
  expect((await findConclWord('多')).style.color).toBe('red')
})

test('banner color: S&R derive casts single 不能多 → green', async () => {
  render(<App />)
  fireEvent.change(selectOf('No short fall close to S'), { target: { value: '1' } }) // 不能多
  expect(screen.getByRole('status').textContent).toBe('1/ 10')
  expect((await findConclWord('不能多')).style.color).toBe('green')
})

test('banner color: lone 临界点提醒 propagates to overall → grey', async () => {
  render(<App />)
  fireEvent.change(selectOf('连续 4 根同向线'), { target: { value: '0' } }) // 临界点提醒
  expect((await findConclWord('临界点提醒')).style.color).toBe('grey')
})

// #42：聚合行（type 1）展示词随子行变更实时联动——词 = derivedOf(tree, 行名)，
// 色同走 word → class → color 配置链（不能多 → short → green；未就绪 →
// not-ready → orange）。不先断言 span 缺席：引擎首答在途是竞态，无树的确定
// 性用例由 SignalForm.test.jsx 覆盖。
test('aggregate rows update live as children change (#42)', async () => {
  render(<App />)
  fireEvent.change(selectOf('No short fall close to S'), { target: { value: '1' } }) // 不能多
  const sr = await within(itemFieldset('S&R(支撑阻力)')).findByText('不能多', {
    selector: '.rollup',
  })
  expect(sr.style.color).toBe('green')

  fireEvent.change(selectOf('SL too small'), { target: { value: '1' } }) // 未就绪
  const forecast = await within(itemFieldset('Forecast')).findByText('未就绪', {
    selector: '.rollup',
  })
  expect(forecast.style.color).toBe('orange')
})

// filled === 0 → 未输入（灰，UI 态）显式覆盖引擎默认：空表跑引擎会答
// 未就绪（Forecast 默认票），横幅不得被它顶掉。
test('未输入 override: zero filled keeps the banner gray even after the engine re-answers', async () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('Dows 123'), { target: { value: '0' } }) // 多
  await findConclWord('多') // 引擎首答已落盘（红）

  fireEvent.click(screen.getByText('重置'))
  fireEvent.click(screen.getByText('确认重置'))
  const word = conclWord('未输入')
  expect(word.className).toContain('off')
  expect(word.style.color).toBe('')
  // 空表重跑的引擎答（未就绪）不得出现在横幅——覆盖持续生效
  await waitFor(() =>
    expect(screen.queryByText('未就绪', { selector: '.concl-word' })).toBeNull()
  )
  expect(conclWord('未输入').className).toContain('off')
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
  expect(screen.getByRole('status').textContent).toBe('1/ 10')

  fireEvent.click(screen.getByText('重置'))
  fireEvent.click(screen.getByText('确认重置'))
  expect(screen.queryByText('重置全部信号？')).toBeNull()
  expect(selectOf('EMA89 + DKX').value).toBe('')
  expect(screen.getByRole('status').textContent).toBe('0/ 10')
  expect(conclWord('未输入')).toBeTruthy()
})

test('rules panel: toggle reveals the hit-rules list', () => {
  render(<App />)
  const btn = screen.getByText('命中规则')
  expect(document.getElementById('rules-panel')).toBeNull()
  expect(btn.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(btn)
  expect(document.getElementById('rules-panel')).toBeTruthy()
  expect(btn.getAttribute('aria-expanded')).toBe('true')
  expect(screen.queryByText(PLACEHOLDER)).toBeNull()
  fireEvent.click(btn)
  expect(document.getElementById('rules-panel')).toBeNull()
  expect(btn.getAttribute('aria-expanded')).toBe('false')
})

test('hit-rules panel: fired rules show humanized names and config summaries', async () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('Dows 123'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('SL too small'), { target: { value: '1' } }) // 未就绪
  await findConclWord('多')
  fireEvent.click(screen.getByText('命中规则'))
  await waitFor(() => expect(rows()).toHaveLength(2))
  expect(rows().map((r) => r.querySelector('.rule-name').textContent)).toEqual([
    'Forecast → 未就绪',
    '顶层综合 → 多',
  ])
  expect(rows().map((r) => r.querySelector('.rule-cond').textContent)).toEqual([
    '未就绪 ≥ 1',
    '多 ≥ 2 且 等待 = 0 且 不能多 = 0',
  ])
  expect(screen.queryByText(PLACEHOLDER)).toBeNull()
})

test('hit-rules panel: empty state when no rules fired', async () => {
  render(<App />)
  fireEvent.change(selectOf('EMA89 + DKX'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('Dows 123'), { target: { value: '0' } }) // 多
  fireEvent.change(selectOf('MAs flatten or oscillate no trade'), {
    target: { value: '1' },
  }) // 等待
  await findConclWord('等待')
  fireEvent.click(screen.getByText('命中规则'))
  expect(screen.getByText('暂无命中规则')).toBeTruthy()
  expect(rows()).toHaveLength(0)
})

// #41 验收：满填夹具下，UI 路径（真实表单事件 → App 内 runEngine）的横幅词
// === CLI 路径（同一夹具过 cli-form.js 子进程）的 tree.overall。
const run = promisify(execFile)
const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url))
const leavesOf = (rows, out = []) => {
  for (const row of rows) {
    if (row.children) leavesOf(row.children, out)
    else out.push(row)
  }
  return out
}
// 满填约定（同 cli-form.test.js / e2e）：每个叶子 = 其类型首个非 NA 词；
// signal-type.json 两种元素形状均合法，取 word。
const wordsByType = new Map(
  signalTypes.map((t) => [t.type, t.signals.map((w) => (typeof w === 'string' ? w : w.word))])
)
const firstNonNA = (type) => wordsByType.get(type).find((w) => w !== 'NA')

test('filled fixture: banner word matches the CLI overall for the same form state', async () => {
  const filled = structuredClone(initialFormData)
  for (const leaf of leavesOf(filled.indicators)) leaf.signal = firstNonNA(leaf.type)

  const tmp = mkdtempSync(join(tmpdir(), 'app41-'))
  try {
    const tmpFilled = join(tmp, 'formData.json')
    writeFileSync(tmpFilled, JSON.stringify(filled, null, 2) + '\n')
    const { stdout } = await run(
      process.execPath,
      ['src/cli-form.js', tmpFilled, 'config/out/rules.json', 'config/out/signal-type.json'],
      { cwd: dir('..') }
    )
    const cliOverall = JSON.parse(stdout).overall

    render(<App />)
    for (const leaf of leavesOf(initialFormData.indicators)) {
      const words = wordsByType.get(leaf.type)
      fireEvent.change(selectOf(leaf.name), {
        target: { value: String(words.indexOf(firstNonNA(leaf.type))) },
      })
    }
    // 组行（S&R / Forecast）不计入 total，满填叶子 = 10/10
    expect(screen.getByRole('status').textContent).toBe('10/ 10')
    // 横幅最终落定在 CLI 的综合结论词上（未出现即超时失败）
    await findConclWord(cliOverall)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

// #42 验收：满填夹具下，UI 聚合行（S&R / Forecast）展示词 === CLI 路径（同一
// 夹具过 cli-form.js 子进程）tree 的对应词（derivedOf 取值，不硬编码）。
test('filled fixture: aggregate spans match the CLI tree for the same form state (#42)', async () => {
  const filled = structuredClone(initialFormData)
  for (const leaf of leavesOf(filled.indicators)) leaf.signal = firstNonNA(leaf.type)

  const tmp = mkdtempSync(join(tmpdir(), 'app42-'))
  try {
    const tmpFilled = join(tmp, 'formData.json')
    writeFileSync(tmpFilled, JSON.stringify(filled, null, 2) + '\n')
    const { stdout } = await run(
      process.execPath,
      ['src/cli-form.js', tmpFilled, 'config/out/rules.json', 'config/out/signal-type.json'],
      { cwd: dir('..') }
    )
    const cliTree = JSON.parse(stdout)

    render(<App />)
    for (const leaf of leavesOf(initialFormData.indicators)) {
      const words = wordsByType.get(leaf.type)
      fireEvent.change(selectOf(leaf.name), {
        target: { value: String(words.indexOf(firstNonNA(leaf.type))) },
      })
    }
    // 聚合词最终落定在 CLI 树的对应词上（未出现即超时失败）
    for (const name of ['S&R(支撑阻力)', 'Forecast']) {
      await within(itemFieldset(name)).findByText(derivedOf(cliTree, name), {
        selector: '.rollup',
      })
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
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
