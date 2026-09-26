# tests — verification of `verify.md`'s `trade.js`

Runnable verification of a json-rules-engine trade decision script in
[`verify.md`](./verify.md).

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

**1. Default input** (verify.md's example — `rsi = short` conflicts with the others,
so rule "signal conflict → no trade" applies):

```json
{
  "macd": "long",
  "rsi": "short",
  "boll": "long",
  "vol": "long",
  "overall": "wait"
}
```

**2. `input-rsi-long.json`** (verify.md's self-test — all four indicators agree):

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
