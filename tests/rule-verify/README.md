# rule-verify — trade decisions via json-rules-engine

A runnable rule-driven trade decision: indicators vote (`long`/`short`/`wait`),
aggregate indicators derive their vote from sub-indicator tallies, and top-level
decide rules tally every indicator into one `overall` action.

## Setup & run

```bash
cd tests
npm install          # installs json-rules-engine (npm files stay at tests/ level)
cd rule-verify       # scripts resolve node_modules from the parent tests/

node trade-fixed.js [input.json] [rules.json]   # both arguments optional

node trade-fixed.js                                  # default input + default rules (rules.json)
node trade-fixed.js input-rsi-long.json
node trade-fixed.js input-timing-probe.json
node trade-fixed.js input-rsi-long.json rules.json   # rules file as 2nd arg
```

## Expected outputs

**1. Default input** (built into `trade-fixed.js`; `rsi = short` conflicts with
the others, so rule "signal conflict → no trade" applies):

```json
{
  "macd": "long",
  "rsi": "short",
  "boll": "long",
  "vol": "long",
  "overall": "wait"
}
```

**2. `input-rsi-long.json`** (all four indicators agree, so the conflict rule
doesn't block):

```json
{
  "macd": "long",
  "rsi": "long",
  "boll": "long",
  "vol": "long",
  "overall": "long"
}
```

**3. `input-timing-probe.json`** (`macd`/`rsi = wait`; `boll` = 2-of-3 long, `vol` = 2-of-2 long):

```json
{
  "macd": "wait",
  "rsi": "wait",
  "boll": "long",
  "vol": "long",
  "overall": "long"
}
```

Case 3 specifically verifies the two-layer design: priority-100 derive rules write
`boll-signal`/`vol-signal` back to the almanac via the `success` handler, and the
priority-1 top rules see those facts when tallying (top tally `{long: 2, short: 0, wait: 2}`
→ `overall: long`). If the layers raced, both would fall back to `wait` and
`overall` would be `wait`. json-rules-engine evaluates rules in priority order
(highest first), so this ordering is guaranteed by the API.

## How it works

`trade-fixed.js` is generic machinery — every strategy decision lives in `rules.json`.
The code has five sections; a run is this pipeline:

```
input signals ──┬─► 1. expandRules ─► 2+3. facts & handlers ─► 4. buildRules ─► 5. run + output
rules.json ──────┘      (merged config,     (vote counting +       (two rule layers,   (flat result)
                          dumped to           write-back)             priorities from
                          rules-expanded.json)                         rules.json)
```

**1. `expandRules()`** merges the reduced rules with the input: every top-level key
under `signals` not listed in `indicators[]` becomes a `direct` indicator
(path `$.signals.<name>.signal`); listed ones become `aggregate` indicators
(path `$.signals.<name>`). `top.sources` is rebuilt from the result. The merged
config is dumped to `rules-expanded.json` so you can inspect exactly what ran.

**2. The `signal-tally` fact** does all vote counting. Conditions invoke it with
`params.sources` and `params.all` (= `signalKinds`); it resolves each source and
returns a tally object like `{ long: 2, short: 0, wait: 1 }`:

- a `path` source is read from `userInput`; with `group: true` the whole sub-indicator
  subtree is flattened into individual votes (`flattenSignals` recurses to any depth)
- an `indicator` source reads the derived `<indicator>-signal` fact; if none exists
  (no derive rule fired), it falls back to `'wait'`

Tallies are zero-initialized over `signalKinds` and still count unknown signal
values. With `{ cache: true }`, identical `params` compute once per run — the
long/short derive rules of one indicator share a single tally.

**3. The `success` handler** writes each fired `derived` event back into the almanac
as `<indicator>-signal`. This is how layer-1 output becomes layer-2 input.

**4. `buildRules()`** registers two rule layers from the expanded config:

- *derive rules* — one per aggregate indicator × per `derive[]` threshold; the
  condition compares that signal's tally count against the operator/value; priority
  comes from the indicator's own `priority`
- *top rules* — one per `top.decide[]` entry; conditions run over the top-level
  tally; priority comes from `top.priority`

Because the engine evaluates highest-priority first, every derive rule completes
(and its fact is written back) before the top rules tally. The only ordering
invariant: each aggregate's `priority` > `top.priority`.

**5. `main()`** resolves the input (argv or the built-in default) and rules file
(argv or `rules.json` next to the script), expands, runs
`engine.run({ userInput })` — `run()` registers each top-level key of its argument
as a fact, hence the braces — then flattens the result: aggregates read
`<name>-signal` (falling back to their `default`), directs read their path, and
`overall` is the fired `trade` event's action or `top.default`.

## Changing the rules

[`rules.json`](./rules.json) is a **reduced** rule file — it holds only what
cannot be inferred from the input:

- `indicators[]` — aggregate indicators only: `name`, `default`, and `derive[]` vote
  thresholds (`type` and `path` are filled in automatically)
- `priority` (on each aggregate indicator) and `top.priority` — each rule group's
  evaluation priority; every aggregate's `priority` must be higher than `top.priority`,
  otherwise the top tally runs before that aggregate's derived fact exists and it falls
  back to its `default`
- `top.decide[]` — the final decision rules over all top-level signals
- `top.default` — `overall` value when no decide rule matches
- `signalKinds` — all known signal values (tallies are zero-initialized with these)

At startup `trade-fixed.js` expands this into the full config:

- every top-level key under `signals` that is **not** listed in `indicators[]` becomes
  a `direct` indicator (path `$.signals.<name>.signal`)
- `top.sources` is rebuilt from the result (direct paths first, then aggregate
  references)
- the expanded rule object is dumped to `rules-expanded.json` (gitignored) on every
  run for debugging

So adding a plain indicator to an input file needs no rule change — it just joins the
vote. An aggregate listed in the rules but missing from the input degrades to its
`default`.

Edit the JSON and rerun — no code change needed. Or keep several rule sets side by side
and pick one per run by passing it as the second argument (paths are resolved relative to
the current directory; the default `rules.json` lives next to the script):

```bash
node trade-fixed.js input-rsi-long.json rules.json
```

## Writing your own inputs

Pass any JSON file with the same shape:

```json
{
  "signals": {
    "macd": { "signal": "long" },
    "rsi":  { "signal": "long" },
    "boll": {
      "upper": { "signal": "long" },
      "mid":   { "signal": "long" },
      "lower": { "signal": "wait" }
    },
    "vol": {
      "obv": { "signal": "short" },
      "vr":  { "signal": "short" }
    }
  }
}
```
