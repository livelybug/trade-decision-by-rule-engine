# trade-fixed.js 技术说明 for developer

Text description: [trade-fixed-technical-doc-for-llm.md](./trade-fixed-technical-doc-for-llm.md)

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
