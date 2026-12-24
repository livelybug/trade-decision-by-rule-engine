# 决策规则引擎 — UI/UX 需求 Brief

## 1. 产品一句话

用户面对若干个（可能十几个）指标行，逐行录入信号（枚举可配置），由规则聚合出吸顶的综合交易结论。

## 2. 用户与情境

- 单用户（开发者本人），无登录、无多角色。
- 设备：桌面浏览器 + 手机浏览器，响应式为硬约束。

## 3. 核心概念与术语

| 术语 | 定义 |
|------|------|
| 指标 | 一行录入单元，隶属一个类别 |
| 二级指标 | 挂在某指标下的子指标，层级最深一层（v1） |
| 信号枚举 | 每个信号类型各一组可选取值集，由配置文件驱动，类型数量随配置增减、不固定；示例：多 / 空 / NA / 等待、临界点提醒 / NA、不能空 / 不能多 / NA / 等待 等 |
| 语义 | 指标的录入方式：`rollup`（父=子多数派自动汇总，父只读 |
| 综合结论 | 规则引擎对全部已录入信号的聚合输出 |
| 命中规则 | 引擎返回的触发规则（名称/条件），用于解释结论 |

## 4. 信息架构（单页三区，自上而下）

### 4.1 结论横幅（吸顶，桌面/手机常驻）

- 大字结论（文字如「多」，颜色由信号词经 §6 配置链路推导）。
- 计数条：按信号词原样计数（多 12 · 空 5 · 等待 3 …），桶数量随配置增长；颜色走同一配置链路（见 §6）。
- 录入进度：`87 / 120`（值≠未输入的行数 / 总行数）。
- 可展开「命中规则」详情：触发规则名 + 条件摘要。

### 4.2 工具条

- 搜索框（按指标名过滤）。
- 「只看未输入」开关（录入加速器，与搜索可叠加）。
- 全部展开 / 全部折叠。
- 「重置」按钮（见 §5.3）。

### 4.3 指标列表

- 按类别分组；组头可折叠，显示该组小结计数（各信号词行数）。
- 行内元素：指标名 + 信号控件（见 §5.1）。
- 二级指标：缩进展示，父行可展开/折叠子行。
- `rollup` 指标：父行为只读展示（汇总结果 + 标记），无录入控件。

## 5. 交互规则

### 5.1 信号控件

- 每行 = **下拉框 + 左右两边挂循环按钮**。
- 循环按钮：每按一次按枚举定义顺序切换到下一个或上一个值，末尾回绕到第一个。

### 5.2 导航与过滤

- 组折叠状态、搜索词、「只看未输入」独立生效、可叠加。
- 手机上组头在滚动时吸顶（组切换时替换）。

### 5.3 重置（破坏性操作）

- 点击后弹二次确认，文案写明后果：「将清空 N 个已填信号」。
- 确认后全部行回到初始值；取消则不动。

## 6. 视觉与颜色语义

- 颜色只来自配置，CSS/JS 不硬编码任何 信号词→颜色、类别→颜色 或下拉位置→颜色 映射。推导链路：信号词 → 类别（生成物 `spike/config/out/signal-type.json` 的 `{word, class}` 对，由 assign-colors 生成器从 `color.yaml` 词表烘焙）→ 颜色（`spike/config/color.yaml` 各 class 条目），以内联样式写原始 CSS 颜色关键字（red/green/grey/orange；不调 hex、不建 token 字典）。
- 未知信号词：渲染层不着色（resolver 返回空，无硬编码兜底色）。「未输入」是 UI 状态而非类别，保持弱化样式、不进链路。综合结论自 #41 起由规则引擎 overall 给出（原多空票多数派统计模块 signal-stats 已删）。
- 当前配置集的示例（按四类，非规则）：**红 = long（多 / 不能空），绿 = short（空 / 不能多），灰 = neutral（NA / 临界点提醒），橙 = not-ready（等待 / 未就绪）**；
- 结论横幅与行内信号用同一套 类别→颜色 映射，全局一致。

## 7. 响应式断点要求

- 保留工具条，指标名+控件同屏多列可见。结论横幅（结论+进度常驻）；组头吸顶；控件点击区 ≥44px。

## 8. 原型 mock 数据

- 指标清单：约 120 行（对齐 §4.1 进度示例），含类别分组、父子层级、`rollup` / `manual` 语义混合。
- 信号枚举：各信号类型的取值集（见下方「一、信号类型」）；颜色按 §6 配置链路推导。
- 综合结论与命中规则：真实引擎输出（#41 结论横幅、#43 命中规则面板），形状对齐 §3（结论枚举值；规则名 + 条件摘要）。

```markdown

## 一、信号类型

```yaml
- type: 1
  signals: []
  description: 由子指标共同决定
- type: 2
  signals: [多, 空, NA, 等待]
  description: 明确方向性信号
- type: 3
  signals: [临界点提醒, NA]
  description: 提示关键位置或转折可能
- type: 4
  signals: [不能空, 不能多, NA, 等待]
  description: 限制方向性操作
- type: 5
  signals: [NA, 等待]
  description: 仅用于过滤或条件判断
- type: 6
  signals: [NA, 未就绪]
  description: 仅用于过滤或条件判断
```


## 二、各交易指标明细

* 信号类型：请见上一个章节。

```yaml
- name: EMA89 + DKX
  type: 2
- name: HHHL / LHLL
  type: 2
- name: 连续 4 根同向线
  type: 3
- name: Dows 123
  type: 2
- name: S&R（支撑阻力）
  type: 1
  note: 由下方两个子指标共同决定
  children:
    - name: No short fall close to S
      type: 4
    - name: No long up close to R
      type: 4
- name: MAs flatten or oscillate no trade
  type: 5
- name: MAs of TF of one level higher flatten or oscillate no trade
  type: 5
- name: Forecast
  type: 1
  note: 由下方两个子指标共同决定
  children:
    - name: Expected price movement
      type: 6
    - name: SL too small
      type: 6

```

```

## 9. 风格
- 颜色： /Users/cathy/Documents/src/quant/trade-decision-by-rule-engine/.claude/skills/web-design-engineer/references/style-recipes/apple-hig.md

## 10. 验收要点

- 结论横幅滚动任意位置均可见。