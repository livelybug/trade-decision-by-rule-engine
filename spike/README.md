# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## gen：YAML 源数据 → 五份 JSON 产物

```bash
cd spike && npm run gen                  # 消费 docs/FRD/sample-data，产物写入 src/generated
node spike/scripts/assign-colors.mjs     # 仓库根目录等效写法：第一步 gen:colors
node spike/scripts/gen-ui-schemas.mjs    # 仓库根目录等效写法：第二步 gen:ui-schemas
# 可选参数 [sourceDir]（assign-colors）/ [sourceDir] [outDir]（gen-ui-schemas）：
# 指定另外的源数据/输出目录（e2e 的 3/4 层嵌套 fixture 即用此入口）
```

`npm run gen` 串联两步：先 `gen:colors`（assign-colors.mjs，彩色分类的 LLM 步骤 — 检测到漂移才调用 API：color.backup.json 与 color.yaml 的 rubric/词表任一不一致、或备份缺失/损坏时，全量重问所有信号词，DeepSeek 走 openai 兼容 SDK，可用 LLM_BASE_URL/LLM_API_KEY/LLM_MODEL 换供应商），后 `gen:ui-schemas`（离线、确定性、fail-closed）。

输入 `docs/FRD/sample-data/` 的 YAML 源数据（indicator.yaml、signal-type.yaml、rules.yaml、color.yaml）与备份 color.backup.json（漂移检测器：class/color/note rubric 镜像 + 词表/分配快照，任一漂移或备份缺失/损坏即触发全量重问，全部一致时零 API 调用），在 `spike/src/generated/` 产出五份 JSON：

- **schema.json / uiSchema.json / formData.json**（RJSF 表单的 what/how/data）：来自 indicator.yaml + signal-type.yaml
- **rules.json**（json-rules-engine 可直接执行，与 spike/src/engine 样例同构的 `/indicators/top`）：来自 indicator.yaml 的 `rule: N` 绑定 + rules.yaml + signal-type.yaml
- **signal-type.json**（每个信号词的展示类别 long/short/neutral/not-ready，顺序保持）：来自 signal-type.yaml + color.yaml

## 测试

```bash
cd spike
npm test                                              # 全部测试（vitest run）
npx vitest run scripts/gen-ui-schemas.test.mjs        # 仅生成器单测
npx vitest run scripts/gen-ui-schemas.e2e.test.mjs    # 端到端
npx vitest                                            # watch 模式，随改随跑
npm run lint                                          # oxlint
```

- **端到端**（`scripts/gen-ui-schemas.e2e.test.mjs`）：以子进程跑真实生成脚本（`[sourceDir] [outDir]` 参数），消费 `scripts/e2e/3-level`、`scripts/e2e/4-level` 两组嵌套 fixture，断言五份产物与重复生成幂等；产物写入临时目录，测试结束自动清理
- **组件/逻辑测试**（`src/*.test.jsx`、`src/signal-stats.test.js`）：信号录入表单与统计逻辑
