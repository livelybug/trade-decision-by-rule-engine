import { useEffect, useState } from 'react'
import { SignalForm } from './SignalForm'
import { signalProgress } from './signal-progress'
import { colors } from './colors'
import { runEngine } from './engine/index'
import { toEngineSignalType } from './engine/signal-type-adapter'
import { toFacts } from './to-facts'
import { hitRules } from './hit-rules'
import initialFormData from '@config/out/formData.json'
import rules from '@config/out/rules.json'
import signalTypes from '@config/out/signal-type.json'
import './App.css'

// #41/#42：App 持有整棵引擎树（runEngine 的 tree），同一份状态两处消费——
// 横幅综合结论 = tree.overall（#41，raw 词：多/空/等待/未就绪…）；聚合行
// （type 1）只读展示词，SignalForm 内 derivedOf(tree, 行名) 取值（#42）。
// #43：同一份 runEngine 结果的第三个消费者——events → 命中规则面板。
// 表单每次变更异步重跑；signal-type.json 是富形状（{word,class}），runEngine
// 前经适配器转 string[]。
const engineSignalTypes = toEngineSignalType(signalTypes)

function App() {
  const [formData, setFormData] = useState(initialFormData)
  const [run, setRun] = useState(null)
  const tree = run?.tree
  const events = run?.events ?? []
  const [rulesOpen, setRulesOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const { total, filled } = signalProgress(formData)
  // 未输入是 UI 态（0 已填），显式覆盖引擎默认（空表引擎会答未就绪）
  const off = filled === 0
  const ruleRows = hitRules(events, rules)

  useEffect(() => {
    let live = true // last-write-wins：变更期间旧 run 的落盘被丢弃
    runEngine(toFacts(formData), rules, engineSignalTypes).then(
      (r) => live && setRun(r)
    )
    return () => {
      live = false
    }
  }, [formData])

  useEffect(() => {
    if (!resetOpen) return
    const onKey = (e) => e.key === 'Escape' && setResetOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [resetOpen])

  return (
    <>
      <header className="banner">
        <div className="banner-in">
          <div className="concl">
            <span
              className={`concl-word${off ? ' off' : ''}`}
              style={off ? undefined : { color: colors.wordColor(tree?.overall) }}
            >
              {off ? '未输入' : tree?.overall}
            </span>
            <div className="progress" role="status" aria-label="录入进度">
              <b>{filled}</b>
              <span>/ {total}</span>
            </div>
          </div>
          <button
            type="button"
            className="rules-btn"
            aria-expanded={rulesOpen}
            aria-controls="rules-panel"
            onClick={() => setRulesOpen(!rulesOpen)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className={`chev ${rulesOpen ? '' : 'closed'}`}
            >
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            命中规则
          </button>
        </div>
        {rulesOpen && (
          <div className="rules" id="rules-panel">
            <div className="rules-list">
              {ruleRows.length === 0 ? (
                <div className="rules-empty">暂无命中规则</div>
              ) : (
                ruleRows.map((rule) => (
                  <div className="rule" key={rule.name}>
                    <span className="rule-name">{rule.name}</span>
                    <span className="rule-cond">{rule.cond}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </header>

      <main className="signal-entry">
        <SignalForm value={formData} onChange={setFormData} tree={tree} />
      </main>

      <div className="bottom-acts">
        <button
          type="button"
          className="btn danger"
          onClick={() => setResetOpen(true)}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.7h-2.7"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          重置
        </button>
      </div>

      {resetOpen && (
        <div
          className="scrim"
          onClick={(e) => e.target === e.currentTarget && setResetOpen(false)}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            aria-describedby="modal-desc"
          >
            <h2 id="modal-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 3.5 21.5 20h-19L12 3.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="M12 9.5v4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="12" cy="16.6" r=".9" fill="currentColor" />
              </svg>
              重置全部信号？
            </h2>
            <p id="modal-desc">
              此操作将清空 <b>{filled}</b> 个已填信号，全部行回到初始值，且无法撤销。
            </p>
            <div className="modal-acts">
              <button
                type="button"
                className="btn"
                autoFocus
                onClick={() => setResetOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setFormData(initialFormData)
                  setResetOpen(false)
                }}
              >
                确认重置
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default App
