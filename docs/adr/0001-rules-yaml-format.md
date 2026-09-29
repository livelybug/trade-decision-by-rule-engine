---
status: accepted
---

# rules.yaml：纯逻辑键控条目、英文键 + 中文信号值、全局等待否决

rules.yaml 需要定义聚合指标的规则（S&R、Forecast、顶层综合），格式参考 tests/rule-verify 的
`derive`/`decide` 约减格式。决定：每条规则以 `rule: N` 编号键控、只写 `{rule, default,
derive|decide}` 纯逻辑（子指标树不重列，单一事实来源在 indicator.yaml）；结构键与操作符沿用
json-rules-engine 英文（equal/greaterThanInclusive/…），signal 取值直接用 signal-type.yaml 的
枚举；

## Consequences

- 全局等待==0 使多数决对「等待」零容忍：`多` 需 ≥2 票多且无任何等待，容忍 1 票空/NA。
- S&R 双向同时触发时两条 derive 竞态（引擎要求同节点互斥）——已知并接受：顶层双否决 →
  综合 等待，仅 S&R 自身显示值不定。
- signalKinds 不在 rules.yaml 声明，装配时取 signal-type.yaml 全部 signals 的并集。
- 生成器扩展消费 rules.yaml 时须 fail-closed 键校验（同 indicator.yaml 的 issue #8 哲学），
  并同时维护一份已知键列表（rule/default/derive/decide/when/signal/operator/value）。
