* I want to write a simple nodejs script to convert the two yaml files(@docs/FRD/sample-data/indicator.yaml  , @docs/FRD/sample-data/signal-type.yaml) to JSON files. 

Verify the nodejs enviroment first.

The converting logic:
* schema.json (what the data is) and uiSchema.json (how to render it) are JSON Schema consumed by react-jsonschema-form (RJSF)),  the schema describes types/enums, the uiSchema describes widgets, ordering, and layout.
* Use the "/find-docs" skill to retrieve documentation for React JSON Schema Form (RJSF) when you are lack of or not sure if you have suffient knowledge for the task.
* Sample of target json file: @docs/FRD/sample-data/ui.uiSchema.json  , @docs/FRD/sample-data/ui.schema.json 


a few improvements needed for the implementaion of #2 in worktree (/Users/cathy/Documents/src/quant/trade-decision-by-rule-engine/.claude/worktrees/issue-2-gen-ui-schemas):

* In UI, in the property of every indicator:
  - The key "name" needs to be invisible, show the "name" value only.  
  - The key "signal" needs to be invisible, show the "signal" value only.  
  - Maybe update the @spike/src/generated/uiSchema.json or spike/src/generated/schema.json can fix it. Use the skill /find-docs  if you need to confirm from the docs of react-jsonschema-form

Please update #2 accordingly after confirm.

* In the single web page created by npm run dev
  in  @spike/ . The page is already running. Please be noted it's responsive.

* Task: 
  #22, toFacts() output "facts 1". 
  * In @spike/src/App.jsx#35, it's the current logic to process indicator signal.
  * Change to:  
    - Input "facts 1"; 
    - process logic: json-rules-engine, with rule(spike/src/generated/rules.json). 

## 可复用提示词：嵌套聚合图（mermaid）

> 来源：tests/rule-verify/solution/trade-fixed-technical-doc.md 图 2 的画法提炼。把 〈〉 三处换成实际内容即可；权重一节整段可选。

````text
你是一位擅长画"层级聚合/表决关系图"的工程师。请把下面我给的嵌套数据和聚合规则，画成一张 Mermaid `flowchart TD` 图。图中出现的每个统计数字都必须由数据真实推演得出，禁止示意性编造。

【输入】
1. 数据（嵌套树，叶子有取值）：
〈粘贴 JSON 或缩进结构〉
2. 聚合规则（每个内部节点一条，顶层一条）：
〈例如：组A：某取值计数 ≥ k ⇒ 取该值，全组无命中 ⇒ 默认 D；顶层：X 计数 ≥ a 且 Y 计数 = 0 ⇒ 结论X，无命中 ⇒ 默认 D〉
3. 权重（可选，缺省全为 1）：
〈例如：叶子 p 权重 2；子组 B 权重 0.5。聚合时统计的是加权和 Σ(权重×取值)，而非计数〉

【画法约定】
1. 叶子节点：`名称 · 值`；带权重的叶子写 `名称 · 值 ×w`。
2. 聚合节点：`名称（聚合）<br/>统计 {值: n, …} ⇒ 规则 ⇒ 结果`，把计算过程写进节点内；加权时统计写 `Σ = w1·v1 + w2·v2 + …`。
3. 子节点 → 父节点：普通箭头，不加标签（表达归属）。
4. 一级节点 → 顶层节点：箭头加标签——等权写 `1 票`（来自子聚合的派生票写 `派生 1 票`）；加权写 `权重 w`。
5. 顶层节点：写出顶层统计、每个条件的 ✓/✗ 判定、以及无命中时的默认值。
6. 只画从叶到顶的汇聚主路径，与聚合无关的字段一律不画；整张图只讲一件事：值如何逐层汇聚成一个结论。
7. 更深的嵌套按同一约定递归：子聚合在父的统计里只占一项（一票或一个加权项），而非其全部子孙各占一项。

【风格基准】（照此风格，不照此内容）
```mermaid
flowchart TD
    A["a · 通过"] --> G
    B["b · 通过"] --> G["组1（聚合）<br/>{通过:2, 否决:1} ⇒ 通过≥2 ⇒ 通过"]
    C["c · 否决"] --> G
    D["d · 通过（直接）"] -->|1 票| T
    G -->|派生 1 票| T["top {通过:2, 否决:0}<br/>通过≥2 ✓ 且 否决=0 ✓ ⇒ 结论 = 通过"]
```
加权时对应写法：`W["w · 通过 ×2"]`、聚合内 `Σ = 2+0.5 = 2.5`、入顶边 `-->|权重 2|`。

【输出】
1. 一个 mermaid 代码块，仅此一图。
2. 图后附 2–3 行文字，用同样数据复算顶层统计与最终结论，供我校对；若与我给的预期结论不符，指出分歧点，不要迁就我。
````
