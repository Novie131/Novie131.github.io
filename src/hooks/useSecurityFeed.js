import { useEffect, useState } from 'react'

/* 資料在建置時產生（scripts/fetch-security.mjs），不打包進 JS，才不會每次更新都讓整包快取失效 */
export function useSecurityFeed() {
  const [state, setState] = useState({ status: 'loading', data: null })
  useEffect(() => {
    const ctrl = new AbortController()
    fetch('/data/security.json', { signal: ctrl.signal, cache: 'no-cache' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => setState({ status: 'ready', data }))
      .catch(() => { if (!ctrl.signal.aborted) setState({ status: 'error', data: null }) })
    return () => ctrl.abort()
  }, [])
  return state
}
