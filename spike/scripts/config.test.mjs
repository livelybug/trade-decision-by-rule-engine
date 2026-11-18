// Locks the three manual demo sets of README's 手动体验 gen:ui-schemas section
// to the outcomes README promises: each set is copied to a temp dir and run
// through the real generator with an explicit outDir — the committed files
// (and the live src/generated) are never touched, so a run cannot clobber the
// shipped artifacts. The two backup-bearing sets additionally run the full gen
// chain with the API keys stripped: their color.yaml/color.backup.json derive
// from config-gen-color run outputs, so gen:colors must find the backup
// current — zero LLM calls — and leave every file byte-unchanged.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const genUiSchemas = fileURLToPath(new URL('./gen-ui-schemas.mjs', import.meta.url))
const assignColors = fileURLToPath(new URL('./assign-colors.mjs', import.meta.url))
const set = (name) => fileURLToPath(new URL(`./config/${name}`, import.meta.url))
const generated = fileURLToPath(new URL('../src/generated', import.meta.url))

const ARTIFACTS = ['schema.json', 'uiSchema.json', 'formData.json', 'rules.json', 'signal-type.json']

// out/ is the run's own product — everything else must stay byte-identical.
const bytesNow = (dir) =>
  Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file !== 'out')
      .map((file) => [file, readFileSync(join(dir, file), 'utf8')])
  )

// Copies a set to a temp dir — the committed files are never touched. out/ is
// skipped (same rule as bytesNow): an e2e run (#91) leaves regenerable
// leftovers there that would break the exact-readdir artifact assertions.
function copySet(name) {
  const dir = mkdtempSync(join(tmpdir(), 'config-'))
  cpSync(set(name), dir, { recursive: true, filter: (src) => basename(src) !== 'out' })
  return dir
}

// Runs the generator on a set copy with an explicit outDir inside it, exactly
// like the README command.
function runGenerator(name) {
  const dir = copySet(name)
  const before = bytesNow(dir)
  const run = spawnSync(process.execPath, [genUiSchemas, dir, join(dir, 'out')], { encoding: 'utf8' })
  return { dir, before, run }
}

test.each(['1-flat', '2-nested', '3-sub-aggregates'])(
  'set %s: gen:ui-schemas green with an explicit outDir, five artifacts, source and live generated untouched',
  (name) => {
    const liveBefore = bytesNow(generated)
    const { dir, before, run } = runGenerator(name)
    try {
      expect(run.status).toBe(0)
      expect(run.stdout).toContain('wrote schema.json, uiSchema.json, formData.json, rules.json, signal-type.json')
      expect(readdirSync(join(dir, 'out')).sort()).toEqual([...ARTIFACTS].sort())
      expect(bytesNow(dir)).toEqual(before)
      expect(bytesNow(generated)).toEqual(liveBefore)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
)

test('backup presence: 1-flat and 2-nested ship one, 3-sub-aggregates none', () => {
  expect(existsSync(join(set('1-flat'), 'color.backup.json'))).toBe(true)
  expect(existsSync(join(set('2-nested'), 'color.backup.json'))).toBe(true)
  expect(existsSync(join(set('3-sub-aggregates'), 'color.backup.json'))).toBe(false)
})

// The sets vary in indicator/rules content, not just backup presence, so the
// generated rules.json/schema.json take three distinct shapes: no aggregates /
// one derive aggregate / a nested sub-aggregate, at schema depth 1/2/3.
test('sets differ meaningfully: flat vs nested vs sub-aggregate artifacts', () => {
  const depth = (rows) =>
    1 + Math.max(...rows.map((row) => (row.properties.children ? depth(row.properties.children.items) : 0)))
  const artifactsOf = (name) => {
    const { dir, run } = runGenerator(name)
    try {
      expect(run.status).toBe(0)
      const read = (file) => JSON.parse(readFileSync(join(dir, 'out', file), 'utf8'))
      return { rules: read('rules.json'), schema: read('schema.json') }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const flat = artifactsOf('1-flat')
  const nested = artifactsOf('2-nested')
  const sub = artifactsOf('3-sub-aggregates')
  expect(flat.rules.indicators).toEqual([])
  expect(nested.rules.indicators).toHaveLength(1)
  expect(nested.rules.indicators[0].indicators).toBeUndefined()
  expect(sub.rules.indicators[0].indicators).toHaveLength(1)
  expect(depth(flat.schema.properties.indicators.items)).toBe(1)
  expect(depth(nested.schema.properties.indicators.items)).toBe(2)
  expect(depth(sub.schema.properties.indicators.items)).toBe(3)
})

// README: a backup-bearing set is also runnable through the full gen chain —
// offline, because the #74-derived backup is current.
test.each(['1-flat', '2-nested'])('set %s: full gen chain offline, backup current, files byte-unchanged', (name) => {
  const dir = copySet(name)
  const before = bytesNow(dir)
  const env = { ...process.env }
  delete env.LLM_API_KEY
  delete env.DEEPSEEK_API_KEY
  try {
    const colors = spawnSync(process.execPath, [assignColors, dir], { encoding: 'utf8', env })
    expect(colors.status).toBe(0)
    expect(colors.stdout).toContain('colors: assigned 0 new word(s), pruned 0 stale word(s)')
    expect(colors.stdout).toContain('colors: backup current')
    expect(bytesNow(dir)).toEqual(before)
    const schemas = spawnSync(process.execPath, [genUiSchemas, dir, join(dir, 'out')], { encoding: 'utf8', env })
    expect(schemas.status).toBe(0)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([...ARTIFACTS].sort())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
