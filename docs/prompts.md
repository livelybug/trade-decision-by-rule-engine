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
  - Maybe update the @spike/src/generated/uiSchema.json or spike/src/generated/schema.jsoncan fix it. Use the skill /find-docs  if you need to confirm from the docs of react-jsonschema-form

Please update #2 accordingly after confirm.