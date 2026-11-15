# formData（facts 2，输入侧）

* formData is an in-memory JavaScript object held in React component state within the Form component. When you type into a field, that in-memory formData state does update dynamically in real time.

Commit b6365c235de23161654438b86567ab4394e1eb55 printed the `formData` to console.

`formData` example:

```json
{
  "indicators": [
    {
      "id": 0,
      "name": "EMA89 + DKX",
      "signal": "空"
    },
    {
      "id": 1,
      "name": "HHHL / LHLL",
      "signal": "多"
    },
    {
      "id": 2,
      "name": "连续 4 根同向线",
      "signal": "临界点提醒"
    },
    {
      "id": 3,
      "name": "Dows 123",
      "signal": "空"
    },
    {
      "id": 4,
      "name": "S&R(支撑阻力)",
      "children": [
        {
          "id": 5,
          "name": "No short fall close to S",
          "signal": "等待"
        },
        {
          "id": 6,
          "name": "No long up close to R",
          "signal": "NA"
        }
      ]
    },
    {
      "id": 7,
      "name": "MAs flatten or oscillate no trade",
      "signal": "等待"
    },
    {
      "id": 8,
      "name": "HTF(+1) MAs flatten or oscillate no trade",
      "signal": "等待"
    },
    {
      "id": 9,
      "name": "Forecast",
      "children": [
        {
          "id": 10,
          "name": "Expected price movement",
          "signal": "NA"
        },
        {
          "id": 11,
          "name": "SL too small",
          "signal": "未就绪"
        }
      ]
    }
  ]
}

​​```

* The submit button just triggers the browser's native form submission, which RJSF intercepts and hands off to your own onSubmit callback. Not needed for now.

# 映射规格：facts 2 → facts 1

上文 formData 即 **facts 2**（表单原始树，RJSF 数组形态）；映射层把它转成 **facts 1**（引擎事实，`engine.run(facts)` 的入参，键控嵌套对象）。

## 差异清单与逐条映射规则

| 维度 | facts 2（formData） | facts 1（engine facts） | 映射规则 |
| --- | --- | --- | --- |
| 容器 | `indicators`：节点数组 | `signals`：键控嵌套对象 | 数组逐项转为以 name 为键的对象成员；facts 1 全树不含任何数组，json-rules-engine 的 path 可直接寻址每个叶子（例：`signals.S&R(支撑阻力).children.No short fall close to S.signal`） |
| 键 | `id` + `name` | 仅 name，原样作键 | name 直传不转写（name 来自 indicator.yaml，即指标身份）；`id` 丢弃，原因见下；其余字段（如生成器支持的 `note`）同样不进 facts 1——facts 1 只承载 name、children、signal |
| children | 子节点数组，结构与父节点相同 | 同名 `children` 键控对象 | 与父节点同一套规则递归映射 |
| signal 值 | 表单 schema 约束的枚举字符串 | 原样直传（NA 除外，见「未录入、NA 同映射为 {}」） | 与语言无关：合法取值已由 signal-type.yaml 生成的表单 schema 在输入侧约束，映射层不持有、不维护枚举转换表；除 NA（映射层唯一硬编码的枚举字面量）外，枚举值改名，映射层零改动 |
| 未录入 | 初始 formData 的行没有 `signal` 字段 | 叶子对象省略 `signal` 键 | 见「未录入、NA 同映射为 {}」 |

**`id` 为何不进 facts 1** — id 是生成脚本按全树位置赋的连续编号（见 design-maintain-ui.json.md：id 全树连续编号从 0 起），indicator.yaml 一旦增删或重排指标，id 整体漂移，不是稳定身份；name 来自 indicator.yaml，才是指标身份。facts 1 以 name 为键已完整承载身份，保留 id 只会引入一份会失真的冗余。

**未录入、NA 同映射为 {}** — NA 是合法枚举值，语义是「已录入、该项不适用」；未录入是「还没填」。两者在表单层可区分，但不适用 ≠ 票（#86）：NA 叶子既不参与计票、也不否决，与未录入等效，映射层据此把 NA 同未录入处理。若把未录入或 NA 以任何枚举值留在 facts 1（空串、null 同理），引擎会把「没填/不适用」当「已确认」参与多数决或否决，直接违背 #19 的验收（有指标未录入时不误报 多/空）。规定：

* `signal` 键在且仅在用户录入了一张票时存在。未录入、NA = 省略 `signal` 键，叶子同映射为 `{}`；节点键保留，facts 1 树形恒与 indicator.yaml 一致，「指标缺失」与「信号未录入」可区分
* NA 是映射层唯一硬编码的枚举字面量——「无枚举转换表」规则的唯一文档化例外；映射层仍不持有转换表，NA 以外的值（含未知值）原样直传
* 两个 NA 各归其层：表单层 不适用（用户所选，映射层删除该 signal）vs 引擎层弃权（S&R 规则 `default: NA`，留在 rules.yaml——没有任何规则读取该词）
* 引擎侧缺键即缺事实：各规则按 fail-closed default 兜底（顶层 等待、S&R NA 弃权、Forecast 未就绪），无需「已录入」布尔标记
* type 1（整合型）表单本就无 signal 输入，天然满足不变式：只有 `children`、永远无 `signal` 键

**前提：name 唯一性** — 键控嵌套依赖 name 不重名（同名键会静默相互覆盖）。范围为**全树全局唯一**，而非仅同级；gen-ui-schemas 生成时已 fail-closed 强制（重名、含 `.` 均生成失败——`.` 是引擎 path 的分隔符），映射层据此免校验。

## 输入 → 输出示例（改编自上文样例）

facts 2（含嵌套 children 与未录入行）：

```json
{
  "indicators": [
    { "id": 1, "name": "HHHL / LHLL", "signal": "多" },
    {
      "id": 4,
      "name": "S&R(支撑阻力)",
      "children": [
        { "id": 5, "name": "No short fall close to S", "signal": "等待" },
        { "id": 6, "name": "No long up close to R", "signal": "NA" }
      ]
    },
    { "id": 7, "name": "MAs flatten or oscillate no trade" }
  ]
}
```

映射后 facts 1：

```json
{
  "signals": {
    "HHHL / LHLL": { "signal": "多" },
    "S&R(支撑阻力)": {
      "children": {
        "No short fall close to S": { "signal": "等待" },
        "No long up close to R": {}
      }
    },
    "MAs flatten or oscillate no trade": {}
  }
}
```

（`MAs flatten or oscillate no trade` 未录入 → `{}`；`No long up close to R` 录入为 NA（不适用）→ 同未录入映射为 `{}`——两种状态在 facts 1 中同形、不可区分。）

## 实现挂点（#21 落地）

* 定义位置：spike/src 下与 signal-stats.js 并列的纯函数模块，`toFacts(formData)`：入参 facts 2，返回 facts 1；无 React 依赖、无副作用，可独立单测
* 调用位置：SignalForm 的 onChange（现 `console.debug('formData', next)` 处）——映射后 `console.debug` facts 1，随表单逐行填写实时更新；受控 / 非受控两种用法不受影响

