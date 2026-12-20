// Generates indicator.values.yaml (issue #101) next to indicator.yaml: every
// source row plus the top binding, each carrying every signal word it can
// take. Reads indicator.yaml + signal-type.yaml only. Leaf rows take their
// type's signal list verbatim (NA included); aggregates and the top binding
// take the recursive leaf union (depth-first, first-appearance order, deduped).
// Fail-closed, reusing gen-ui-schemas' checks so error messages match. Run via
// `npm run gen:dispatch_indicator_values` (spike/) or
// `node spike/scripts/gen-dispatch-indicator-values.mjs [sourceDir]` (repo root).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dump, load } from 'js-yaml'
import {
  checkIndicatorKeys,
  checkIndicatorNames,
  leafTypeUnion,
  splitTopBinding,
} from './gen-ui-schemas.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const OUTPUT_FILE = 'indicator.values.yaml'
const SET_DIRS = [
  join(scriptDir, '..', 'config'),
  join(scriptDir, 'config', '1-flat'),
  join(scriptDir, 'config', '2-nested'),
  join(scriptDir, 'config', '3-sub-aggregates'),
  join(scriptDir, 'e2e', '3-level'),
  join(scriptDir, 'e2e', '4-level'),
  join(scriptDir, 'e2e', 'mixed-direction'),
]

// Scalar for block context via js-yaml so quoting matches YAML rules; a
// multi-line dump (block scalar) would break the line writer, so quote those.
function scalar(value) {
  const text = dump(value).replace(/\n$/, '')
  return text.includes('\n') ? JSON.stringify(value) : text
}

// Flow-array element: js-yaml does not quote commas/brackets outside flow
// context, so quote any string that would break the `[...]` list.
function flowScalar(value) {
  if (typeof value === 'string' && (value === '' || /[,[\]{}]/.test(value))) {
    return JSON.stringify(value)
  }
  return scalar(value)
}

function rowValues(row, signalsByType) {
  if (!signalsByType.has(row.type)) {
    throw new Error(`unknown signal type ${row.type} for "${row.name}"`)
  }
  if (row.children) return [...leafTypeUnion(row.children, signalsByType)]
  return signalsByType.get(row.type)
}

// Closed row shape: scalar fields in source key order, `values` as a flow
// array immediately after `type`, `children` as a nested block list, `rule`
// on its own line. Pins key order and byte-stable output.
function emitRow(row, signalsByType, base) {
  const pad = ' '.repeat(base)
  const keyPad = ' '.repeat(base + 2)
  const lines = []
  let first = true
  const put = (key, text) => {
    lines.push(`${first ? `${pad}- ` : keyPad}${key}: ${text}`)
    first = false
  }
  const values = rowValues(row, signalsByType)
  for (const key of Object.keys(row)) {
    if (key === 'children') {
      lines.push(`${keyPad}children:`)
      first = false
      for (const child of row.children) {
        lines.push(...emitRow(child, signalsByType, base + 4))
      }
    } else if (key === 'type') {
      put('type', scalar(row.type))
      lines.push(`${keyPad}values: [${values.map(flowScalar).join(', ')}]`)
    } else {
      put(key, scalar(row[key]))
    }
  }
  return lines
}

export function buildIndicatorValues(indicators, signalTypes) {
  const rows = splitTopBinding(indicators)
  checkIndicatorKeys(rows)
  checkIndicatorNames(rows)
  const signalsByType = new Map(signalTypes.map((t) => [t.type, t.signals]))
  const lines = rows.flatMap((row) => emitRow(row, signalsByType, 0))
  const topValues = [...leafTypeUnion(rows, signalsByType)].map(flowScalar).join(', ')
  lines.push('- rule: 1', `  values: [${topValues}]`)
  return lines.join('\n') + '\n'
}

function generate(sourceDir) {
  const indicators = load(readFileSync(join(sourceDir, 'indicator.yaml'), 'utf8'))
  const signalTypes = load(readFileSync(join(sourceDir, 'signal-type.yaml'), 'utf8'))
  const text = buildIndicatorValues(indicators, signalTypes)
  writeFileSync(join(sourceDir, OUTPUT_FILE), text)
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const dirs = process.argv[2] ? [resolve(process.argv[2])] : SET_DIRS
  for (const dir of dirs) {
    generate(dir)
    console.log(`wrote ${OUTPUT_FILE} to ${dir}`)
  }
}
