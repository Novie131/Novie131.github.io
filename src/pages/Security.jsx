import { useEffect, useState } from 'react'
import { useLang } from '../context/LangContext'
import '../styles/Security.css'

const NEWS_SECTIONS = ['tw', 'intl', 'ai']
const SECTIONS = ['kev', ...NEWS_SECTIONS]
const ZH_SOURCES = ['ithome', 'twcert', 'twcert-tvn']
const KEV_CATALOG = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog'

/* 一律顯示台灣時間；資料一天更新兩次，用絕對時間才不會讓「3 小時前」這種字過期 */
const FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
function stamp(value) {
  const part = Object.fromEntries(FORMAT.formatToParts(new Date(value)).map(p => [p.type, p.value]))
  return `${part.month}/${part.day} ${part.hour}:${part.minute}`
}
const day = date => date.slice(5).replace('-', '/')

/* 資料在建置時產生（scripts/fetch-security.mjs），不打包進 JS，才不會每次更新都讓整包快取失效 */
function useSecurityFeed() {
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

/* 這裡空清單仍保留標題並說明：導覽列有固定連結指過來，整區消失會變成死連結 */
function Section({ id, count, children }) {
  const { t } = useLang()
  return (
    <section className="sec-section" id={id}>
      <h2 className="section-title">
        {t(`security.sec.${id}`)}
        {count > 0 && <span className="sec-count">{count}</span>}
      </h2>
      {count > 0 ? children : <p className="sec-note">{t('security.empty')}</p>}
    </section>
  )
}

function KevList({ kev }) {
  const { t } = useLang()
  return (
    <>
      <p className="sec-note">{t('security.kev.note').replace('{n}', kev.week)}</p>
      <ul className="sec-list">
        {kev.items.map(v => (
          <li key={v.id} className="sec-row">
            <time className="sec-time" dateTime={v.added}>{day(v.added)}</time>
            <div className="sec-body">
              <a className="sec-link" href={`https://nvd.nist.gov/vuln/detail/${v.id}`} target="_blank" rel="noreferrer" lang="en">
                {v.name}
              </a>
              <p className="sec-meta">
                <span>{v.id}</span>
                {v.due && <span>{t('security.kev.due')} {day(v.due)}</span>}
                {v.ransomware && <span className="sec-alert">{t('security.kev.ransom')}</span>}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <a className="sec-more" href={KEV_CATALOG} target="_blank" rel="noreferrer">{t('security.kev.all')}</a>
    </>
  )
}

function NewsList({ items }) {
  const { t } = useLang()
  return (
    <ul className="sec-list">
      {items.map(item => (
        <li key={item.u} className="sec-row">
          <time className="sec-time" dateTime={new Date(item.ts).toISOString()}>{stamp(item.ts)}</time>
          <div className="sec-body">
            <a className="sec-link" href={item.u} target="_blank" rel="noreferrer"
              lang={ZH_SOURCES.includes(item.s) ? 'zh-TW' : 'en'}>
              {item.t}
            </a>
            <p className="sec-meta"><span>{t(`security.src.${item.s}`)}</span></p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function Security() {
  const { lang, t } = useLang()
  const { status, data } = useSecurityFeed()
  const stale = data?.sources.filter(s => !s.ok) ?? []

  return (
    <div className="page security">
      <header className="page-header">
        <p className="page-eyebrow">~/security</p>
        <h1>{t('security.title')}</h1>
        <p className="page-desc">{t('security.desc')}</p>
        {data?.updated && (
          <p className="sec-updated">
            {t('security.updated')} <time dateTime={data.updated}>{stamp(data.updated)}</time>
          </p>
        )}
        {stale.length > 0 && (
          <p className="sec-updated">
            {t('security.stale')}{stale.map(s => t(`security.src.${s.id}`)).join(lang === 'zh' ? '、' : ', ')}
          </p>
        )}
        {data && (
          <nav className="sec-toc" aria-label={t('security.title')}>
            {SECTIONS.map(key => (
              <a key={key} href={`#${key}`} className="sec-chip">{t(`security.sec.${key}`)}</a>
            ))}
          </nav>
        )}
      </header>

      {status === 'loading' && <p className="sec-note" role="status">{t('security.loading')}…</p>}
      {status === 'error' && <p className="sec-note" role="alert">{t('security.error')}</p>}
      {data && (
        <>
          <Section id="kev" count={data.kev.items.length}><KevList kev={data.kev} /></Section>
          {NEWS_SECTIONS.map(key => (
            <Section key={key} id={key} count={data.news[key].length}><NewsList items={data.news[key]} /></Section>
          ))}
        </>
      )}
    </div>
  )
}
