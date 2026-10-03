import { useState } from 'react'
import Form from '@rjsf/core'
import validator from '@rjsf/validator-ajv8'
import schema from './generated/schema.json'
import uiSchema from './generated/uiSchema.json'
import initialFormData from './generated/formData.json'
import { toFacts } from './to-facts'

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
