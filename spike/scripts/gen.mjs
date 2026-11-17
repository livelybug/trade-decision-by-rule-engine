// gen chain: gen:colors then gen:ui-schemas, with optional [sourceDir] [outDir].
// `npm run gen -- [sourceDir] [outDir]` (spike/) or `node scripts/gen.mjs [sourceDir] [outDir]`
// equals:
//   npm run gen:colors -- [sourceDir]
//   npm run gen:ui-schemas -- [sourceDir] [outDir]
// No args -> both steps use their shipped defaults (docs/FRD/sample-data -> src/generated).
// Inputs: argv[2] = optional sourceDir (both steps), argv[3] = optional outDir (step 2 only).
// Success: both steps run, exit 0. Failure: exit with the first failing step's exit code.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const steps = [
  ['assign-colors.mjs', ...process.argv.slice(2, 3)],
  ['gen-ui-schemas.mjs', ...process.argv.slice(2, 4)],
]
for (const [script, ...args] of steps) {
  const { status } = spawnSync(process.execPath, [join(here, script), ...args], {
    stdio: 'inherit',
  })
  if (status !== 0) process.exit(status ?? 1)
}
