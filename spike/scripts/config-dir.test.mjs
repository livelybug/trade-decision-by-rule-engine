// config-dir.test.mjs — issue #92 acceptance guard: the live 配置集 lives in
// spike/config/ alone — the four YAMLs + color.backup.json at top level, the
// five generated JSONs in a gitignored out/ (predev/prebuild/pretest regen),
// and no live reference left to the two retired locations
// (docs/FRD/sample-data, spike/src/generated; git history excepted).
// Exemptions: docs/adr/** (ADRs record decisions at decision time and are
// never rewritten) and this file (it names the retired paths to guard them).
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const spike = fileURLToPath(new URL('..', import.meta.url))
const docs = join(repo, 'docs')

test('layout: spike/config/ holds the 配置集, both retired locations are gone', () => {
  // out/ is a regen product, not a checked-in file — only the five sources count
  expect(readdirSync(join(spike, 'config')).filter((entry) => entry !== 'out').sort()).toEqual([
    'color.backup.json',
    'color.yaml',
    'indicator.yaml',
    'rules.yaml',
    'signal-type.yaml',
  ])
  expect(existsSync(join(spike, 'src', 'generated'))).toBe(false)
  expect(existsSync(join(docs, 'FRD', 'sample-data'))).toBe(false)
})

test('defaults: no-arg gen:ui-schemas writes the five JSONs into spike/config/out/', () => {
  const run = spawnSync(process.execPath, ['./scripts/gen-ui-schemas.mjs'], { cwd: spike, encoding: 'utf8' })
  expect(run.status).toBe(0)
  expect(run.stdout).toContain('wrote schema.json, uiSchema.json, formData.json, rules.json, signal-type.json')
  expect(run.stdout).toContain(join('config', 'out'))
  expect(readdirSync(join(spike, 'config', 'out')).sort()).toEqual([
    'formData.json',
    'rules.json',
    'schema.json',
    'signal-type.json',
    'uiSchema.json',
  ])
})

test('pre-hooks: predev/prebuild/pretest regen the 配置集 before every entry point', () => {
  const pkg = JSON.parse(readFileSync(join(spike, 'package.json'), 'utf8'))
  expect(pkg.scripts.predev).toBe('npm run gen:ui-schemas')
  expect(pkg.scripts.prebuild).toBe('npm run gen:ui-schemas')
  expect(pkg.scripts.pretest).toBe('npm run gen:ui-schemas')
})

test('out/ is ignored: config/out is regenerable, never tracked', () => {
  const check = spawnSync('git', ['check-ignore', 'config/out/schema.json'], { cwd: spike, encoding: 'utf8' })
  expect(check.status).toBe(0)
})

// Text files only; skip deps and regen products (.git, node_modules, dist,
// out/) — a stale reference counts only in maintained code or docs.
const TEXT_EXT = new Set(['.js', '.jsx', '.mjs', '.json', '.md', '.yaml', '.yml', '.html', '.css'])
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'out'])

function walk(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(join(dir, entry.name)))
    } else if (TEXT_EXT.has(extname(entry.name))) {
      files.push(join(dir, entry.name))
    }
  }
  return files
}

test('no live reference to the retired locations remains in spike/ or docs/', () => {
  const self = fileURLToPath(import.meta.url)
  const adrDir = join(docs, 'adr')
  const stale = /src\/generated|\.\.\/generated|sample-data/
  const hits = []
  for (const file of [...walk(spike), ...walk(docs)]) {
    if (file === self || file.startsWith(adrDir)) continue
    for (const [lineNo, line] of readFileSync(file, 'utf8').split('\n').entries()) {
      if (stale.test(line)) hits.push(`${file.slice(repo.length + 1)}:${lineNo + 1}: ${line.trim()}`)
    }
  }
  expect(hits).toEqual([])
})
