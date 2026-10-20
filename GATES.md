# Gates: #72 — gen:colors rejects same-class duplicate words (drift-detector blind spot)

OWNS: spike/scripts/assign-colors.mjs, spike/scripts/assign-colors.test.mjs, GATES.md

Scope: `checkColorEntries` rejects a word repeated inside one class's own `words`
list with a named fail-closed error (word + class) before any write — closing the
blind spot where a same-class duplicate passes validation, set-equality CHECK 2
stays green, and the duplicate persists in color.yaml forever (#72). CHECK 2 /
`detectDrift` are NOT touched: intra-class reorder stays invisible by design
(#58 Part 3). Tests: the existing "color.yaml validation fails closed" test gains
the same-class-duplicate case; a new `runAssignColors` test proves both files
byte-untouched on the error; a new reorder test pins the designed edge as a
non-regression.

- [x] G1: this ledger states outcomes that can fail
  CHECK: node /home/burt/.claude/skills/unlazy/scripts/gate-lint.mjs GATES.md
  EXPECT: LINT OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=8d5565707ca0ae7fc47dc72ad945fc47090afb362c2567b9d3a2f177e7bf793e; exit=0; EXPECT=matched; output-sha256=48630b7361dd44ee870917b12c3d19b9d7bdea738aaca16bb04d4cab83b772d2; output-bytes=8; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G2: assign-colors test file pins the new behavior — same-class duplicate throws the named error with both files untouched, cross-class duplicate still throws, intra-class reorder still allowed — 23 tests green (21 existing, test.each expansion included, + 2 new)
  CHECK: cd spike && npx vitest run scripts/assign-colors.test.mjs
  EXPECT: /Test Files  1 passed \(1\)[\s\S]*?Tests  23 passed \(23\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=5a7af8196c9ba443ccfa5ce55ff109bd8dc7cd430eef1a07d227e9ff5aafa2a7; exit=0; EXPECT=matched; output-sha256=5e41222d3cdd8a41f5633bcce9eddc6fd9877267afcae813e6f71cabf0a528f9; output-bytes=399; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G3: full spike suite green on node v24 — no regression in any other generator/test file
  CHECK: cd spike && npm test
  EXPECT: /Test Files  11 passed \(11\)[\s\S]*?Tests  110 passed \(110\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=54cfa7129be1fa692401a0394e51a03081064680b5bdf4a7e9dddd32b2a9ea8e; exit=0; EXPECT=matched; output-sha256=d65ee690824f3f941261490f186eabacf1ff136f922209f72d1b4d5708d98574; output-bytes=653; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G4: CLI-level negative control — a same-class duplicate injected into a temp copy of the real sample color.yaml makes the shipped script exit non-zero naming `duplicate word 多 in color class long`, leaving color.yaml (still duplicated) and color.backup.json byte-unchanged, with no API key set — the throw fires in validation, before any LLM call or write
  CHECK: cd spike && node -e 'const {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync}=require("fs");const {join}=require("path");const {tmpdir}=require("os");const {spawnSync}=require("child_process");const dir=mkdtempSync(join(tmpdir(),"dup-gate-"));const data=join(dir,"data");cpSync("../docs/FRD/sample-data",data,{recursive:true});const yamlPath=join(data,"color.yaml");const yamlBefore=readFileSync(yamlPath,"utf8");const dup=yamlBefore.replace("words: [多, 不能空]","words: [多, 不能空, 多]");if(dup===yamlBefore){console.error("inject failed: shipped color.yaml no longer contains the expected long-words line");rmSync(dir,{recursive:true,force:true});process.exit(1)}writeFileSync(yamlPath,dup);const backupBefore=readFileSync(join(data,"color.backup.json"),"utf8");const env={...process.env};delete env.LLM_API_KEY;delete env.DEEPSEEK_API_KEY;const r=spawnSync(process.execPath,["scripts/assign-colors.mjs",data],{env,encoding:"utf8"});const out=r.stdout+r.stderr;const ok=r.status!==0&&/duplicate word 多 in color class long/.test(out)&&readFileSync(yamlPath,"utf8")===dup&&readFileSync(join(data,"color.backup.json"),"utf8")===backupBefore;rmSync(dir,{recursive:true,force:true});if(!ok){console.error("FAIL status="+r.status+"\n"+out);process.exit(1)}console.log("DUP-FAILCLOSED-OK: same-class duplicate => named error, both files untouched")'
  EXPECT: DUP-FAILCLOSED-OK: same-class duplicate => named error, both files untouched
  EVIDENCE: automatic-evidence=v1; definition-sha256=23465272d2f9a441439d0a6939de5047c75d458694e7b9fe3e6254990140420c; exit=0; EXPECT=matched; output-sha256=eeca2ee7ac7dc1a21a4e0e5afbb4d6fd474b4c6c29452f0e3c42b2b6f451fb70; output-bytes=77; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries
