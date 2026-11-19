import { useState } from 'react'
import Form from '@rjsf/core'
import {
  ariaDescribedByIds,
  enumOptionSelectedValue,
  enumOptionValueDecoder,
  enumOptionValueEncoder,
  getOptionValueFormat,
  SelectedOptionDescription,
} from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import schema from '@config/out/schema.json'
import uiSchema from '@config/out/uiSchema.json'
import initialFormData from '@config/out/formData.json'
import { toFacts } from './to-facts'
import { colors } from './colors'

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

// Controlled when App passes value/onChange (banner/reset need formData);
// self-contained otherwise (tests render it bare).
export function SignalForm({ value, onChange }) {
  const [inner, setInner] = useState(initialFormData)
  const formData = value ?? inner
  const setFormData = onChange ?? setInner
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      formData={formData}
      validator={validator}
      widgets={{ SelectWidget: ColorSelectWidget }}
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
