# Design & Maintain Json for RJSF
* RJSF: React JSON Schema Form (https://github.com/rjsf-team/react-jsonschema-form). 
* 运行 npm run gen:ui-schemas，从的两份 YAML 源数据（indicator.yaml、signal-type.yaml）生成 RJSF 可直接消费的三份 JSON：schema.json、uiSchema.json、formData.json。
* schema.json (what the form is), uiSchema.json (how to render it), and formData.json (what the formdata is) 
* schema 保持纯结构（不含 id/name/signal 的 default 预填）；指标数据落在 formData.json，signal 初值统一取空，即未填写。