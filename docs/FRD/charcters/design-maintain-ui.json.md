# Design & Maintain Json
## Json for RJSF
* RJSF: React JSON Schema Form (https://github.com/rjsf-team/react-jsonschema-form). 
* 运行 npm run gen:ui-schemas，从 docs/FRD/sample-data/ 的 YAML 源数据（indicator.yaml、signal-type.yaml、color.yaml）生成四份 JSON：RJSF 可直接消费的 schema.json、uiSchema.json、formData.json，以及 signal-type.json。
* schema.json (what the form is), uiSchema.json (how to render it), and formData.json (what the formdata is) 

## Json for json-rules-engine
现在要为每个聚合指标添加 rule：
### 如何设计 `rules.yaml`（总结） 
* from commit (820e204445373b760e25d3e57f439b1b2a7c0ff4 ,  f3f97b4d195bcb5de2eb1675da591b19f6fa4b0d ,ca6a3b70176c5a069ea7181dfa8e6980d2fec4c1)

**编写/扩展文件的步骤：**

1. **确定需要规则的内容**：每个 聚合指标（type 1，有子项）都有一个 `derive` 规则；顶层综合有一个 `decide` 规则，编号始终为 `1`。非聚合指标没有规则 — 它们的信号由用户输入。
2. **绑定**：在 `indicator.yaml` 中的聚合指标上设置 `rule: N`；顶层绑定是尾部的 `- rule: 1` 条目。
3. **编写规则体** — 仅包含纯逻辑：
   - `default` 首先（故障关闭：顶层 等待；S&R NA = 弃权，Forecast 未就绪 = 仅展示，不否决）。
   - `derive`：计算子信号的扁平 `{signal, operator, value}` 条件。
   - `decide`：`- signal: <outcome>` 分支，每个分支带有一个 `when` 条件列表，统计一级投票。
4. **从语义工具箱中选择操作符**：多数决 → 对方向计数使用 `greaterThanInclusive`；否决 → 对禁止信号使用 `equal 0`；任意子项触发 → 对限制使用 `equal 1`。
5. **绝不声明信号枚举**：允许的值是在装配时根据 `type` 计算的（遵循 `ca6a3b7` 的三种情况算法）。文件仅引用信号名称。
6. **遵守引擎约束**：每个节点的分支必须互斥 — 双向冲突会退回到 `default`（S&R 竞争条件：已记录、已接受、顶层落入 等待）。

**未来生成器的验证契约**（ADR 后续影响）：对已知键列表 `{rule, default, derive, decide, when, signal, operator, value}` 进行故障关闭键校验 — 与 `indicator.yaml` 的 issue #8 理念相同。

**当前示例由三个规则涵盖，即三个角色**：规则 1 = 多数决 + 3 路否决（等待/不能多/不能空）的决策；规则 2 = 双向限制派生；规则 3 = 单一标志"任意未就绪"派生 — 未来可据此扩展。


## 功能需求

spike 挂载后，「交易信号录入」表单开箱即渲染。

* 输入：indicator.yaml 为指标清单（顶级与子指标，各含 name、type）；signal-type.yaml 定义各 type（1–6）允许的信号集合
* schema.json：每个指标独立一份结构，signal 的选项精确等于该指标 type 允许的信号集合（如 type 5 仅 NA/等待）；id、type、name 由脚本固定（type 为指标信号类型，const 固定）；type 1（整合型，信号集为空、由子指标共同决定）不生成 signal，不接受用户输入
* uiSchema.json：id、type 不显示（同为 hidden）；name 禁用不可编辑；name、signal 只显示值不显示字段名；signal 用下拉选择（type 1 整合型无 signal、无下拉）；指标列表不可增删、不可排序
* formData.json：指标的值全部落在其中，覆盖全部顶级及子指标；id 全树连续编号从 0 起（子指标续同一计数），type/name 取自 indicator.yaml（type 为脚本固定键，随行携带信号类型）；不含 signal 键，即初值为空、未填写
* 源数据键严格校验（fail closed）：indicator.yaml 行仅接受 name/type/rule/note/children，signal-type.yaml 条目仅接受 type/signals/description（description 为已知忽略项，不参与生成），color.yaml 类别仅接受 class/color/words/note（note 为已知忽略项）；出现其余键时生成立即失败，错误指明行名（或 type/class）与键名，不静默生成缺失该字段的表单
* 生成幂等，重复运行产物不变
