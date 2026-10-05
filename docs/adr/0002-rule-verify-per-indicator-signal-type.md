---
status: accepted
---

# rule-verify 三文件契约：input 叶子内嵌 type、rules 删 signalKinds、signal-type.json 转写

tests/rule-verify 从全局 signalKinds（所有指标共用一套枚举）改为每指标按信号类型（1–6）各取其枚举。决定：indicator→type 映射内嵌在 input.json 叶子上（`{signal, type}`）——这是测试侧富化，UI 侧 facts 1（map-input-to-raw-nested-facts.md）保持只承载 name/children/signal，两侧形状有意不同；rules.json 删除顶层 signalKinds，derive/decide/default 值中文化（源出 signal-type）；第三文件 signal-type.json 是 docs/FRD/sample-data/signal-type.yaml 的 JSON 转写（丢弃 description），每 sample 目录一份——转写而非直读 YAML，为保持 tests/rule-verify 零新增依赖、纯 JSON 隔离组件。计票键按节点计算：叶子 = 自身 type 的枚举，聚合 = 子源枚举并集（与 ADR 0001 一致）。

## Consequences

- 加载期 fail-fast 校验（均 throw、报错含指标名）：叶子缺 type / type 不在 signal-type.json / signal ∉ 枚举；derive/decide/default 引用 ∉ 该节点计票键；聚合派生票 ∉ 其子源并集。
- trade-fixed.js 零枚举字面量：语言无关，全部词汇自文件流入；`registerTallyFact` 的 `params.all` 从全局 signalKinds 改为逐节点并集。
- signal-type.yaml 改动需同步转写各份 signal-type.json，接受双份漂移风险。
