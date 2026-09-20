import { useState } from 'react'
import Form from '@rjsf/core'
import validator from '@rjsf/validator-ajv8'
import schema from './generated/schema.json'
import uiSchema from './generated/uiSchema.json'
import initialFormData from './generated/formData.json'

export function SignalForm() {
  const [formData, setFormData] = useState(initialFormData)
  return (
    <Form
      schema={schema}
      uiSchema={uiSchema}
      formData={formData}
      validator={validator}
      onChange={({ formData: next }) => setFormData(next)}
    />
  )
}
