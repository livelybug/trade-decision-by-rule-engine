import { useState } from 'react'
import { Engine } from 'json-rules-engine'
import heroImg from './assets/hero.png'
import reactLogo from './assets/react.svg'
import viteLogo from './assets/vite.svg'
import { SignalForm } from './SignalForm'
import './App.css'

// Foul out any player who:
// (has committed 5 fouls AND game is 40 minutes) OR (has committed 6 fouls AND game is 48 minutes)
const foulOutRule = {
  conditions: {
    any: [
      {
        all: [
          { fact: 'gameDuration', operator: 'equal', value: 40 },
          { fact: 'personalFoulCount', operator: 'greaterThanInclusive', value: 5 },
        ],
      },
      {
        all: [
          { fact: 'gameDuration', operator: 'equal', value: 48 },
          { fact: 'personalFoulCount', operator: 'greaterThanInclusive', value: 6 },
        ],
      },
    ],
  },
  event: {
    type: 'fouledOut',
    params: {
      message: 'Player has fouled out!',
    },
  },
}

function App() {
  const [count, setCount] = useState(0)
  const [facts, setFacts] = useState({ personalFoulCount: 6, gameDuration: 40 })
  const [results, setResults] = useState(null)

  async function runEngine() {
    const engine = new Engine()
    engine.addRule(foulOutRule)
    const { events } = await engine.run(facts)
    setResults(events.map((event) => event.params.message))
  }

  return (
    <>
      <section id="center">
        <div className="hero">
          <img src={heroImg} className="base" width="170" height="179" alt="" />
          <img src={reactLogo} className="framework" alt="React logo" />
          <img src={viteLogo} className="vite" alt="Vite logo" />
        </div>
        <div>
          <h1>Get started</h1>
          <p>
            Edit <code>src/App.jsx</code> and save to test <code>HMR</code>
          </p>
        </div>
        <button
          type="button"
          className="counter"
          onClick={() => setCount((count) => count + 1)}
        >
          Count is {count}
        </button>

        <section className="signal-entry">
          <SignalForm />
        </section>

        <div className="rules-engine">
          <h2>json-rules-engine</h2>
          <label>
            Personal fouls
            <input
              type="number"
              min="0"
              value={facts.personalFoulCount}
              onChange={(e) =>
                setFacts({ ...facts, personalFoulCount: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Game duration
            <input
              type="number"
              min="0"
              value={facts.gameDuration}
              onChange={(e) =>
                setFacts({ ...facts, gameDuration: Number(e.target.value) })
              }
            />
          </label>
          <button type="button" className="counter" onClick={runEngine}>
            Run engine
          </button>
          {results === null ? null : results.length > 0 ? (
            <ul>
              {results.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : (
            <p>No events fired.</p>
          )}
        </div>
      </section>

      <div className="ticks"></div>

      <section id="next-steps">
        <div id="docs">
          <svg className="icon" role="presentation" aria-hidden="true">
            <use href="/icons.svg#documentation-icon"></use>
          </svg>
          <h2>Documentation</h2>
          <p>Your questions, answered</p>
          <ul>
            <li>
              <a href="https://vite.dev/" target="_blank">
                <img className="logo" src={viteLogo} alt="" />
                Explore Vite
              </a>
            </li>
            <li>
              <a href="https://react.dev/" target="_blank">
                <img className="button-icon" src={reactLogo} alt="" />
                Learn more
              </a>
            </li>
          </ul>
        </div>
        <div id="social">
          <svg className="icon" role="presentation" aria-hidden="true">
            <use href="/icons.svg#social-icon"></use>
          </svg>
          <h2>Connect with us</h2>
          <p>Join the Vite community</p>
          <ul>
            <li>
              <a href="https://github.com/vitejs/vite" target="_blank">
                <svg
                  className="button-icon"
                  role="presentation"
                  aria-hidden="true"
                >
                  <use href="/icons.svg#github-icon"></use>
                </svg>
                GitHub
              </a>
            </li>
            <li>
              <a href="https://chat.vite.dev/" target="_blank">
                <svg
                  className="button-icon"
                  role="presentation"
                  aria-hidden="true"
                >
                  <use href="/icons.svg#discord-icon"></use>
                </svg>
                Discord
              </a>
            </li>
            <li>
              <a href="https://x.com/vite_js" target="_blank">
                <svg
                  className="button-icon"
                  role="presentation"
                  aria-hidden="true"
                >
                  <use href="/icons.svg#x-icon"></use>
                </svg>
                X.com
              </a>
            </li>
            <li>
              <a href="https://bsky.app/profile/vite.dev" target="_blank">
                <svg
                  className="button-icon"
                  role="presentation"
                  aria-hidden="true"
                >
                  <use href="/icons.svg#bluesky-icon"></use>
                </svg>
                Bluesky
              </a>
            </li>
          </ul>
        </div>
      </section>

      <div className="ticks"></div>
      <section id="spacer"></section>
    </>
  )
}

export default App
