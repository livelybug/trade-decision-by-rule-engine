// @vitest-environment jsdom
// rollup-mixed.test.jsx — #42 验收 4：子行以不同方向录入时，聚合行（type 1）
// 只读展示引擎派生词。live 配置集唯一的混合方向用例（S&R 的 eq-1 双派生）
// 是规则竞态，由 SignalForm.test.jsx 覆盖；这里取两个确定性混合用例：
//   Case A（mixed-direction 夹具）：快线/慢线=多、摆动=空 → 计票 {多:2, 空:1}
//     → rule 2 的 多 derive（gte ≥2）顶着对立票仍命中 → 方向 行 .rollup=多
//     （red），同屏对立子行 摆动 的 select 仍持 空。
//   Case B（3-level 夹具）：动能=多、头肩=不能空、双顶=不能多 → 形态 全体
//     一致 derive 不命中 → default NA（grey）；波段 计票不成向 → default
//     等待（orange）——对立票拦住派生，行回落节点默认词。
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { load } from 'js-yaml'
import { SignalForm } from './SignalForm'
import { runEngine } from './engine/index.js'
import { toFacts } from './to-facts.js'
import { toEngineSignalType } from './engine/signal-type-adapter.js'
import { buildArtifacts } from '../scripts/gen-ui-schemas.mjs'

afterEach(cleanup)

// e2e 夹具集 → 四件套（进程内从提交的 yamls 构建，不读 out/，
// 同 mapper-acceptance.test.js / gen-coverage.test.mjs 的约定）。
// NOTE：jsdom 下 Vite 会把 `new URL(字面量, import.meta.url)` 静态改写成
// 资产 URL（按 document.location 解析）——路径须走 fileURLToPath 拼 join。
const srcDir = dirname(fileURLToPath(import.meta.url))
const fixture = (set, file) =>
  load(readFileSync(join(srcDir, '..', 'scripts', 'e2e', set, file), 'utf8'))
const loadSet = (set) =>
  buildArtifacts(
    fixture(set, 'indicator.yaml'),
    fixture(set, 'signal-type.yaml'),
    fixture(set, 'rules.yaml'),
    fixture(set, 'color.yaml')
  )

// 行名 → 词：就地写回叶子 signal（组行递归；未列名叶子保持未录入，
// 同 scripts/e2e.mjs 的填充约定——空串/缺 signal 均不产生票）
const fillLeaves = (rows, words) => {
  for (const row of rows) {
    if (row.children) fillLeaves(row.children, words)
    else if (words[row.name] !== undefined) row.signal = words[row.name]
  }
}

// The fieldset of the array item whose prefilled (disabled) name input matches.
const itemFieldset = (name) => screen.getByDisplayValue(name).closest('fieldset')

// 填叶子 → 引擎 → 连 tree 一起交给 SignalForm（schema/uiSchema 用夹具产物
// 覆盖 live 默认，这正是夹具集进表单的方式）；返回 tree 供引擎值点检。
const renderWithEngine = async (set, words) => {
  const artifacts = loadSet(set)
  const filled = structuredClone(artifacts.formData)
  fillLeaves(filled.indicators, words)
  const { tree } = await runEngine(
    toFacts(filled),
    artifacts.rules,
    toEngineSignalType(artifacts.signalType)
  )
  render(
    <SignalForm
      schema={artifacts.schema}
      uiSchema={artifacts.uiSchema}
      value={filled}
      tree={tree}
    />
  )
  return tree
}

// #42 验收4 Case A：gte 派生顶着对立票命中——聚合展示 多，对立子行可见
test('Case A（mixed-direction）：方向 .rollup=多(red)，摆动 select 仍持 空', async () => {
  const tree = await renderWithEngine('mixed-direction', {
    快线: '多',
    慢线: '多',
    摆动: '空',
  })
  expect(tree['方向']).toBe('多')
  const rollup = within(itemFieldset('方向')).getByText('多', { selector: '.rollup' })
  expect(rollup.style.color).toBe('red') // 多 → long → red
  // 对立子行同屏可见：RJSF option value 是下标，选中项 label 是词
  const swing = within(itemFieldset('摆动')).getByRole('combobox')
  expect(swing.selectedOptions[0].textContent).toBe('空')
})

// #42 验收4 Case B：对立票拦住派生——两层聚合各回节点默认词
test('Case B（3-level）：形态 .rollup=NA(grey)，波段 .rollup=等待(orange)', async () => {
  const tree = await renderWithEngine('3-level', {
    动能: '多',
    头肩: '不能空',
    双顶: '不能多',
  })
  expect(tree['波段']).toEqual({ signal: '等待', 形态: 'NA' })
  const shape = within(itemFieldset('形态')).getByText('NA', { selector: '.rollup' })
  expect(shape.style.color).toBe('grey') // NA → neutral → grey
  const swingBand = within(itemFieldset('波段')).getByText('等待', { selector: '.rollup' })
  expect(swingBand.style.color).toBe('orange') // 等待 → not-ready → orange
})
