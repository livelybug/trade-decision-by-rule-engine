# Design & Maintain Json for RJSF
* RJSF: React JSON Schema Form (https://github.com/rjsf-team/react-jsonschema-form). 
* 运行 npm run gen:ui-schemas，从 docs/FRD/sample-data/ 的两份 YAML 源数据（indicator.yaml、signal-type.yaml）生成 RJSF 可直接消费的三份 JSON：schema.json、uiSchema.json、formData.json。
* schema.json (what the form is), uiSchema.json (how to render it), and formData.json (what the formdata is) 

## 功能需求

spike 挂载后，「交易信号录入」表单开箱即渲染。

* 输入：indicator.yaml 为指标清单（顶级与子指标，各含 name、type）；signal-type.yaml 定义各 type（1–6）允许的中文信号集合
* schema.json：每个指标独立一份结构，signal 的选项精确等于该指标 type 允许的中文信号集合（如 type 5 仅 NA/等待）；id、name 由脚本固定；type 1（整合型，信号集为空、由子指标共同决定）不生成 signal，不接受用户输入
* uiSchema.json：id 不显示；name 禁用不可编辑；name、signal 只显示值不显示字段名；signal 用下拉选择（type 1 整合型无 signal、无下拉）；指标列表不可增删、不可排序
* formData.json：指标的值全部落在其中，覆盖全部顶级及子指标；id 全树连续编号从 0 起（子指标续同一计数），name 取自 indicator.yaml；不含 signal 键，即初值为空、未填写
* 中文值直接作为选项，不做中英映射
* 源数据键严格校验（fail closed）：indicator.yaml 行仅接受 name/type/note/children，signal-type.yaml 条目仅接受 type/signals/description（description 为已知忽略项，不参与生成）；出现其余键时生成立即失败，错误指明行名（或 type）与键名，不静默生成缺失该字段的表单
* 生成幂等，重复运行产物不变
