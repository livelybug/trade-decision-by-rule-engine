import { useState } from 'react'
import Form, { getDefaultRegistry } from '@rjsf/core'
import {
  ariaDescribedByIds,
  enumOptionSelectedValue,
  enumOptionValueDecoder,
  enumOptionValueEncoder,
  getOptionValueFormat,
  SelectedOptionDescription,
} from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import configSchema from '@config/out/schema.json'
import configUiSchema from '@config/out/uiSchema.json'
import initialFormData from '@config/out/formData.json'
import { toFacts } from './to-facts'
import { colors } from './colors'
import { derivedOf } from './rollup-display'

// #82：按 @rjsf/core 的 SelectWidget 复刻（indexed option value 编解码、
// default 缺省时的空占位项、selectValue、onBlur/onFocus 解码、
// aria-describedby、SelectedOptionDescription；本表单只有单选、无
// enumDisabled/autofocus，相应分支已略），唯一新增：value 是 formData 里的
// 词，按词查配置色 token 内联下发；空值不着色（未输入是 UI 态，留给 CSS）。
function ColorSelectWidget({
  schema,
  id,
  options,
  value,
  required,
  disabled,
  readonly,
  onChange,
  onBlur,
  onFocus,
  placeholder,
  htmlName,
  registry,
  uiSchema: fieldUiSchema,
}) {
  const { enumOptions, emptyValue: optEmptyVal } = options
  const optionValueFormat = getOptionValueFormat(options)
  const decode = (raw) => enumOptionValueDecoder(raw, enumOptions, optionValueFormat, optEmptyVal)
  const color = value ? colors.wordColor(value) : undefined
  return (
    <>
      <SelectedOptionDescription
        id={id}
        options={options}
        registry={registry}
        uiSchema={fieldUiSchema}
        value={value}
      />
      <select
        id={id}
        name={htmlName || id}
        className="form-control"
        value={enumOptionSelectedValue(value, enumOptions, false, optionValueFormat, '')}
        required={required}
        disabled={disabled || readonly}
        onBlur={({ target }) => onBlur(id, decode(target.value))}
        onFocus={({ target }) => onFocus(id, decode(target.value))}
        onChange={({ target }) => onChange(decode(target.value))}
        aria-describedby={ariaDescribedByIds(id)}
        style={color ? { color } : undefined}
      >
        {schema.default === undefined && <option value="">{placeholder}</option>}
        {enumOptions.map(({ value: enumValue, label: enumLabel }, i) => (
          <option
            key={String(enumValue)}
            value={enumOptionValueEncoder(enumValue, i, optionValueFormat)}
          >
            {enumLabel}
          </option>
        ))}
      </select>
    </>
  )
}

// #42：type-1 聚合行（indicators 组行）只读展示引擎派生词。默认
// ObjectFieldTemplate 把 properties.map(p => p.content) 渲进同一 fieldset，
// 故在其 properties 数组 name 项后插一个合成项（content = span），span 即落
// 在禁用的 name 输入后、children fieldset 前。非 type-1 项
// （schema.properties.type.const !== 1：根对象、叶子行、子行）或引擎无此行
// （derivedOf undefined，含 tree 未落盘、#99 无输入聚合的空白树值）时原样
// 全量委托默认模板，行为零变化。词色同 #82 只来自配置；未知词不着色（兜底留给 CSS）。
// 模板必须模块级身份稳定：Form 内部按 deepEquals 复用 registry——闭包了
// tree 的新模板与旧闭包「深度相等」（闭包无自有属性），registry 会滞留旧
// 模板（闭包的是 null 的 tree），挂载后才到的 tree 永不生效。故本模板不闭
// 包 tree、不用 useMemo，活数据走 formContext（registry.formContext.tree 按
// 值参与比较：tree 值变 → registry 重建、字段随新 formContext 重渲；值同
// → 沿用旧 registry，正合「词未变」）。
const DefaultObjectFieldTemplate = getDefaultRegistry().templates.ObjectFieldTemplate

function ObjectFieldTemplate(props) {
  const word =
    props.schema?.properties?.type?.const === 1
      ? derivedOf(props.registry?.formContext?.tree, props.formData?.name)
      : undefined
  if (word === undefined) return <DefaultObjectFieldTemplate {...props} />
  const color = colors.wordColor(word)
  const withSpan = []
  for (const p of props.properties) {
    withSpan.push(p)
    if (p.name === 'name')
      withSpan.push({ content: <span className="rollup" style={color ? { color } : undefined}>{word}</span>, name: 'signal-display', hidden: false })
  }
  return <DefaultObjectFieldTemplate {...props} properties={withSpan} />
}

// Controlled when App passes value/onChange (banner/reset need formData);
// self-contained otherwise (tests render it bare). tree = runEngine() 的镜像树
// （首个答案落盘前为 null）；schema/uiSchema 缺省用 @config 静态导入（夹具
// 集测试可传自己的）。
export function SignalForm({ value, onChange, tree, schema = configSchema, uiSchema = configUiSchema }) {
  const [inner, setInner] = useState(initialFormData)
  const formData = value ?? inner
  const setFormData = onChange ?? setInner
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      formData={formData}
      validator={validator}
      formContext={{ tree }}
      widgets={{ SelectWidget: ColorSelectWidget }}
      templates={{ ObjectFieldTemplate }}
      onChange={({ formData: next }) => {
        console.debug('formData', next)
        console.debug('facts', toFacts(next))
        setFormData(next)
      }}
    >
      {/* Empty children (a truthy fragment) suppress RJSF's default submit button. */}
      <></>
    </Form>
  )
}
