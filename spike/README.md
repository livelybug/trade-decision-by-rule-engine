# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## 上手

```bash
nvm use 24.15.0   # vite/vitest 需要新版 Node（系统 node v10 跑不动）
cd spike
npm ci            # 全新克隆一次
npm test          # pretest  自动再生成 config/out/，再跑全部测试
npm run dev       # predev   同上，再起 dev server
npm run build     # prebuild 同上，再构建
```

三个入口都无需手动 gen——全新克隆开箱即跑。`spike/config/out/` 是未跟踪的再生成产物：永远不用 git restore，坏了就删掉重跑任一 gen 命令（再生成即还原）；源 YAML 有错时 pre 钩子会当场大声失败。

## gen：YAML 源数据 → 五份 JSON 产物

```bash
cd spike
npm run gen                            # 消费 spike/config，产物写入 spike/config/out（out/ 已 gitignore，predev/prebuild/pretest 自动再生成）
npm run gen -- <sourceDir> <outDir>   # 可选参数：指定另外的源数据/输出目录
node scripts/gen.mjs <sourceDir> <outDir>   # 仓库根目录等效写法
# Example
npm run gen -- scripts/config/2-nested/ scripts/config/2-nested/out
npm run gen -- scripts/config/3-sub-aggregates scripts/config/3-sub-aggregates/out

# 串联两步，等价于（各步亦可单独跑）：
#   npm run gen:colors -- <sourceDir>              # 第一步 assign-colors.mjs，只收 [sourceDir]
#   npm run gen:ui-schemas -- <sourceDir> <outDir> # 第二步 gen-ui-schemas.mjs
# 只给 <sourceDir> 不给 <outDir> 时，第二步仍写 live 的 spike/config/out/
# （除非有意改写 live 产物，务必带显式 outDir）；e2e 的 3/4 层嵌套 fixture 与下文 config 配置集即用此入口
```

`npm run gen` 串联两步：先 `gen:colors`（assign-colors.mjs，彩色分类的 LLM 步骤 — 检测到漂移才调用 API：color.backup.json 与 color.yaml 的 rubric/词表任一不一致、或备份缺失/损坏时，全量重问所有信号词，DeepSeek 走 openai 兼容 SDK，可用 LLM_BASE_URL/LLM_API_KEY/LLM_MODEL 换供应商），后 `gen:ui-schemas`（离线、确定性、fail-closed）。

输入 `spike/config/` 的 YAML 源数据（indicator.yaml、signal-type.yaml、rules.yaml、color.yaml）与可选的 color.backup.json（缺失时视为漂移、全量重问后自动生成，此后作为漂移检测输入：class/color/note rubric 镜像 + 词表/分配快照，任一漂移或备份损坏即触发全量重问，全部一致时零 API 调用），在 `spike/config/out/` 产出五份 JSON（untracked，predev/prebuild/pretest 自动再生成）：

- **schema.json / uiSchema.json / formData.json**（RJSF 表单的 what/how/data）：来自 indicator.yaml + signal-type.yaml  
- **rules.json**（json-rules-engine 可直接执行，与 spike/src/engine 样例同构的 `/indicators/top`）：来自 indicator.yaml 的 `rule: N` 绑定 + rules.yaml + signal-type.yaml
- **signal-type.json**（每个信号词的展示类别 long/short/neutral/not-ready，顺序保持）：来自 signal-type.yaml + color.yaml

应用经 vite 别名 `@config` 消费这些产物：默认指向 `spike/config`（live 配置集），设 `VITE_CONFIG_DIR`（shell 环境变量或 `spike/.env`，shell 优先；相对 spike/ 的路径，如某套演示配置集）可让应用改用另一个配置集。应用代码统一写 `import … from '@config/out/xxx.json'`。把应用指向另一套配置集需两步（predev 只再生成 live 的 out/，目标集的 out/ 要先手动生成）：

```bash
cd spike
npm run gen:ui-schemas -- scripts/config/1-flat scripts/config/1-flat/out
VITE_CONFIG_DIR=scripts/config/1-flat npm run dev      # 或写入 spike/.env（模板见 .env.example）
```

### 手动体验 gen:colors 的五个场景（config-gen-color 配置集）

`spike/scripts/config-gen-color/` 内置五套现成配置集，每套即一个 `[sourceDir]`（`signal-type.yaml` + `color.yaml`，集 1/2/4/5 另含 `color.backup.json`，集 3 无备份），均以**运行前**状态提交：

```bash
cd spike && npm run gen:colors -- scripts/config-gen-color/1-current-backup   # 集 1：备份当前
cd spike && npm run gen:colors -- scripts/config-gen-color/2-drifted-backup  # 集 2：备份漂移
cd spike && npm run gen:colors -- scripts/config-gen-color/3-no-backup       # 集 3：无备份
cd spike && npm run gen:colors -- scripts/config-gen-color/4                 # 集 4：词表重复（校验报错）
cd spike && npm run gen:colors -- scripts/config-gen-color/5                 # 集 5：信号词重复（校验报错）
```

- **集 1 — 备份当前**：color.yaml 词表恰好覆盖 signal-type.yaml 的词并集，备份与 rubric/词表一致 → **零 API 调用，无需 API key**（可离线）。预期输出：
  ```
  colors: assigned 0 new word(s), pruned 0 stale word(s)
  colors: backup current
  ```
- **集 2 — 备份漂移**：signal-type.yaml 新增了尚无类别覆盖的词（临界点提醒）→ 检测到漂移 → 全量重问全部 5 个词。**需设置 LLM_API_KEY**（或 DEEPSEEK_API_KEY）。预期输出：
  ```
  colors: regenerated 5 word(s) under current rubric
  colors: backup refreshed
  ```
- **集 3 — 无备份**：全新开始 → 同一全量分配路径。**需设置 LLM_API_KEY**。预期输出：
  ```
  colors: regenerated 5 word(s) under current rubric
  colors: backup written
  ```
- **集 4 — 词表重复（fail-closed 校验，#72）**：color.yaml 里 long 的词表把 多 写了两遍（`words: [多, 多]`）→ 在任何漂移检测、LLM 调用与写入**之前**报错退出（退出码 1，含堆栈）。**无需 API key**（可离线）。预期输出：
  ```
  Error: duplicate word 多 in color class long
  ```
  本集故意带了一份与 rubric/词表一致的"当前"备份也无济于事——重复是校验错误，不是漂移条件（CHECK 2 按集合比较，看不见重复）；color.yaml 与 color.backup.json 均保持原样，**无需还原**。
- **集 5 — 信号词重复（fail-closed 校验，集 4 的孪生）**：signal-type.yaml 里 type 2 的词表把 多 写了两遍（`signals: [多, 多, 空, NA]`）→ 同样在任何漂移检测、LLM 调用与写入**之前**报错退出（退出码 1，含堆栈）。**无需 API key**（可离线）。预期输出：
  ```
  Error: duplicate signal word 多 for signal type 2
  ```
  词并集会静默去重、备份也显示"一切正常"，正是这个盲区要求在校验层拦下；跨 type 重复（如 NA 同时挂在多个 type 下）仍是合法的，只有同一 type 自己的列表内重复才报错。文件保持原样，**无需还原**。

运行会原地改写该集的 `color.yaml` / `color.backup.json`（集 1 内容字节不变；集 4/5 在写入之前即报错，文件不动）。重复演示前先还原（仓库根目录执行；集 3 生成的备份是未跟踪文件，需手动删除；集 4/5 无需还原）：

```bash
git checkout -- spike/scripts/config-gen-color/
rm -f spike/scripts/config-gen-color/3-no-backup/color.backup.json
```

### 手动体验 gen:ui-schemas 的三个配置集（config 配置集）

`spike/scripts/config/` 内置三套现成配置集，每套即一个 `[sourceDir]`，含生成器要读的四件套（indicator.yaml、signal-type.yaml、rules.yaml、color.yaml）；集 1/2 另含 `color.backup.json`，集 3 无备份（gen:ui-schemas 本身从不读它）。`color.yaml` / `color.backup.json` 承自 config-gen-color 各集的**真实 gen:colors 运行产出**；三套的 indicator/rules 内容刻意不同，产物形态随之不同（集 2/3 词表同承 #74 产出，signal-type.json 相同，其余四份互异）。手动运行必须带显式 outDir（集内已 gitignore 的 `out/`），否则会改写 live 的 `spike/config/out/`（可再生成，但会让当前配置集漂移，不建议）：

```bash
cd spike && npm run gen:ui-schemas -- scripts/config/1-flat scripts/config/1-flat/out
cd spike && npm run gen:ui-schemas -- scripts/config/2-nested scripts/config/2-nested/out
cd spike && npm run gen:ui-schemas -- scripts/config/3-sub-aggregates scripts/config/3-sub-aggregates/out
```

每条命令在 `out/` 产出上文列出的五份 JSON（schema.json / uiSchema.json / formData.json / rules.json / signal-type.json）；`out/` 已 gitignore，重复演示无需还原（先删 `out/` 即可）。

- **集 1 — 1-flat（平铺）**：3 个方向指标（t2）+ 1 个过滤指标（t5），无任何聚合 → rules.json 的 `indicators` 为空数组、schema.json 全平铺（深度 1）。带备份。
- **集 2 — 2-nested（两层嵌套）**：位置聚合（derive）+ 顶层 decide → rules.json 首次出现聚合条目，schema.json 深度 2。带备份。
- **集 3 — 3-sub-aggregates（子聚合三层）**：波段 → 形态（子聚合）→ 叶子，rules.json 里 波段 条目**内嵌** `indicators: [形态]`，schema.json 深度 3。无备份。

集 1/2 的备份与词表恰好一致（当前），可**离线**跑完整 `npm run gen` 链（gen:colors 零 API 调用、文件字节不变，再 gen:ui-schemas）：

```bash
cd spike && npm run gen -- scripts/config/1-flat scripts/config/1-flat/out
# → colors: backup current（零 API 调用、文件字节不变），随后 wrote schema.json, …（一条命令即先前的 gen:colors + gen:ui-schemas 两步）
```

集 3 无备份，只跑 gen:ui-schemas 同样完全离线；若对它跑 gen:colors 会触发全量重问（需 LLM_API_KEY，且会改写 color.yaml 并生成未跟踪的 color.backup.json —— 还原：`git checkout -- spike/scripts/config/3-sub-aggregates/ && rm -f spike/scripts/config/3-sub-aggregates/color.backup.json`）。

### 覆盖检查单独跑（#85，fail-closed）

每次生成都内嵌覆盖检查 `checkCoverage`（`scripts/gen-ui-schemas.mjs`，产物装配之后执行，原有 allowed-set 报错保持优先）：每个聚合的可产出集（derive 信号 + default）必须 ⊇ 其子树叶类型递归并集，顶层（rule 1）的 decide 分支信号 + default 必须 ⊇ 全树叶并集；NA 例外（不适用不是票，#86）。任一缺失词即整次生成失败（退出码 1），报错点名规则与词，两种形态：

```
Error: rule 2 (indicator "波段") cannot produce 不能空 (derive + default must cover every leaf word beneath)
Error: rule 1 (top) cannot produce 临界点提醒 (decide + default must cover every leaf word in the tree)
```

对 spike/scripts 下的配置集单独跑检查 = 同一入口带显式 outDir（各集内 `out/` 已 gitignore，重复演示无需还原）：

```bash
cd spike
npm run gen:ui-schemas -- scripts/config/1-flat            scripts/config/1-flat/out
npm run gen:ui-schemas -- scripts/config/2-nested          scripts/config/2-nested/out
npm run gen:ui-schemas -- scripts/config/3-sub-aggregates  scripts/config/3-sub-aggregates/out
npm run gen:ui-schemas -- scripts/e2e/3-level              scripts/e2e/3-level/out
npm run gen:ui-schemas -- scripts/e2e/4-level              scripts/e2e/4-level/out
npm run gen:ui-schemas                                    # live（spike/config → spike/config/out）
```

通过时各打印一行 `wrote schema.json, … to <outDir>`；想亲见报错，临时删掉任一 rules.yaml 的覆盖性 derive/分支再跑（还原：`git checkout -- <该配置集目录>`）。检查器单测（缺失词报错、NA 豁免、报错优先级）在 `scripts/gen-ui-schemas.test.mjs` 的 coverage 块；六套源满填输入过引擎 `expandRules` 的回归网在 `scripts/gen-coverage.test.mjs`。

### gen:dispatch_indicator_values：派发用的 indicator.values.yaml（#101，独立命令）

`gen:dispatch_indicator_values` 读一个配置集的 `indicator.yaml` 与 `signal-type.yaml`，在 `indicator.yaml` 旁边写出 `indicator.values.yaml`。文件里每一行（叶子、聚合、顶层 `rule: 1` 绑定）都列出它能取的全部信号词。

- **叶子行**：原样取其 type 的信号词表（含 NA）。
- **聚合行与顶层绑定**：取子树叶类型的递归并集（深度优先、按首次出现排序、去重）。
- **校验**：复用 `gen-ui-schemas` 的同一组检查，报错文字一致；任一不通过即退出码 1。

```bash
cd spike
npm run gen:dispatch_indicator_values -- <sourceDir>
npm run gen:dispatch_indicator_values -- scripts/config/2-nested   # 写入 scripts/config/2-nested/indicator.values.yaml
```

- `<sourceDir>` 必填，一次只处理一个配置集目录。
- 缺参数时，stderr 打印一行 usage 并退出码 1：
  ```
  usage: npm run gen:dispatch_indicator_values -- <sourceDir>
  ```
- **独立命令**：不接入 `predev` / `prebuild` / `pretest`，也不在 `npm run gen` 里串联。`npm test`、`npm run dev`、`npm run build` 都不会生成它，需要时手动跑。
- **产物不入库**：`spike/.gitignore` 用单行 `indicator.values.yaml` 忽略任意层级的同名文件（无斜杠的模式匹配所有深度），因此 live `config/` 与各配置集目录下的产物都不被 git 跟踪。

## e2e：一条命令跑通 生成 → 满填 → 决策（#91）

不碰 UI、不写测试代码，一条命令看引擎对一套配置集作出决策。`npm run e2e -- <setDir>`（`outDir = <setDir>/out`；缺参数 → 打印 usage 一行 + 退出码 1）串起三步：

1. **gen 全链**：子进程 `npm run gen -- <setDir> <setDir>/out`，即上文 gen:colors + gen:ui-schemas 两步；
2. **满填**：读 `out/formData.json`，给每个叶子的 `signal` 填其类型词表的**首个非 NA 词**（来源 `out/signal-type.json`），原地写回——与 `gen-coverage.test.mjs` 的满填约定同一条规则；
3. **决策**：`node src/cli-form.js out/formData.json out/rules.json out/signal-type.json`，结果树打印并存入 `out/result.json`。

**通过 = 退出码 0**（工作流跑通器，非测试套件，不做内容断言）：

```bash
cd spike
npm run e2e -- scripts/config/2-nested          # 集 2 备份当前：gen:colors 零 API 调用，可离线
npm run e2e -- scripts/config/3-sub-aggregates  # 集 3 无备份：走 LLM 全量重问，key 自动从 spike/.env 加载
```

- **产物**（`<setDir>/out/`）：五份 gen JSON（schema.json / uiSchema.json / formData.json / rules.json / signal-type.json）+ 满填后的 `formData.json` + `result.json`。没有 `out/input.json` / `signal-type.engine.json`——facts 1 转换在 cli-form 进程内完成；`color.backup.json` 写在 `color.yaml` 旁边（配置集目录内），不在 out/。
- **`src/cli-form.js`（决策 CLI）**：argv `[formData.json] [rules.json] [signal-type.json]` 三者均必填（缺任一 → usage + 退出码 1），进程内跑 `runEngine(toFacts(formData), rules, toEngineSignalType(signalType))`，打印 `tree`。与 `src/engine/cli.js` 并存、输入不同：后者是引擎原始 CLI，吃字符串数组形状的 signal-type。
- **副作用（有意保留，不自动还原）**：改写后的 `color.yaml` 与新生成的 `color.backup.json` 留在磁盘（集 2 备份当前、字节不变；集 3 还原（自 spike/）：`git checkout -- scripts/config/3-sub-aggregates/ && rm -f scripts/config/3-sub-aggregates/color.backup.json`）；`out/` 已 gitignore，无需还原。

## 测试

```bash
cd spike
# 全新克隆直接 npx vitest run（绕过 npm test 的 pretest）前，先跑一次：npm run gen:ui-schemas
npm test                                              # 全部测试（vitest run）
npx vitest run scripts/gen-ui-schemas.test.mjs     # generator unit tests + #85 checker block (R1)
npx vitest run scripts/gen-ui-schemas.e2e.test.mjs # e2e fixture deep-equals (3/4-level)
npx vitest run scripts/config.test.mjs             # three config sets generate green (R2)
npx vitest run scripts/gen-coverage.test.mjs       # regression net + 3-sub CLI acceptance (R3/R5)
npx vitest run scripts/gen-dispatch-indicator-values.test.mjs     # dispatch values unit tests (#101)
npx vitest run scripts/gen-dispatch-indicator-values.e2e.test.mjs # dispatch values e2e over 7 sets (#101)
npx vitest                                            # watch 模式，随改随跑
npm run lint                                          # oxlint
npx vitest run <file> -t "R5"                     # single test by name (e.g. the acceptance test)
```

- **端到端**（`scripts/gen-ui-schemas.e2e.test.mjs`）：以子进程跑真实生成脚本（`[sourceDir] [outDir]` 参数），消费 `scripts/e2e/3-level`、`scripts/e2e/4-level` 两组嵌套 fixture，断言五份产物与重复生成幂等；产物写入临时目录，测试结束自动清理
- **gen:colors 演示配置集**（`scripts/config-gen-color.test.mjs`）：把五套 `config-gen-color/` 配置集各复制到临时目录、子进程实跑真实脚本（不动仓库文件），断言上文各场景的预期输出与"文件保持原样"；集 1/4/5 剥离 key 证明可离线，集 2/3 调真实 LLM 重问全部 5 词（无 key 时自动跳过）
- **gen:ui-schemas 演示配置集**（`scripts/config.test.mjs`）：把三套 `config/` 配置集各复制到临时目录、以显式 outDir 子进程实跑真实生成器（不动仓库文件，live `config/out` 断言不变），断言五份产物齐全、三套产物形态互异（平铺/两层/子聚合），且带备份的两套可剥离 key 离线跑完整 gen 链（backup current、文件字节不变）
- **覆盖回归网 + 引擎 CLI 验收**（`scripts/gen-coverage.test.mjs`，#85）：六套源（live + 三套 config + 两套 e2e）进程内经 buildArtifacts 生成、signal-type 适配回引擎字符串数组形状、满填输入（每叶子取其类型首个非 NA 词）过 `expandRules` 不炸；3-sub-aggregates 另以真实 `cli.js` 子进程复现 #85 手工红测——`形态` 解析为一张派生票（非展平叶子）
- **派发值生成单元测试**（`scripts/gen-dispatch-indicator-values.test.mjs`，#101）：2-nested 与 issue #101 合约示例逐字节一致、子聚合并集递归穿透（波段 含 形态 的叶子）、key 顺序与 note 保留、重复生成字节稳定、fail-closed 报错
- **派发值生成端到端**（`scripts/gen-dispatch-indicator-values.e2e.test.mjs`，#101）：以子进程跑真实脚本；7 套配置集各复制到临时目录，只写该目录的 `indicator.values.yaml`，断言值与顶层形态、重复运行幂等；无参数时退出码 1 并打印 usage
- **组件/逻辑测试**（`src/*.test.jsx`、`src/signal-progress.test.js`）：信号录入表单、进度统计与引擎横幅（#41）
