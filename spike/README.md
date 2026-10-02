# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## gen:ui-schemas：YAML 源数据 → 四份 JSON 产物

```bash
cd spike && npm run gen:ui-schemas        # 消费 docs/FRD/sample-data，产物写入 src/generated
node spike/scripts/gen-ui-schemas.mjs     # 仓库根目录等效写法
# 可选参数 [sourceDir] [outDir]：指定另外的源数据/输出目录（e2e 的 3/4 层嵌套 fixture 即用此入口）
```

输入 `docs/FRD/sample-data/` 的三份 YAML，在 `spike/src/generated/` 产出四份 JSON：

- **schema.json / uiSchema.json / formData.json**（RJSF 表单的 what/how/data）：来自 indicator.yaml + signal-type.yaml
- **rules.json**（json-rules-engine 可直接执行，与 tests/rule-verify 样例同构的 `/indicators/top`）：来自 indicator.yaml 的 `rule: N` 绑定 + rules.yaml + signal-type.yaml

## 测试

```bash
cd spike
npm test                                              # 全部测试（vitest run）
npx vitest run scripts/gen-ui-schemas.test.mjs        # 仅生成器单测
npx vitest run scripts/gen-ui-schemas.e2e.test.mjs    # 端到端
npx vitest                                            # watch 模式，随改随跑
npm run lint                                          # oxlint
```

- **端到端**（`scripts/gen-ui-schemas.e2e.test.mjs`）：以子进程跑真实生成脚本（`[sourceDir] [outDir]` 参数），消费 `scripts/e2e/3-level`、`scripts/e2e/4-level` 两组嵌套 fixture，断言四份产物与重复生成幂等；产物写入临时目录，测试结束自动清理
- **组件/逻辑测试**（`src/*.test.jsx`、`src/signal-stats.test.js`）：信号录入表单与统计逻辑
