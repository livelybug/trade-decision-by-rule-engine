# General Rule
* Use the "/find-docs" skill to retrieve documentation for React JSON Schema Form (RJSF) or json-rules-engine when you are lack of or not sure if you have suffient knowledge for the task.

# AGENTS.md

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), used as-is. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

# Project Structure
## Source code root
* spike/
## Pre-Processing scripts
* spike/scripts
## Frontend - React.js
* spike/src
## Rule Engine
* spike/src/engine
