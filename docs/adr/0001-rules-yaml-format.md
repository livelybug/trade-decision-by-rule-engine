---
status: accepted
---

# rules.yaml：纯逻辑键控条目 + signal-type.yaml 枚举值、全局等待否决

rules.yaml 需要定义聚合指标的规则（S&R、Forecast、顶层综合），格式参考 tests/rule-verify 的
`derive`/`decide` 约减格式。决定：每条规则以 `rule: N` 编号键控、只写 `{rule, default,
derive|decide}` 纯逻辑（子指标树不重列，单一事实来源在 indicator.yaml）；结构键与操作符沿用
json-rules-engine（equal/greaterThanInclusive/…），

* signal 根据 indicator.yaml 中的相应的signal 类型 “type“ 在 signal-type.yaml 中找到所有可选值；每条规则允许的信号值按参与其计票的指标的 type 从 signal-type.yaml 查得。每个 indicator 的 signalKinds 是不一样的，非聚合类型的 indicator 的signal 根据 可在 signal-type.yaml查得。聚合=子指标类型 rule engine 产出的并集，top=一级计票可达类型 rule engine 产出并集。

## Consequences

- 生成器扩展消费 rules.yaml 时须 fail-closed 键校验（同 indicator.yaml 的 issue #8 哲学），
  并同时维护一份已知键列表（rule/default/derive/decide/when/signal/operator/value）。
