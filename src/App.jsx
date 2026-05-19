import { useState, useEffect, useCallback } from 'react'

const MAX_CHARS = 2000
const HISTORY_KEY = 'fnd-history'
const MAX_HISTORY = 5

function getVerdictStyle(verdict) {
  const v = verdict?.toLowerCase()
  if (v === 'real') {
    return {
      badge: 'bg-gradient-to-r from-emerald-600 to-green-500 shadow-lg shadow-green-500/30',
      label: '✅ REAL',
      bar: 'bg-gradient-to-r from-emerald-500 to-green-400',
      ring: 'ring-green-500/40',
      glow: 'shadow-[0_0_40px_rgba(34,197,94,0.25)]',
    }
  }
  if (v === 'fake') {
    return {
      badge: 'bg-gradient-to-r from-red-700 to-red-500 shadow-lg shadow-red-500/30',
      label: '❌ FAKE',
      bar: 'bg-gradient-to-r from-red-600 to-rose-500',
      ring: 'ring-red-500/40',
      glow: 'shadow-[0_0_40px_rgba(239,68,68,0.25)]',
    }
  }
  if (v === 'misleading') {
    return {
      badge: 'bg-gradient-to-r from-amber-600 to-orange-500 shadow-lg shadow-orange-500/30',
      label: '⚠️ MISLEADING',
      bar: 'bg-gradient-to-r from-amber-500 to-orange-400',
      ring: 'ring-orange-500/40',
      glow: 'shadow-[0_0_40px_rgba(249,115,22,0.25)]',
    }
  }
  return {
    badge: 'bg-gray-600',
    label: verdict || 'Unknown',
    bar: 'bg-gray-500',
    ring: 'ring-gray-500/40',
    glow: '',
  }
}

function cleanJsonResponse(text) {
  return text.replace(/```json/gi, '').replace(/```/g, '').trim()
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return ''
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)))
}

export default function App() {
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [showResult, setShowResult] = useState(false)
  const [history, setHistory] = useState([])
  const [error, setError] = useState(null)
  const [toastExiting, setToastExiting] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setHistory(loadHistory())
    const t = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(t)
  }, [])

  useEffect(() => {
    if (!error) return
    setToastExiting(false)
    const hideTimer = setTimeout(() => setToastExiting(true), 2700)
    const clearTimer = setTimeout(() => {
      setError(null)
      setToastExiting(false)
    }, 3000)
    return () => {
      clearTimeout(hideTimer)
      clearTimeout(clearTimer)
    }
  }, [error])

  useEffect(() => {
    if (result) {
      const t = setTimeout(() => setShowResult(true), 50)
      return () => clearTimeout(t)
    }
    setShowResult(false)
  }, [result])

  const addToHistory = useCallback((entry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, MAX_HISTORY)
      saveHistory(next)
      return next
    })
  }, [])

  const analyzeNews = async () => {
    const text = input.trim()
    if (!text || loading) return

    setLoading(true)
    setResult(null)
    setShowResult(false)

    const prompt = `You are a fake news detection expert. Analyze the following news text carefully.
Respond ONLY in raw valid JSON with no markdown, no backticks, no explanation outside JSON.
Format: {"verdict": "Real", "confidence": 85, "reason": "2-3 line explanation in simple English"}
Verdict must be exactly one of: Real, Fake, Misleading.
News text: ${text}`

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: prompt }],
        }),
      })

      if (!res.ok) {
        const errBody = await res.text().catch(() => '')
        throw new Error(errBody || `API request failed (${res.status})`)
      }

      const data = await res.json()
      const rawText = data?.choices?.[0]?.message?.content

      if (!rawText) {
        throw new Error('No response from the AI model.')
      }

      const cleaned = cleanJsonResponse(rawText)

      try {
        const parsed = JSON.parse(cleaned)
        const verdict = parsed.verdict || 'Unknown'
        const confidence = Math.min(100, Math.max(0, Number(parsed.confidence) || 0))
        const reason = parsed.reason || 'No explanation provided.'

        setResult({ verdict, confidence, reason })

        addToHistory({
          text: text.slice(0, 60),
          verdict,
          confidence,
          reason,
          time: new Date().toISOString(),
        })
      } catch {
        setError('Could not parse AI response. Please try again.')
      }
    } catch (err) {
      if (err instanceof TypeError && err.message.includes('fetch')) {
        setError('Network error. Check your connection and try again.')
      } else {
        setError(err.message || 'API request failed. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const resetAnalysis = () => {
    setShowResult(false)
    setTimeout(() => {
      setResult(null)
      setInput('')
    }, 200)
  }

  const clearHistory = () => {
    localStorage.removeItem(HISTORY_KEY)
    setHistory([])
  }

  const deleteHistoryItem = (index) => {
    setHistory((prev) => {
      const next = prev.filter((_, i) => i !== index)
      saveHistory(next)
      return next
    })
  }

  const verdictStyle = result ? getVerdictStyle(result.verdict) : null
  const charPercent = (input.length / MAX_CHARS) * 100

  return (
    <div className="relative min-h-screen overflow-hidden bg-gray-950 text-white">
      {/* Animated background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-32 top-0 h-96 w-96 animate-float rounded-full bg-red-600/20 blur-3xl" />
        <div className="absolute -right-24 top-1/3 h-80 w-80 animate-float-delayed rounded-full bg-red-900/25 blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-64 w-64 -translate-x-1/2 animate-pulse-glow rounded-full bg-red-500/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      {error && (
        <div
          className={`fixed top-4 left-1/2 z-50 max-w-md w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border border-red-400/30 bg-red-600/95 px-4 py-3 text-center text-sm text-white shadow-2xl shadow-red-900/50 backdrop-blur-sm ${
            toastExiting ? 'animate-toast-out' : 'animate-toast-in'
          }`}
          role="alert"
        >
          <span className="mr-2">⚠️</span>
          {error}
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-2xl px-4 pb-16 pt-6">
        {/* Header */}
        <header
          className={`mb-8 text-center transition-all duration-700 ${
            mounted ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'
          }`}
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-red-500/30 bg-red-950/50 px-4 py-1.5 text-xs font-medium uppercase tracking-widest text-red-400 backdrop-blur-sm">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            Powered by AI
          </div>
          <h1 className="mt-5 bg-gradient-to-br from-white via-white to-red-300 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
            🕵️ Fake News Detector
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm text-gray-400">
            Paste any headline or article — AI will check if it&apos;s real, fake, or misleading.
          </p>
          <div className="mx-auto mt-5 flex items-center justify-center gap-2">
            <div className="h-px w-12 bg-gradient-to-r from-transparent to-red-500" />
            <div className="h-1.5 w-1.5 rounded-full bg-red-500" />
            <div className="h-px w-12 bg-gradient-to-l from-transparent to-red-500" />
          </div>
        </header>

        <main className="space-y-6">
          {/* Input card */}
          <section
            className={`rounded-2xl border border-gray-800/80 bg-gray-900/70 p-6 shadow-xl shadow-black/20 backdrop-blur-md transition-all duration-700 hover:border-gray-700/80 ${
              mounted ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0'
            }`}
            style={{ transitionDelay: mounted ? '100ms' : '0ms' }}
          >
            <div className="mb-3 flex items-center gap-2">
              <span className="text-lg">📰</span>
              <h2 className="font-semibold text-gray-200">News Input</h2>
            </div>

            <div className="relative">
              {loading && (
                <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-xl">
                  <div className="absolute inset-0 animate-scan bg-gradient-to-b from-red-500/5 via-red-500/10 to-transparent" />
                  <div className="absolute left-0 right-0 top-0 h-0.5 animate-[shimmer_1.5s_linear_infinite] bg-gradient-to-r from-transparent via-red-500 to-transparent" />
                </div>
              )}
              <textarea
                id="news-input"
                rows={5}
                maxLength={MAX_CHARS}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste your news headline or paragraph here..."
                className="w-full resize-y rounded-xl border border-gray-700/80 bg-gray-950/80 px-4 py-4 text-gray-100 placeholder-gray-500 transition-all duration-300 focus:border-red-500/60 focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:opacity-60"
                disabled={loading}
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-gray-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    charPercent > 90 ? 'bg-red-500' : charPercent > 70 ? 'bg-amber-500' : 'bg-gray-600'
                  }`}
                  style={{ width: `${charPercent}%` }}
                />
              </div>
              <p className="shrink-0 text-xs tabular-nums text-gray-500">
                {input.length} / {MAX_CHARS}
              </p>
            </div>

            <button
              type="button"
              onClick={analyzeNews}
              disabled={loading || !input.trim()}
              className="group relative mt-5 flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-red-700 to-red-600 px-4 py-3.5 font-semibold text-white shadow-lg shadow-red-900/40 transition-all duration-300 hover:scale-[1.02] hover:shadow-red-600/30 active:scale-[0.98] disabled:scale-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
              {loading ? (
                <>
                  <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  <span className="animate-pulse">Analyzing...</span>
                </>
              ) : (
                <>
                  <span className="transition-transform duration-300 group-hover:scale-110">🔍</span>
                  Analyze News
                </>
              )}
            </button>
          </section>

          {/* Loading placeholder */}
          {loading && !result && (
            <section className="animate-fade-in space-y-4 rounded-2xl border border-gray-800/80 bg-gray-900/50 p-6 backdrop-blur-sm">
              <div className="flex items-center gap-3">
                <div className="h-10 w-28 animate-pulse rounded-lg bg-gray-800" />
              </div>
              <div className="h-3 w-32 animate-pulse rounded bg-gray-800" />
              <div className="h-3 animate-pulse rounded-full bg-gray-800" />
              <div className="space-y-2 pt-2">
                <div className="h-3 animate-pulse rounded bg-gray-800" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-gray-800" />
              </div>
            </section>
          )}

          {/* Result card */}
          {result && verdictStyle && (
            <section
              className={`rounded-2xl border border-gray-800/80 bg-gray-900/80 p-6 backdrop-blur-md transition-all duration-500 ${verdictStyle.glow} ${
                showResult
                  ? 'animate-scale-in opacity-100'
                  : 'pointer-events-none scale-95 opacity-0'
              }`}
            >
              <div
                className={`inline-block animate-scale-in rounded-xl px-5 py-2.5 text-sm font-bold uppercase tracking-wider text-white ${verdictStyle.badge}`}
                style={{ animationDelay: '150ms' }}
              >
                {verdictStyle.label}
              </div>

              <div
                className="mt-6 animate-fade-in-up opacity-0"
                style={{ animationDelay: '250ms', animationFillMode: 'forwards' }}
              >
                <div className="mb-2 flex justify-between text-sm">
                  <span className="text-gray-400">Confidence</span>
                  <span className="font-semibold tabular-nums text-white">{result.confidence}%</span>
                </div>
                <div className={`overflow-hidden rounded-full bg-gray-800 p-0.5 ring-1 ${verdictStyle.ring}`}>
                  <div
                    className={`relative h-3 overflow-hidden rounded-full transition-all duration-1000 ease-out ${verdictStyle.bar}`}
                    style={{ width: showResult ? `${result.confidence}%` : '0%' }}
                  >
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent bg-[length:200%_100%] animate-shimmer"
                      style={{ animationDuration: '2s' }}
                    />
                  </div>
                </div>
              </div>

              <div
                className="mt-5 animate-fade-in-up rounded-xl border border-gray-700/50 bg-gray-950/60 p-4 opacity-0"
                style={{ animationDelay: '400ms', animationFillMode: 'forwards' }}
              >
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-gray-500">
                  Analysis
                </p>
                <p className="text-sm leading-relaxed text-gray-300">{result.reason}</p>
              </div>

              <button
                type="button"
                onClick={resetAnalysis}
                className="mt-5 animate-fade-in rounded-lg border border-gray-700/80 px-4 py-2 text-sm text-gray-400 opacity-0 transition-all duration-300 hover:border-red-500/50 hover:bg-red-950/30 hover:text-white"
                style={{ animationDelay: '550ms', animationFillMode: 'forwards' }}
              >
                ↺ Analyze Another
              </button>
            </section>
          )}

          {/* History */}
          {history.length > 0 && (
            <section
              className={`space-y-4 transition-all duration-700 ${
                mounted ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-200">
                  <span>📋</span> Recent Analysis
                </h2>
                <button
                  type="button"
                  onClick={clearHistory}
                  className="rounded-lg px-3 py-1.5 text-sm text-gray-500 transition-all duration-300 hover:bg-red-950/50 hover:text-red-400"
                >
                  🗑️ Clear
                </button>
              </div>

              <ul className="space-y-3">
                {history.map((item, index) => {
                  const style = getVerdictStyle(item.verdict)
                  return (
                    <li
                      key={`${item.time}-${index}`}
                      className="group relative animate-slide-in-right rounded-xl border border-gray-800/80 bg-gray-900/60 p-4 pr-11 opacity-0 backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-gray-700 hover:bg-gray-900/90 hover:shadow-lg hover:shadow-black/20"
                      style={{
                        animationDelay: `${index * 80}ms`,
                        animationFillMode: 'forwards',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => deleteHistoryItem(index)}
                        className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 opacity-0 transition-all duration-300 hover:bg-red-950/80 hover:text-red-400 group-hover:opacity-100"
                        aria-label="Delete history item"
                      >
                        ✕
                      </button>
                      <p className="text-sm text-gray-300 line-clamp-2 transition-colors group-hover:text-gray-200">
                        {item.text}
                        {item.text.length >= 60 ? '…' : ''}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold text-white ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        <span className="rounded-md bg-gray-800 px-2 py-0.5 text-xs tabular-nums text-gray-400">
                          {item.confidence}%
                        </span>
                        <span className="text-xs text-gray-600">{formatTime(item.time)}</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </main>

        <footer
          className={`mt-12 text-center text-xs text-gray-600 transition-opacity duration-1000 ${
            mounted ? 'opacity-100' : 'opacity-0'
          }`}
        >
          Verify important news with trusted sources
        </footer>
      </div>
    </div>
  )
}
