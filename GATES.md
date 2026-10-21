# Gates: #68 — one LLM call for all new words (behavior-preserving)

OWNS: spike/scripts/assign-colors.mjs, spike/scripts/assign-colors.test.mjs, GATES.md

Scope: `buildRubric(entries, words)` builds one batched prompt — the color.yaml
class/note rubric plus every todo word as a JSON array — asking the model to
answer a single JSON object (word→class, issue #68's input/output contract).
`assignColors` makes exactly one `llm(rubric)` call for all todo words, logs the
prompt and the raw answer (`colors: llm prompt` / `colors: llm answer`) before
fail-closed validation — unparseable JSON, a word it was not asked, a non-class
value, or a missing word all throw before anything is written. `makeLlm` raises
max_tokens for the batched answer; the llm contract drops its unused second
argument. File outputs (color.yaml, color.backup.json), the offline zero-call
paths, and the `colors: assigned/pruned/backup` log lines are unchanged. The
real-LLM gate sources the user-provided git-ignored `spike/.env` (LLM_API_KEY)
and runs the batched call against DeepSeek on a temp copy of the sample data —
the shipped `docs/FRD/sample-data` must stay untouched.

- [x] G1: this ledger states outcomes that can fail
  CHECK: node /home/burt/.claude/skills/unlazy/scripts/gate-lint.mjs GATES.md
  EXPECT: LINT OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=8d5565707ca0ae7fc47dc72ad945fc47090afb362c2567b9d3a2f177e7bf793e; exit=0; EXPECT=matched; output-sha256=48630b7361dd44ee870917b12c3d19b9d7bdea738aaca16bb04d4cab83b772d2; output-bytes=8; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-68; path=fc65d692474f/45 entries

- [x] G1: assign-colors test file is green with the batched-call tests — exactly one llm call carrying every todo word, prompt content pinned, prompt+answer logged, and JSON/unknown-word/missing-word/non-class answers each rejected fail-closed
  CHECK: cd spike && npx vitest run scripts/assign-colors.test.mjs
  EXPECT: /Test Files  1 passed \(1\)[\s\S]*?Tests  [1-9]\d* passed \([1-9]\d*\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=51f314682c23fac3aaa092c7bebb0d0d04a6d3bd67bd1ecbf54141e4a432eb65; exit=0; EXPECT=matched; output-sha256=54fb1582ff0861adaeab9b189dabb20d509a2b5dd44db2035e878d893ce440bf; output-bytes=392; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-68; path=fc65d692474f/45 entries

- [x] G2: full spike suite green — no regression outside assign-colors
  CHECK: cd spike && npm test
  EXPECT: /Test Files  11 passed \(11\)[\s\S]*?Tests  [1-9]\d* passed \([1-9]\d*\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=8a1382d2f6ee9a258f000f5436498a713a5b31899fc35336240c1e61b9e15e89; exit=0; EXPECT=matched; output-sha256=81e68574e80d6cbaeb71af149e39b6bf9eb7ef71613dc251691b31f300583a25; output-bytes=646; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-68; path=fc65d692474f/45 entries

- [x] G3: offline regen on the shipped sample data (no API key) keeps the exact offline log lines and leaves docs/FRD/sample-data byte-identical — the zero-call path gained no prompt/answer logging
  CHECK: cd spike && env -u DEEPSEEK_API_KEY -u LLM_API_KEY npm run gen:colors && cd .. && git diff --exit-code -- docs/FRD/sample-data && git status --porcelain -- docs/FRD/sample-data && echo OFFLINE-REGEN-CLEAN
  EXPECT: /colors: assigned 0 new word\(s\), pruned 0 stale word\(s\)\ncolors: backup current[\s\S]*OFFLINE-REGEN-CLEAN/
  EVIDENCE: automatic-evidence=v1; definition-sha256=7738d834b3c81c1f622a250e4bc0f9ee5347f84365a2cf61aa6aaf6df0393afb; exit=0; EXPECT=matched; output-sha256=9f8994369ddd51c52160520822ae9c3591dbed6ae2f5f33e97c81d182c54e7d4; output-bytes=316; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-68; path=fc65d692474f/45 entries

- [x] G4: real DeepSeek run on a temp copy classifies an unambiguous new word (放量上涨 → long) via the batched call, logs prompt and raw answer, and leaves the shipped sample data untouched
  CHECK: cd spike && set -a && . ./.env && set +a && printf '%s' 'import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";import {tmpdir} from "node:os";import {join} from "node:path";import {load} from "js-yaml";import {runAssignColors} from "./scripts/assign-colors.mjs";const dir=mkdtempSync(join(tmpdir(),"assign-colors-real-"));writeFileSync(join(dir,"signal-type.yaml"),readFileSync("../docs/FRD/sample-data/signal-type.yaml","utf8").replace("signals: [多, 空, NA, 等待]","signals: [多, 空, NA, 等待, 放量上涨]"));writeFileSync(join(dir,"color.yaml"),readFileSync("../docs/FRD/sample-data/color.yaml","utf8"));let ok=true;try{await runAssignColors({sourceDir:dir});const hit=load(readFileSync(join(dir,"color.yaml"),"utf8")).find(e=>e.words.includes("放量上涨"));if(!hit||hit.class!=="long"){ok=false;console.error("REAL-LLM-FAIL: 放量上涨 landed in "+(hit?hit.class:"no class"))}}finally{rmSync(dir,{recursive:true,force:true})}if(ok)console.log("REAL-LLM-OK: 放量上涨 -> long");if(!ok)process.exit(1)' > .real-llm-check.mjs && node .real-llm-check.mjs; rc=$?; rm -f .real-llm-check.mjs; cd ..; [ $rc -eq 0 ] && [ -z "$(git status --porcelain -- docs/FRD/sample-data)" ] && echo REAL-LLM-DONE
  EXPECT: /colors: llm prompt\n把交易信号词归入恰好一个类别。[\s\S]*?colors: llm answer\n[\s\S]*?colors: assigned 1 new word\(s\), pruned 0 stale word\(s\)\ncolors: backup written[\s\S]*?REAL-LLM-OK: 放量上涨 -> long[\s\S]*?REAL-LLM-DONE/
  EVIDENCE: automatic-evidence=v1; definition-sha256=1ee8f532cae9d0b0ea9e1eb6a0e3fc078ce6e1ab301118c9cbd63368b9426fb8; exit=0; EXPECT=matched; output-sha256=6d483b3f272d2102eedaf0d6acd80bfa2530e6c330ea15a20d2ce3fa1d0f5fa7; output-bytes=707; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-68; path=fc65d692474f/45 entries
