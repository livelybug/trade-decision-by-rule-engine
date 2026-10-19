# Gates: #61 Task 1 — planAssignment computed once per run (behavior-preserving)

OWNS: spike/scripts/assign-colors.mjs, spike/scripts/assign-colors.test.mjs

Scope: `assignColors(plan, colorEntries, llm)` consumes the plan its caller already
computed (instead of recomputing `planAssignment` internally) and returns
todoCount/staleCount counts alongside entries/words/assignments so `runAssignColors`
logs from the result;
the two direct test call sites pass `planAssignment(types, colorEntries)` explicitly.
Log lines and file outputs (color.yaml, color.backup.json) stay unchanged; the only
API change is the two added count fields (todoCount/staleCount) in `assignColors`'
return (#61 Task 1 only — Task 2 drift semantics are out of scope).

- [x] G0: this ledger states outcomes that can fail
  CHECK: node /home/burt/.claude/skills/unlazy/scripts/gate-lint.mjs GATES.md
  EXPECT: LINT OK
  EVIDENCE: automatic-evidence=v1; definition-sha256=8d5565707ca0ae7fc47dc72ad945fc47090afb362c2567b9d3a2f177e7bf793e; exit=0; EXPECT=matched; output-sha256=48630b7361dd44ee870917b12c3d19b9d7bdea738aaca16bb04d4cab83b772d2; output-bytes=8; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G1: planAssignment has exactly one call site in spike/scripts/assign-colors.mjs (in runAssignColors, its only production caller; the export has no other importers today), so it runs once per invocation
  CHECK: node -e 'const s=require("fs").readFileSync("spike/scripts/assign-colors.mjs","utf8");const all=[...s.matchAll(/planAssignment\s*\(/g)].length;const def=[...s.matchAll(/function planAssignment\s*\(/g)].length;const calls=all-def;if(def!==1||calls!==1){console.error("planAssignment: definitions="+def+" call-sites="+calls+" (want 1 def + exactly 1 call)");process.exit(1)}console.log("PLAN-ONCE-OK: 1 definition + exactly 1 call site")'
  EXPECT: PLAN-ONCE-OK: 1 definition + exactly 1 call site
  EVIDENCE: automatic-evidence=v1; definition-sha256=c830c834032f7721d4f3e991beb9bc7183a16abd2568159c0ab7e138fa5e09b1; exit=0; EXPECT=matched; output-sha256=06a747540176d02406031b80e67c16bdcb9e4e8ab864a76398c0e9e8541885e5; output-bytes=49; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G2: full spike suite green at the pre-change baseline, pinning the assigned/pruned log lines and all three backup states
  CHECK: cd spike && npm test
  EXPECT: /Test Files  11 passed \(11\)[\s\S]*?Tests  106 passed \(106\)/
  EVIDENCE: automatic-evidence=v1; definition-sha256=377c44299df26389f79cf7b97f1ade7c6db2f44d8eb7416f0b92003787bb2ba5; exit=0; EXPECT=matched; output-sha256=61e02adb80db5798a8beefe3a2fd30d56181f8095954f421526a4ae72762cd5c; output-bytes=653; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries

- [x] G3: offline gen:colors on the real sample data (no API key) keeps the exact log lines and leaves docs/FRD/sample-data byte-identical
  CHECK: cd spike && env -u DEEPSEEK_API_KEY -u LLM_API_KEY npm run gen:colors && cd .. && git diff --exit-code -- docs/FRD/sample-data && git status --porcelain -- docs/FRD/sample-data && echo OFFLINE-REGEN-CLEAN
  EXPECT: /colors: assigned 0 new word\(s\), pruned 0 stale word\(s\)\ncolors: backup current[\s\S]*OFFLINE-REGEN-CLEAN/
  EVIDENCE: automatic-evidence=v1; definition-sha256=7738d834b3c81c1f622a250e4bc0f9ee5347f84365a2cf61aa6aaf6df0393afb; exit=0; EXPECT=matched; output-sha256=9f8994369ddd51c52160520822ae9c3591dbed6ae2f5f33e97c81d182c54e7d4; output-bytes=316; shell=/bin/sh; cwd=/home/burt/orca/workspaces/trade-decision-by-rule-engine/issue-61-task-1; path=fc65d692474f/45 entries
