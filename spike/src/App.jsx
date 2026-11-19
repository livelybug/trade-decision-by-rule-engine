import { useEffect, useState } from 'react'
import { SignalForm } from './SignalForm'
import { signalStats } from './signal-stats'
import { colors } from './colors'
import initialFormData from '@config/out/formData.json'
import './App.css'

// 命中规则：规则引擎接入前的静态示例（对齐设计稿面板）
const HIT_RULES = [
  {
    name: '方向性多数派',
    cond: '已录入的方向性信号（多 / 空，不能空 / 不能多按类归并）形成多数派时触发',
  },
  {
    name: '关键位限制',
    cond: '不能空（近支撑）与不能多（近阻力）同时成立，开仓方向受限',
  },
  {
    name: '条件过滤未通过',
    cond: '存在「等待」信号（MAs flatten / 更高周期），暂不满足开仓条件',
  },
]

// key 供文案与 className（.concl-word.off 仍是 CSS 态）；颜色由 colors.classColor
// 内联下发（#82），off = 尚未录入，不着色
const CONCLUSION_WORD = {
  long: '做多',
  short: '做空',
  neutral: '观望',
  off: '未输入',
}

function App() {
  const [formData, setFormData] = useState(initialFormData)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const { total, filled, conclusion } = signalStats(formData)
  const conclusionKey = conclusion ?? 'off'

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
              className={`concl-word ${conclusionKey}`}
              style={conclusion ? { color: colors.classColor(conclusion) } : undefined}
            >
              {CONCLUSION_WORD[conclusionKey]}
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
              {HIT_RULES.map((rule) => (
                <div className="rule" key={rule.name}>
                  <span className="rule-name">{rule.name}</span>
                  <span className="rule-cond">{rule.cond}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="signal-entry">
        <SignalForm value={formData} onChange={setFormData} />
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
