---
status: accepted
---

# rules.yaml：纯逻辑键控条目 + signal-type.yaml 枚举值、全局等待否决

rules.yaml 需要定义聚合指标的规则（S&R、Forecast、顶层综合），格式参考 tests/rule-verify 的
`derive`/`decide` 约减格式。决定：每条规则以 `rule: N` 编号键控、只写 `{rule, default,
derive|decide}` 纯逻辑（子指标树不重列，单一事实来源在 indicator.yaml）；结构键与操作符沿用
json-rules-engine（equal/greaterThanInclusive/…），signal 取值直接用 signal-type.yaml 的
枚举；每条规则允许的信号值按参与其计票的指标的 type 从 signal-type.yaml 查得。

## Consequences

- signalKinds 不在 rules.yaml 声明，装配时取 signal-type.yaml 全部 signals 的并集。
- 生成器扩展消费 rules.yaml 时须 fail-closed 键校验（同 indicator.yaml 的 issue #8 哲学），
  并同时维护一份已知键列表（rule/default/derive/decide/when/signal/operator/value）。
