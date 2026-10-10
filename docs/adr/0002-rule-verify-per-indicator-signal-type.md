---
status: accepted
---

# rule-verify 三文件契约：input 叶子内嵌 type、rules 删 signalKinds、signal-type.json 转写

tests/rule-verify 从全局 signalKinds（所有指标共用一套枚举）改为每指标按信号类型（1–6）各取其枚举。决定：indicator→type 映射内嵌在 input.json 叶子上（`{signal, type}`)；rules.json 删除顶层 signalKinds，derive/decide/default 值源出 signal-type；第三文件 signal-type.json 是 docs/FRD/sample-data/signal-type.yaml 的 JSON 转写（丢弃 description），每 sample 目录一份——转写而非直读 YAML。计票键按节点计算：叶子 = 自身 type 的枚举，聚合 = 子源枚举并集（与 ADR 0001 一致）。

## Consequences

- 加载期 fail-fast 校验（均 throw、报错含指标名）：叶子缺 type / type 不在 signal-type.json / signal ∉ 枚举；derive/decide/default 引用 ∉ 该节点计票键；聚合派生票 ∉ 其子源并集。
- trade-fixed.js 零枚举字面量：语言无关，全部词汇自文件流入；`registerTallyFact` 的 `params.all` 从全局 signalKinds 改为逐节点并集。
- signal-type.yaml 改动需同步转写各份 signal-type.json，接受双份漂移风险。

追认：PR #26 落地时超出 #24 范围的三处行为与 #27/#28 两处修复，逐项复核后全部接受——

- derive 条目可带 `when: [{signal, operator, value}, …]` 多条件 AND，与 top.decide 同形；无 when 仍是单条件紧凑形。聚合派生与顶层决策共用一套条件形状，聚合层的门控需求（如否决）才表达得出来；when 内引用一并按该节点计票键校验。
- 内置示例 vol 的方向派生要求 `等待 = 0`：过滤型子指标（type 5，枚举仅 NA/等待）投不出方向票，其等待票否决方向派生、聚合降级 default 等待。示例语义由方向票变为否决降级——它同时演练 when 多条件与跨 type 计票（方向票自 type 2、等待票自 type 5 并入同一计票键），纯方向票示例覆盖不到。
- 聚合/子聚合/top 的 default 一律必填（缺 → throw），移除旧 `wait` 字面量回退。零枚举字面量的直接推论——内置回退值本身就是枚举字面量；此项由蕴含变显式 fail-fast。
- （#27）引用校验无条件化，并细化上文 fail-fast 条目的空键情形：计票键为空（子树整体缺席、票域无从自输入推导）的节点，引用退而对照 signal-type.json 全枚举并集——garbage 仍拦下，跨类型引用放行（宽门代价：缺席时该词投不出票，子树在场时由该节点计票键的窄门拦下）；运行语义不变，缺席子树仍只投 default。校验依据须是声明票域而非输入在场，否则缺席子聚合的票域（其 derive ∪ default）并入父计票键即洗白未校验引用。
- （#28）`top.decide[].signal`（触发后写入 overall 的派发动作）∈ 顶层计票键，缺 → throw、报错定位到条目。与聚合派生票校验对称：派发动作同样是词汇引用，越界值会悄然写进综合结论。
