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
