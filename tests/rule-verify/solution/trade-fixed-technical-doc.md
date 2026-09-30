# trade-fixed.js 技术说明

对象：`tests/rule-verify/trade-fixed.js`。它是 [nested-facts-on-engine-discuss.md](./nested-facts-on-engine-discuss.md) 中"方案 B + (对每组二级指标的值先做 count，再用规则引擎得到每组的结果)：通用动态 Fact + JSON 驱动"的完整落地：任意深度嵌套的聚合指标 + 顶部统一决策。

---

## 第一部分：系统逻辑与设计思路

### 1.1 业务在做什么

指标（indicator）各自产出一票信号 `long / short / wait`：

- **直接指标**（macd、rsi）：输入里就是一票；
- **聚合指标**（boll、vol）：对子指标计票，按 `derive` 阈值派生出**自己的一票**；聚合可任意深度嵌套——**一个子聚合在父节点里恰好占一票**（派生票），而非其全部子指标各占一票；
- **top 决策**：把全部一级指标（直接 + 顶级聚合，各一票）再计票，按 `decide` 规则得出唯一 `overall`；无命中 → `top.default`。

内置示例的真实运行结果（`node trade-fixed.js`）：

```json
{ "macd": "long", "rsi": "short", "boll": "long", "vol": "long", "overall": "wait" }
```

overall 是 wait 而非 long：top-long 要求 `long ≥ 2 且 short = 0`，而 rsi 投了 short（short:1）→ 两条 decide 均未命中 → 走 `top.default`。"全票一致才动手"是配置表达的，不是硬编码。

### 1.2 核心解决思路（三条）

| # | 思路 | 落点 |
|---|---|---|
| 1 | **算术下沉**：多数投票是算术不是布尔——做成一个通用 dynamic fact（`signal-tally`），写一次服务所有节点；规则只做"计数 vs 阈值"的布尔比较 | `registerTallyFact` |
| 2 | **结构外置**：层级、阈值、default 全在 reduced JSON；直连指标、未列名子组由展开器从输入推导，配置零提及 | `expandRules` |
| 3 | **顺序编码进 priority**：引擎不懂依赖，但按 priority 桶高→低求值——"子先于父"编码为 `depth×100`，派生票经 success 处理器回写 almanac | `buildRules` + `registerSuccessHandler` |

其中固定件（tally fact、success 处理器、装载器）只写一次永不随配置变；变的只有 reduced JSON。

### 1.3 图 1：端到端管线

```mermaid
flowchart LR
    IN["input.json<br/>signals 树"] --> X
    RL["rules.json（reduced）<br/>只写聚合"] --> X["expandRules<br/>co-walk 展开"]
    X --> NT["扁平节点表<br/>nodes / directs / top"]
    X -.-> DBG["rules-expanded.json<br/>调试 dump"]
    NT --> BR["buildRules<br/>派生规则 + 决策规则"]
    NT --> FIX["registerTallyFact<br/>registerSuccessHandler"]
    BR --> RUN["engine.run"]
    FIX --> RUN
    RUN --> OUT["events + almanac<br/>→ render 镜像树 + overall"]
```

### 1.4 图 2：嵌套投票模型（内置示例的真实票数）

```mermaid
flowchart TD
    U["upper · wait"] --> B
    M["mid · long"] --> B["boll（聚合）<br/>tally {long:2, wait:1} ⇒ long≥2 ⇒ long"]
    L["lower · long"] --> B
    OB["obv · long"] --> V
    VR["vr · long"] --> V["vol（聚合）<br/>tally {long:2} ⇒ long==2 ⇒ long"]
    MACD["macd · long（直接）"] -->|1 票| T
    RSI["rsi · short（直接）"] -->|1 票| T["top tally {long:3, short:1}<br/>long≥2 ✓ 但 short=0 ✗ ⇒ overall = wait"]
    B -->|派生 1 票| T
    V -->|派生 1 票| T
```

更深的嵌套同理递归：子聚合在父的 tally 里就是一票，父在祖父里又是一票。

### 1.5 图 3：一次 `engine.run` 内的求值时序

```mermaid
sequenceDiagram
    participant M as main()
    participant E as Engine
    participant A as Almanac
    M->>E: run({ userInput })
    E->>A: ① boll/vol 桶（priority 100）：signal-tally 收组内叶子票并计票
    E->>A: 命中 → success 处理器 addFact("boll-signal","long")
    E->>A: ② top 桶（priority 1）：tally = macd + rsi + boll-signal + vol-signal
    E-->>M: 无 trade event → overall = top.default("wait")
    M->>A: render：逐节点 factValue 读派生票 → 镜像树
```

有更深层嵌套时同一模式逐桶重复（depth-2 桶先于 depth-1，顶层最后）。

### 1.6 signal-tally 的三类票源

```text
signal-tally(params = { sources, all }) → { long: n, short: n, wait: n }
  tally 先按 all(signalKinds) 全部置 0                        # 防 path 取到 undefined
  对每个 source 并行（Promise.all）：
    {indicator, default} → factValue("<indicator>-signal")，throw 则 default  # 子聚合派生票
    {path}               → factValue("userInput", null, path)                 # 直属叶子票
    {path, group}        → 同上，再递归展平整棵子树收全部 .signal             # 未列名子组
  逐票 tally[s] ?? 0 后 +1                                    # 未知信号也不丢
```

---

## 第二部分：关键实现要点与决策记录

### 2.1 expandRules：reduced 配置与输入 co-walk → 扁平节点表

**为什么**：配置只写"差异"（聚合的派生规则）；直连指标的路径、输入里已存在的分组结构属重复信息，从输入推导即可——输入结构变了配置不用改。

**方案**：单遍 co-walk。对每个聚合节点，把输入子节点三分类——已列名子聚合（`{indicator, default}` 派生票）、直属叶子（`{path: …signal}`）、未列名子组（`{path, group: true}` 整树展平）；配置声明了但输入缺失的子聚合补一条 default 派生票（缺席也有票，票数恒定，阈值才有稳定含义）。

**数据结构**：扁平节点表 `nodes[]`（name/path/depth/priority/default/derive/sources/children）而非嵌套树——装载器一次线性遍历即可生成全部规则；渲染时 `byName` Map O(1) 查子节点；可直接 dump 成 JSON 调试。无已列名子聚合的节点退化为整树展平，与两层版行为逐字节等价（回归锚点）。

### 2.2 priority 即拓扑序（depth×100 + 边校验）

**为什么**：引擎没有规则依赖声明；若父先于子求值，父读不到子的派生 fact → catch → 投 default——不报错、给出看似合理的错票，是最危险的一类静默失败。

**方案**：默认 `priority = depth×100`，top 固定最低（默认 1）；展开期对每条 parent→child 边断言 `child.priority > parent.priority`，违反即 throw（带双方名字与数值）。×100 给同层手动覆盖留空间。引擎按桶高→低逐桶求值、同桶并行——每个深度层天然是一个并行波前。

### 2.3 派生票回写：全局 success 处理器 + almanac.addFact

**为什么**：子聚合"恰好一票"要进入父的 tally，父必须能按名读到它；这是引擎官方的 rule-chaining 模式（旧名 `addRuntimeFact` 已 deprecated）。

**方案**：全局唯一 `engine.on('success')`，`event.type === 'derived'` 时 `almanac.addFact("<indicator>-signal", signal)`。兜底链：派生规则全未命中 → fact 从未写入 → 父 tally 里 `factValue` throw → catch → 投 default。default 在展开期已补全（`r.default || 'wait'`），引用处免回退。

### 2.4 signal-tally：一次计算、多处复用（性能核心）

- **pre-zero**：tally 先按 signalKinds 全部置 0——否则 `path: $.wait` 在无 wait 票时取到 undefined，operator 比较静默 false，规则"莫名"不命中且无任何报错。
- **cache: true**：fact 缓存按 params 取键；同一节点的 N 条 derive 规则传的是**同一个 `sources` 引用** → N 条规则共享一次计票。全引擎计票次数 = 节点数（+top 一次），与 derive 条数无关。
- **Promise.all** 并行解析各票源。
- **未知信号也计数**（`tally[s] ?? 0` 后 +1）：不丢票，只是没有规则引用它——效果是稀释多数，宁可保守。
- **规模**：规则数 = Σ(各聚合 derive 条数) + decide 条数，随配置线性；对照方案 B 的 C(n,k) 组合膨胀（见 nested-facts-on-engine.md 对比表）。

### 2.5 未列名子组的整树展平（flattenSignals）

**为什么**：输入里未被配置点名的子组（乃至任意更深的结构）仍应参与投票，不强迫配置枚举所有叶子。

**算法**：DFS——遇 `.signal` 字符串叶子即收，其余对象递归；一次遍历 O(叶子数)，深度无关。

### 2.6 嵌套镜像输出（render）

**为什么**：给人看的输出应镜像输入分类法，才能逐票人工核对；同时是回归锚点——未声明嵌套的配置，输出与两层版逐字节相同。

**方案**：从扁平节点表重建树：direct 仍标量；聚合 = `{signal, 已列名子节点递归}`；signal 读取同样 try/catch → default；overall 取第一个 trade event，否则 top.default。

### 2.7 加载期 fail-fast 校验 ↔ 各自防住的静默失败

| 校验（expandRules 内 throw） | 防住的静默失败 |
|---|---|
| 名字全局唯一 | fact key 同名互相覆盖，一票被另一票顶掉 |
| 名字禁含 `.` | 被拼进 JSON path（`$.signals.<name>.signal`）后误解析成嵌套路径 |
| priority 整数 ≥1 且逐边递增 | 父先于子求值 → 派生票读不到 → 全线 default |
| 声明嵌套/子聚合但输入是叶子 | shape 不匹配 → 展平或取值为空 → 错票 |

### 2.8 已知边界与坑位（记录在案）

- `engine.run({ userInput })` 必须带花括号：run 把参数每个顶层 key 注册为同名 fact，不带则注册的是 `signals`、各指标名而非 `userInput`。
- 同一节点多条 derive 同时命中（阈值区间重叠）→ `addFact` 同 key 后写覆盖，票取决于桶内完成顺序；约定 derive 条目互斥（示例配置即如此）。
- `rules-expanded.json` 每次运行覆写，仅作调试用途。
