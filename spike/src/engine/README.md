# rule-verify — trade decisions via json-rules-engine

A runnable rule-driven trade decision: indicators vote (each in the
enumeration of its signal type, per `signal-type.json`), aggregate indicators
derive their vote from sub-indicator tallies, aggregates nest to any depth (a
sub-aggregate casts exactly one derived vote in its parent), and top-level
decide rules tally every top-level indicator into one `overall` action.

Lives at `spike/src/engine/` as an ESM module (#38): `index.js` is the
programmatic API (`expandRules`, `buildRules`, the registration helpers,
`runEngine(input, rules, signalTypes)` → `{ tree, events, overall }`),
`cli.js` the thin 3-argument entry below.

## Setup & run

```bash
cd spike
npm install          # installs json-rules-engine (node_modules stays at spike/ level)
cd src/engine        # resolve node_modules by walking up to spike/

node cli.js [input.json] [rules.json] [signal-type.json]   # all args optional

node cli.js                                                   # default input + default trio (default/)
node cli.js "" default/rules.json default/signal-type.json    # all three explicit ("" → built-in input)
```

Fixture layout: `default/` holds the zero-arg CLI defaults (`rules.json` +
`signal-type.json`; the default input stays built into `index.js`); each of
`pairings/2` … `pairings/7` is one self-contained Expected-outputs trio
(input + rules + signal-type, numbered to the case list below — shared files
are byte-copied per folder, drift accepted per ADR 0002); `snapshots/` holds
the two expected-value snapshots; `sample_config/` and `failed-config/` keep
their own foldered groups.

`npm test` (from `spike/`, vitest) executes every pairing below:
`cli.samples.test.js` runs cases 2–10 and asserts stdout byte-for-byte against
the expected outputs in this README (case 10 = `sample_config/5`, whose
expectation lives in the test itself) — so every sample
`*.json` under this directory is regression-covered (the script-default set is
covered by `cli.test.js`; the expand/build snapshots and the fail-fast
fixtures by `index.test.js`).

Three-file contract (ADR 0002): input leaves embed their signal type
(`{"signal": "多", "type": 2}`); rules files carry no signal vocabulary;
`signal-type.json` — a JSON transcription of
`spike/config/signal-type.yaml` (descriptions dropped), one copy per
sample directory that uses it (`default/` and `sample_config/5/`) —
supplies each type's enumeration. The legacy samples
(`long`/`short`/`wait` values, not in the FRD enumeration) pair with the
legacy table instead — one byte-copy per folder: `signal-type-legacy.json`
in each `pairings/N`, and the same table under the plain `signal-type.json`
name in `sample_config/3/` and `sample_config/4/`.

## Expected outputs

**1. Default input** (built into `index.js` as `defaultInput`; three signal types —
`boll.upper` is type 3, whose `临界点提醒` (critical-point reminder) never
votes a direction, and `vol.mfi` is type 5, a filter that can only vote
`NA`/`等待`; the rest are type 2. `boll` tallies `{临界点提醒: 1, 多: 2}` → 多;
`vol` tallies `{多: 2, 等待: 1}` — `mfi`'s `等待` vote vetoes both direction
derives (否决), so `vol` degrades to its `等待` default; `rsi = 空` conflicts
with the others at top, so the conflict rule applies and `overall` degrades to
`top.default`):

```json
{
  "macd": "多",
  "rsi": "空",
  "boll": "多",
  "vol": "等待",
  "overall": "等待"
}
```

**2. `pairings/2/` — `input-rsi-long.json` + `rules-legacy.json` +
`signal-type-legacy.json`**
(all four indicators agree, so the conflict rule doesn't block):

```json
{
  "macd": "long",
  "rsi": "long",
  "boll": "long",
  "vol": "long",
  "overall": "long"
}
```

**3. `pairings/3/` — `input-timing-probe.json` + `rules-legacy.json` +
`signal-type-legacy.json`**
(`macd`/`rsi = wait`; `boll` = 2-of-3 long, `vol` = 2-of-2 long):

```json
{
  "macd": "wait",
  "rsi": "wait",
  "boll": "long",
  "vol": "long",
  "overall": "long"
}
```

Case 3 specifically verifies the layered design: priority-100 derive rules write
`boll-signal`/`vol-signal` back to the almanac via the `success` handler, and the
priority-1 top rules see those facts when tallying (top tally `{long: 2, short: 0, wait: 2}`
→ `overall: long`). If the layers raced, both would fall back to `wait` and
`overall` would be `wait`. json-rules-engine evaluates priority buckets highest
first, each bucket fully completing before the next starts, so this ordering is
guaranteed by the API.

**4. `pairings/4/` — `input-nested.json` + `rules-nested.json` +
`signal-type-legacy.json`**
(three levels: `boll` →
`speed{fast,slow}` + `range{high,low}` plus one direct leaf `mid`. `speed` = 2-of-2
long; `range` = 1 long / 1 wait → no consensus → `wait`; `boll` tallies its direct
leaf + one vote from each child = `{long: 2, wait: 1}` → long. `rsi = short`
conflicts, so `overall: wait`):

```json
{
  "macd": "long",
  "rsi": "short",
  "boll": {
    "signal": "long",
    "speed": "long",
    "range": "wait"
  },
  "vol": "long",
  "overall": "wait"
}
```

**5. `pairings/5/` — `input-nested-timing-probe.json` + `rules-nested.json` +
`signal-type-legacy.json`** (depth version of the
timing probe: `macd`/`rsi` and `boll`'s direct leaf are `wait`, so `boll` only
reaches `long: 2` if both child votes — `speed`, `range` — were already derived.
That is exactly the depth-200 bucket completing before `boll`'s depth-100 tally):

```json
{
  "macd": "wait",
  "rsi": "wait",
  "boll": {
    "signal": "long",
    "speed": "long",
    "range": "long"
  },
  "vol": "long",
  "overall": "long"
}
```

If the depth ordering broke, the child refs would fall back to `wait`,
`boll`'s tally would be `{wait: 3}`, and `boll`/`overall` would both be `wait`.

**6. `pairings/6/` — `input-nested-missing.json` + `rules-nested.json` +
`signal-type-legacy.json`** (the rules list `range`
under `boll` but the input omits it: the node is kept, its tally is all zeros, no
derive rule fires, and it still casts its `wait` `default` as `boll`'s vote — but
since #99 an omitted subtree holds no filled leaf, so `range` renders blank (key
omitted, same visible form as an unfilled direct row)):

```json
{
  "macd": "long",
  "rsi": "long",
  "boll": {
    "signal": "long",
    "speed": "long"
  },
  "vol": "long",
  "overall": "long"
}
```

**7. `pairings/7/` — `input-rsi-long.json` + `rules-nested.json` +
`signal-type-legacy.json`**
(the rules declare `boll` sub-aggregates `speed`/`range` that this flat input
lacks, so both still cast their `wait` `default` votes — but since #99 the
absent subtrees hold no filled leaf and render blank (keys omitted) — while the
unnamed leaves `upper`/`mid`/`lower` still count individually: boll tally
`{long: 2, wait: 3}` → long; all four indicators agree → overall long):

```json
{
  "macd": "long",
  "rsi": "long",
  "boll": {
    "signal": "long"
  },
  "vol": "long",
  "overall": "long"
}
```

**8. `sample_config/3/`** (three-level sample: `mom` → `trend{ema,sma}` +
`momentum{roc,kama}` plus a direct leaf `mid`. `trend` = 2-of-2 → long;
`momentum` reaches no consensus → degrades to `wait`; `mom` tallies
`{long: 2, wait: 1}` → long; top tally `{long: 3}` → overall long):

```json
{
  "macd": "long",
  "rsi": "long",
  "mom": {
    "signal": "long",
    "trend": "long",
    "momentum": "wait"
  },
  "overall": "long"
}
```

**9. `sample_config/4/`** (four-level sample: `boll` → `speed` →
`band{upper,lower}` — three nested aggregate levels at priorities 100/200/300 —
plus flat `vol`. `band`'s derived vote flows up two levels: `speed` = leaf `avg`
+ `band`'s vote → long; `boll` = leaf `mid` (wait) + `speed`'s vote =
`{long: 1, wait: 1}` → no threshold fires → degrades to `wait`):

```json
{
  "macd": "long",
  "boll": {
    "signal": "wait",
    "speed": {
      "signal": "long",
      "band": "long"
    }
  },
  "vol": "long",
  "overall": "long"
}
```

## Generated rules.json verification (issue #18)

The ADR 0001 semantics verified against the *generated* artifact, not a hand
transcription: `spike/config/out/rules.json` is what `npm run
gen:ui-schemas` (spike/) emits from `spike/config/` (issue #17). It is
referenced directly — no copy, so the artifact under test cannot drift from
the generator output. The handwritten inputs under `sample_config/gen/` use
the `indicator.yaml` names (same shape as `sample_config/5`). Since #86 the
inputs carry no `NA` leaves — 不适用 is not a vote, the mapper drops its
signal (node key kept, same shape as unfilled), so a wholly-不适用 group
keeps only empty `children` and casts just its
`default` (S&R `NA` = abstention; Forecast `未就绪` = fail-closed display, no
longer a veto word). Since #99 such an input-less subtree (empty `children`,
`{}`, or wholly absent) also renders blank — key omitted, same visible form as
an unfilled direct row; the `default` votes but never displays, so those rows
vanish from the scenario trees: majority and no-hit drop both `S&R(支撑阻力)`
and `Forecast`, wait-veto / no-long / no-short / sr-double drop `Forecast`
(S&R's children are filled there), and not-ready drops `S&R(支撑阻力)`
(Forecast's 未就绪 child is filled). One command,
reproducible as-is (from this directory, `spike/src/engine/`):

```bash
node cli.js sample_config/gen/input-majority.json ../../config/out/rules.json default/signal-type.json
```

The three CLI arguments pair three provenances: the hand-written input
fixture, the **generated** rules original, and the hand-written
`default/signal-type.json` — the same type-number → allowed-signal-words
word list every other CLI test uses. Only the rules come from the generated
set, because that is the artifact under verification; the generated
`../../config/out/signal-type.json` has a different shape (per-word display
classes for the UI, from `signal-type.yaml` + `color.yaml`), which the CLI
does not consume.

All seven scenarios (`cli.gen.test.js`, part of `npm test` from `spike/`):

| input | scenario | `overall` |
|---|---|---|
| `input-majority.json` | 2多1空 → 多 (majority ≥2 tolerates 1 opposite vote) | `多` |
| `input-wait-veto.json` | type-5 filter votes 等待, S&R's children both 等待 (unanimous derive) → veto | `等待` |
| `input-no-long.json` | S&R derives 不能多 → the veto surfaces as the conclusion (#85) | `不能多` |
| `input-no-short.json` | S&R derives 不能空 → the veto surfaces (#85) | `不能空` |
| `input-not-ready.json` | 1多1空, no veto, Forecast 未就绪 → 未就绪 surfaces (#85) | `未就绪` |
| `input-no-hit.json` | no direction, no veto → the 连续 4 根同向线 alert surfaces as an informational conclusion | `临界点提醒` |
| `input-sr-double.json` | S&R double trigger — `overall` follows the race value | `不能空\|不能多` |

The double-trigger row is the known race `rules.yaml` already accepts: both
derive rules fire and race writing the same fact, so S&R's own displayed value
is indeterminate (`不能空` or `不能多`). It still casts exactly **one** vote.
Under #85 that vote is decisive either way: the direction votes are balanced
(1多1空), no direction branch fires, and whichever veto value lands becomes
`overall` through the new veto branch (observed `不能多` on current runs) —
`overall` equals S&R's race value instead of falling back to `等待`. Which of
the two lands is an ordering json-rules-engine does not contractually
guarantee. The test asserts the two-value set plus `overall` = the race value,
never the individual race outcome.

#85 also reshaped the generator and these inputs (signed off 2026-11-16,
deviations D1/D2): the generator now enforces fail-closed rule coverage —
every aggregate's producible set (derive signals + default) covers its
subtree's recursive leaf-type union, NA exempt, and the same holds at top —
and the live top gained the veto/alert-as-conclusion branches in the table
above (`等待` stays the fail-closed default). `input-wait-veto.json` now fills
both S&R children with 等待 so the unanimous derive fires and S&R itself shows
等待; `input-not-ready.json` drops to 1多1空 with Forecast's 未就绪 child
filled, keeping 连续 4 根同向线 as an unfilled `{}` row (the #86 mapper's
unfilled shape — zero votes, its empty enumeration pulls the whole word
universe into top's tally key) so the 临界点提醒-guarded branches still load
while the alert itself casts no vote.

## Fixture → test index

Every JSON file under this directory (recursively) is regression-covered by
`npm test` (from `spike/`). Which test exercises which fixture:

| Fixture | Test | How it's exercised |
|---|---|---|
| `default/rules.json` + `default/signal-type.json` (script-default trio, with the built-in input) | `index.test.js`, `cli.test.js` | expand/build snapshots (deep-equal); zero-arg and explicit-arg (`"" default/rules.json default/signal-type.json`) subprocess stdout, byte-asserted |
| `pairings/2/` (input-rsi-long + rules-legacy), `pairings/3/` (input-timing-probe + rules-legacy), each + `signal-type-legacy.json` | `cli.samples.test.js` cases 2–3 | subprocess stdout byte-asserted against Expected outputs 2–3 |
| `pairings/4/`–`pairings/7/` (input-nested / input-nested-timing-probe / input-nested-missing / input-rsi-long + `rules-nested.json` + `signal-type-legacy.json`) | `cli.samples.test.js` cases 4–7 | subprocess stdout byte-asserted against Expected outputs 4–7 |
| `sample_config/3/`, `sample_config/4/`, `sample_config/5/` | `cli.samples.test.js` cases 8–10 | subprocess stdout byte-asserted |
| `sample_config/gen/input-*.json` (7 scenarios) | `cli.gen.test.js` | subprocess stdout against the **generated** `../../config/out/rules.json` (table above) |
| `failed-config/repro-27/`, `repro-28/`, `cross-type/` | `index.test.js` | load-time fail-fast: `expandRules` throws naming the indicator; `cross-type` + `repro-27/input-absent.json` pins the empty-tally-key wide gate (no throw) |
| `snapshots/rules-expanded-snapshot.json` + `snapshots/rules-engine-snapshot.json` | `index.test.js` | expected values of the snapshot tests — never run as inputs |

`rules-expanded.json` is not a fixture — it is the untracked, gitignored debug
dump rewritten on every CLI run (see How it works).

### Run Test
```bash
npx vitest run src/engine/cli.gen.test.js          # seven generated-rules scenarios (R4)
npx vitest run src/engine                         # whole engine dir
```

Fresh clone: `spike/config/out/` is untracked, so a direct `npx vitest run` or
`node src/engine/cli.js` needs one gen run first (any of `npm test` /
`npm run dev` / `npm run build`, or `npm run gen:ui-schemas` from `spike/`) —
regeneration is the restore.

## How it works

`src/engine/index.js` is generic machinery — every strategy decision lives in `default/rules.json`.
The code has five sections; a run is this pipeline:

```
input signals ──┬─► 1. expandRules ─► 2+3. facts & handlers ─► 4. buildRules ─► 5. run + output
rules.json ──────┘      (node table,          (vote counting +       (derive rule per     (nested mirror)
                          dumped to            write-back)             node + top rules)
                          rules-expanded.json)
```

**1. `expandRules()`** co-walks the reduced rules and the input recursively into a
flat node table: every top-level key under `signals` not listed in `indicators[]`
becomes a `direct` indicator (path `$.signals.<name>.signal`); each listed one
becomes an `aggregate` node (path `$.signals.<name>`), and nested `indicators[]`
entries become deeper nodes. Each aggregate node's `sources` classify its input
children: direct leaves (one path each), unnamed subgroups (`group: true`, whole
subtree flattened), and named sub-aggregates (an `{indicator, default}` ref that
will read the child's derived vote — exactly one vote per child). A node with no
named sub-aggregates keeps whole-subtree flattening. `top.sources` is rebuilt from
the top-level result. Every node's **tally key** — the vocabulary its tally is
zero-initialized over — is computed here from the leaves' embedded `type`: a
leaf's enumeration from `signal-type.json`, an aggregate's = the union of its
tally sources' enumerations (a named sub-aggregate contributes its
`derive ∪ default`, per ADR 0001), and `top` = the directs' enumerations ∪ each
aggregate's votes. `NA` is abstention (#86): it is stripped from `derive ∪
default` contributions and from every enumeration union, so it never enters any
tally key — yet an `NA` reference (derive/default/decide) is always legal,
which is what keeps S&R's `default: NA` loadable (the code's single hardcoded
word). `derive`/`default`/`decide` references outside the node's
tally key throw at startup with the indicator's name — presence-independent:
an absent sub-aggregate whose rule declares grandchildren is validated against
their votes, and a wholly absent subtree yields an empty key, so its
references are validated against the union of all type enumerations in
`signal-type.json` instead (nothing unvalidated can ride `derive ∪ default`
into a parent's tally key), while at runtime it only ever casts its
`default`; likewise a child whose enumeration comes out empty — key present,
no votes, e.g. a half-filled form once the mapper empties NA/unfilled rows
(signal key omitted, node key kept) —
contributes that same union to its *parent's* tally key, so the first
half-filled form expands instead of throwing at `top.decide`. The node table is dumped
to `rules-expanded.json` so you can inspect exactly what ran (directs carry
`signalType` + `signals`; aggregates and `top` carry their `tally` key).

**2. The `signal-tally` fact** does all vote counting. Conditions invoke it with
`params.sources` and `params.all` (= that node's tally key); it resolves each
source and returns a tally object like `{ "多": 2, "空": 0, "等待": 1 }`:

- a `path` source is read from `userInput`; with `group: true` the whole sub-indicator
  subtree is flattened into individual votes (`flattenSignals` recurses to any depth);
  this is how unnamed subgroups and child-less aggregates count
- an `indicator` source reads the derived `<indicator>-signal` fact; if none exists
  (no derive rule fired), it falls back to the source's `default` (copied from the
  child's own `default`, which is required)

Tallies are zero-initialized over the node's tally key and still count unknown
signal values. With `{ cache: true }`, identical `params` compute once per run —
all derive rules of one indicator share a single tally.

**3. The `success` handler** writes each fired `derived` event back into the almanac
as `<indicator>-signal`. This is how a deeper layer's derived vote becomes its
parent's tally input.

**4. `buildRules()`** walks the node table once:

- *derive rules* — for every aggregate node (any depth) × per `derive[]`
  threshold; the condition compares that signal's tally count against the
  operator/value; priority comes from the node's `priority`
- *top rules* — one per `top.decide[]` entry; conditions run over the top-level
  tally; priority comes from `top.priority`

Because the engine evaluates priority buckets highest first (each bucket fully
completing before the next starts), deeper nodes derive before their parents
tally, and parents before `top`. The ordering invariant — every parent→child
edge needs `child.priority > parent.priority` — is validated at expansion time;
a violation throws with both node names instead of silently degrading to the
node's `default`.

**5. `runExpanded()`** (wrapped by `runEngine()`) runs
`engine.run({ userInput })` — `run()` registers each top-level key of its argument
as a fact, hence the braces — then renders a nested mirror of the rule tree:
aggregates read `<name>-signal` (falling back to their `default`); an aggregate
with named children renders `{signal, <child>: recursive}` instead of a scalar;
directs read their path; and `overall` is the fired `trade` event's action or
`top.default`. #99: an aggregate whose input subtree holds no filled leaf (a
leaf = an object with a string `signal` — `{children:{}}`, `{}`, or a wholly
absent subtree) renders `undefined`, so JSON.stringify omits the key — the same
visible form as an unfilled direct row; `default` remains the fallback only
when input exists but no derive fired. Display-only: an input-less
sub-aggregate still casts its `default` vote into its parent's tally, and
`top`/`overall` are untouched. The result is `{ tree, events, overall }`.
`cli.js` resolves the three argv files (defaults: built-in input, `default/rules.json` /
`default/signal-type.json` next to the script), dumps the expanded node table,
and prints the tree.

## Changing the rules

[`default/rules.json`](./default/rules.json) is a **reduced** rule file — it holds
only what cannot be inferred from the input:

- `indicators[]` — aggregate indicators only: `name`, `default`, and `derive[]`
  vote thresholds (`type` and `path` are filled in automatically). A derive entry
  is `{signal, operator, value}` (fires when that signal's count meets the
  threshold) or `{signal, when: [{signal, operator, value}, …]}` for several
  ANDed conditions, mirroring `top.decide`'s `when` — that is how `vol`'s
  derives require `等待 = 0` (a filter's 等待 vote vetoes the direction, 否决).
  An entry may carry its own nested `indicators[]` of the same shape,
  recursively — that is how `pairings/4`–`7`'s `rules-nested.json` makes `boll`
  count `speed` and `range` as sub-aggregates
- `priority` (on each aggregate indicator) and `top.priority` — each rule group's
  evaluation priority. Optional: the default is `depth × 100` (top-level aggregates
  100, their children 200, …) with `top.priority` defaulting to 1. Every
  parent→child edge must satisfy `child.priority > parent.priority`; this is
  validated at startup (a violation throws with both node names). Without it the
  parent's tally would run before the child's derived fact exists and silently
  fall back to its `default`
- `top.decide[]` — the final decision rules over all top-level signals
- `top.default` — `overall` value when no decide rule matches
- every `default` (aggregates, sub-aggregates, `top`) is **required** — the
  code carries no enumeration literals (its single hardcoded word is `NA`, the
  abstention marker, #86), so there is no built-in fallback value
- each node's tally key is derived from the leaves' `type` via
  `signal-type.json` (third CLI arg, default `default/signal-type.json` next
  to the script)

At startup `index.js` expands this into the full config:

- every top-level key under `signals` that is **not** listed in `indicators[]` becomes
  a `direct` indicator (path `$.signals.<name>.signal`)
- each aggregate node's `sources` classify its input children: direct leaf paths,
  unnamed subgroups (`group: true`, flattened), and named sub-aggregate refs
  (`{indicator, default}`); a child named in the rules but missing from the input
  still casts its `default` vote, and a rule declaring children where the input has
  a leaf throws
- `top.sources` is rebuilt from the result (direct paths first, then aggregate
  references)
- indicator names must be globally unique and must not contain `.` (validated at
  startup — duplicates would overwrite each other's facts, and a `.` would corrupt
  the interpolated JSON path)
- the expanded node table is dumped to `rules-expanded.json` (gitignored) on every
  run for debugging

So adding a plain indicator to an input file needs no rule change — it just joins the
vote. An aggregate listed in the rules but missing from the input renders blank
(key omitted, #99) — it still casts its `default` vote.

Keep each node's `derive[]` thresholds mutually exclusive (at most one fires per
tally): rules in the same priority bucket evaluate in parallel, so two firing
derives of one node would race writing the same fact. Likewise keep `top.decide[]`
entries mutually exclusive — when several fire, the first event wins.

Edit the JSON and rerun — no code change needed. Or keep several rule sets side by
side and pick one per run by passing it as the second argument (paths are resolved
relative to the current directory; the defaults `default/rules.json` and
`default/signal-type.json` live next to the script):

```bash
node cli.js my-input.json my-rules.json my-signal-type.json
```

## Writing your own inputs

Pass any JSON file with the same shape — every leaf embeds its signal `type`,
whose enumeration in `signal-type.json` defines what it may vote:

```json
{
  "signals": {
    "macd": { "signal": "多", "type": 2 },
    "rsi":  { "signal": "多", "type": 2 },
    "boll": {
      "upper": { "signal": "临界点提醒", "type": 3 },
      "mid":   { "signal": "多", "type": 2 },
      "lower": { "signal": "多", "type": 2 }
    },
    "vol": {
      "obv": { "signal": "空", "type": 2 },
      "vr":  { "signal": "空", "type": 2 }
    }
  }
}
```

Groups can nest arbitrarily deep. Combined with nested rules
(`pairings/4/rules-nested.json`), inner groups become
sub-aggregates: `boll`'s `speed`/`range` each derive their own vote first,
then cast exactly one vote each in `boll`'s tally (while the direct leaf
`mid` counts individually):

```json
{
  "signals": {
    "boll": {
      "mid":   { "signal": "多", "type": 2 },
      "speed": { "fast": { "signal": "多", "type": 2 }, "slow": { "signal": "多", "type": 2 } },
      "range": { "high": { "signal": "多", "type": 2 }, "low":  { "signal": "等待", "type": 2 } }
    }
  }
}
```
