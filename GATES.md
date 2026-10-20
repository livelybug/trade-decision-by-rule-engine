# Gates: #61 Task 2 — backup becomes the drift detector (#58 Part 3)

OWNS: spike/scripts/assign-colors.mjs, spike/scripts/assign-colors.test.mjs, spike/README.md, GATES.md

Scope: `runAssignColors` reads color.backup.json as data and implements #58 Part 3's
decision table verbatim — CHECK 1 rubric deep-equal (order included) against
`backup.rubric`, CHECK 2 color.yaml words = deduplicated union of signal-type.yaml
`signals`; any drift (either check fails, backup missing, backup unparseable) discards
color.yaml's word lists and re-asks the LLM for EVERY word of the union from scratch
(`colors: regenerated N word(s) under current rubric`), both-checks-match stays offline
with byte-unchanged outputs and today's log lines; the `makeLlm()` gate moves from
"todo non-empty" to "drift"; header comment + spike/README.md reworded to the
drift-detector role.

- [x] G0: this ledger states outcomes that can fail
  CHECK: node /home/burt/.claude/skills/unlazy/scripts/gate-lint.mjs GATES.md
  EXPECT: LINT OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=8d5565707ca0ae7fc47dc72ad945fc47090afb362c2567b9d3a2f177e7bf793e; exit=0; EXPECT=matched; output-sha256=48630b7361dd44ee870917b12c3d19b9d7bdea738aaca16bb04d4cab83b772d2; output-bytes=8; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G1: stale "cache"/zero-API mislabels gone, drift-detector wording present in both the header comment and spike/README.md (#58 Part 2's targets)
  CHECK: node -e 'const {readFileSync}=require("fs");const header=readFileSync("spike/scripts/assign-colors.mjs","utf8").split("\n").slice(0,12).join("\n");if(/cach/i.test(header)){console.error("header still mentions cache");process.exit(1)}if(!/drift/i.test(header)){console.error("header lacks drift-detector wording");process.exit(1)}const readme=readFileSync("spike/README.md","utf8");for(const stale of ["词→类别缓存","新词才调用 API"]){if(readme.includes(stale)){console.error("README still says: "+stale);process.exit(1)}}if(!readme.includes("漂移")){console.error("README lacks drift wording");process.exit(1)}console.log("DOCS-DRIFT-WORDING-OK")'
  EXPECT: DOCS-DRIFT-WORDING-OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=b7af8d0b76df2780618d68095de815561545e3a2f32c1329e70603b12d70ead2; exit=0; EXPECT=matched; output-sha256=6d94d62185c6be31fa55cc31a5253ea91befd4ecec307ff1a86db84648b14469; output-bytes=22; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G2: full spike suite green — fake-LLM tests cover every decision-table row (both-match byte-unchanged, rubric-only edit, new signal word, deleted backup, corrupt backup, missing key on regenerate, malformed signal-type before any write) with the new log line pinned
  CHECK: cd spike && npm test
  EXPECT: /Test Files  11 passed \(11\)[\s\S]*?Tests  108 passed \(108\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=70153f53f3daba7fd6536d46340acaa824412d5cec30fa847d71b2246c5e04fa; exit=0; EXPECT=matched; output-sha256=459a4409ff1963c96be21da68a092d7232ed69fde4500dd0366cf26f909ba3cc; output-bytes=652; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G3: offline gen:colors on the real sample data (no API key, both checks match) keeps today's log lines and leaves docs/FRD/sample-data byte-identical — positive control proving the fail-closed error in G4 fires on drift only
  CHECK: cd spike && env -u DEEPSEEK_API_KEY -u LLM_API_KEY npm run gen:colors && cd .. && git diff --exit-code -- docs/FRD/sample-data && git status --porcelain -- docs/FRD/sample-data && echo OFFLINE-REGEN-CLEAN
  EXPECT: /colors: assigned 0 new word\(s\), pruned 0 stale word\(s\)\ncolors: backup current[\s\S]*OFFLINE-REGEN-CLEAN/
  EVIDENCE: automatic-evidence=v1; definition-sha256=7738d834b3c81c1f622a250e4bc0f9ee5347f84365a2cf61aa6aaf6df0393afb; exit=0; EXPECT=matched; output-sha256=9f8994369ddd51c52160520822ae9c3591dbed6ae2f5f33e97c81d182c54e7d4; output-bytes=316; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G4: CLI-level negative control — deleted backup (drift) with no API key hits the existing fail-closed error naming the key, and leaves both files untouched
  CHECK: cd spike && node -e 'const {cpSync,mkdtempSync,readFileSync,rmSync,existsSync}=require("fs");const {join}=require("path");const {tmpdir}=require("os");const {spawnSync}=require("child_process");const dir=mkdtempSync(join(tmpdir(),"drift-gate-"));const data=join(dir,"data");cpSync("../docs/FRD/sample-data",data,{recursive:true});rmSync(join(data,"color.backup.json"));const yamlBefore=readFileSync(join(data,"color.yaml"),"utf8");const env={...process.env};delete env.LLM_API_KEY;delete env.DEEPSEEK_API_KEY;const r=spawnSync(process.execPath,["scripts/assign-colors.mjs",data],{env,encoding:"utf8"});const out=r.stdout+r.stderr;const ok=r.status!==0&&/no LLM API key/.test(out)&&readFileSync(join(data,"color.yaml"),"utf8")===yamlBefore&&!existsSync(join(data,"color.backup.json"));rmSync(dir,{recursive:true,force:true});if(!ok){console.error("FAIL status="+r.status+"\n"+out);process.exit(1)}console.log("DRIFT-FAILCLOSED-OK: deleted backup + no key => named error, both files untouched")'
  EXPECT: DRIFT-FAILCLOSED-OK: deleted backup + no key => named error, both files untouched
  EVIDENCE: automatic-evidence=v1; definition-sha256=e4dddb8625a4937db909bf45255521fc885894dc827b4ee2d77779bf6a8da883; exit=0; EXPECT=matched; output-sha256=9142622dd11d1f5b3eaa55144b30f1521aeea681425d863688d46a9d55bf21cd; output-bytes=82; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries
