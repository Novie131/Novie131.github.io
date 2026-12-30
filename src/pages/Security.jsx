import { useEffect, useRef, useState } from 'react'
import { useLang } from '../context/LangContext'
import SecurityNotes from '../components/SecurityNotes'
import SecurityRadar from '../components/SecurityRadar'
import { day, daysBetween, kevType, NEWS_SECTIONS, nvd, stamp, today, ZH_SOURCES } from '../utils/security'
import '../styles/Security.css'

const SECTIONS = ['notes', 'kev', ...NEWS_SECTIONS]
const KEV_CATALOG = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog'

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

/* 捲到哪一區，錨點列就亮哪一個 */
function useCurrentSection(ready) {
  const [current, setCurrent] = useState(null)
  useEffect(() => {
    const seen = new Set()
    const io = new IntersectionObserver(entries => {
      for (const e of entries) seen[e.isIntersecting ? 'add' : 'delete'](e.target.id)
      setCurrent(SECTIONS.find(id => seen.has(id)) ?? null)
    }, { rootMargin: '-35% 0px -60% 0px' })
    for (const id of SECTIONS) {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [ready])
  return current
}

/* 手機放不下全部分類，目前的那一個要自己捲進畫面 */
function Toc({ current }) {
  const { t } = useLang()
  const ref = useRef(null)
  useEffect(() => {
    const nav = ref.current
    const chip = nav.querySelector('[aria-current]')
    if (chip) nav.scrollTo({ left: chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2 })
  }, [current])
  return (
    <nav className="sec-toc" ref={ref} aria-label={t('security.title')}>
      {SECTIONS.map(key => (
        <a key={key} href={`#${key}`} className={`sec-chip c-${key}`} aria-current={current === key ? 'true' : undefined}>
          {t(`security.sec.${key}`)}
        </a>
      ))}
    </nav>
  )
}

/* 這裡空清單仍保留標題並說明：導覽列有固定連結指過來，整區消失會變成死連結 */
function Section({ id, count, children }) {
  const { t } = useLang()
  return (
    <section className={`sec-section c-${id}`} id={id}>
      <h2 className="section-title">
        {t(`security.sec.${id}`)}
        {count > 0 && <span className="sec-count">{count}</span>}
      </h2>
      {count > 0 ? children : <p className="sec-note">{t('security.empty')}</p>}
    </section>
  )
}

/* 修補期限：從列入到到期，走了多少 */
function Deadline({ added, due, now }) {
  const { t } = useLang()
  const left = daysBetween(now, due)
  const total = Math.max(daysBetween(added, due), 1)
  const used = Math.min(Math.max((total - left) / total, 0), 1)
  const label = left > 0 ? t('security.kev.left') : left === 0 ? t('security.kev.today') : t('security.kev.over')
  return (
    <div className={`kev-due${left <= 0 ? ' is-late' : ''}`}>
      <strong>{label.replace('{n}', Math.abs(left))}</strong>
      <span className="kev-bar" aria-hidden="true"><i style={{ transform: `scaleX(${used})` }} /></span>
      <span className="kev-dates">
        <span>{t('security.kev.added')} {day(added)}</span>
        <span>{t('security.kev.duedate')} {day(due)}</span>
      </span>
    </div>
  )
}

function KevGrid({ kev }) {
  const { t } = useLang()
  const [now] = useState(today)
  return (
    <>
      <p className="sec-note">{t('security.kev.note').replace('{n}', kev.week).replace('{m}', kev.items.length)}</p>
      <ul className="kev-grid">
        {kev.items.map(v => {
          const type = kevType(v.name)
          return (
            <li key={v.id} className="kev-card">
              <a className="sec-link kev-name" href={nvd(v.id)} target="_blank" rel="noreferrer" lang="en" title={v.name}>
                {/* 沿用舊版資料時沒有廠商欄位，退回完整名稱 */}
                {v.vendor ? <><b>{v.vendor}</b> {v.product}</> : v.name}
              </a>
              <p className="kev-type">{type ? t(`security.type.${type}`) : v.vendor && <span lang="en">{v.name}</span>}</p>
              <p className="sec-meta">
                <span>{v.id}</span>
                {v.ransomware && <span className="sec-alert">{t('security.kev.ransom')}</span>}
              </p>
              {v.due && <Deadline added={v.added} due={v.due} now={now} />}
            </li>
          )
        })}
      </ul>
      <a className="sec-more" href={KEV_CATALOG} target="_blank" rel="noreferrer">{t('security.kev.all')}</a>
    </>
  )
}

/* 每區最新的一則放大當頭條，其餘排成兩欄 */
function NewsList({ items }) {
  const { t } = useLang()
  return (
    <ul className="sec-list">
      {items.map((item, i) => (
        <li key={item.u} className={i === 0 ? 'sec-row sec-lead' : 'sec-row'}>
          <p className="sec-meta">
            <span className="sec-src">{t(`security.src.${item.s}`)}</span>
            <time dateTime={new Date(item.ts).toISOString()}>{stamp(item.ts)}</time>
          </p>
          <a className="sec-link" href={item.u} target="_blank" rel="noreferrer"
            lang={ZH_SOURCES.includes(item.s) ? 'zh-TW' : 'en'}>
            {item.t}
          </a>
        </li>
      ))}
    </ul>
  )
}

export default function Security() {
  const { lang, t } = useLang()
  const { status, data } = useSecurityFeed()
  const current = useCurrentSection(status)
  /* 系統開了「減少動態效果」就預設停住，但仍可自己按播放 */
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const stale = data?.sources.filter(s => !s.ok) ?? []

  return (
    <div className={`page security${motion ? '' : ' is-still'}`}>
      <div className="sec-hero">
        <header className="page-header">
          <p className="page-eyebrow">~/security</p>
          <h1>{t('security.title')}</h1>
          <p className="page-desc">{t('security.desc')}</p>
          {data?.updated && (
            <p className="sec-updated">
              <i className={stale.length ? 'sec-pulse is-stale' : 'sec-pulse'} aria-hidden="true" />
              {t('security.updated')} <time dateTime={data.updated}>{stamp(data.updated)}</time>
            </p>
          )}
          {stale.length > 0 && (
            <p className="sec-updated">
              {t('security.stale')}{stale.map(s => t(`security.src.${s.id}`)).join(lang === 'zh' ? '、' : ', ')}
            </p>
          )}
          {data && <p className="sec-updated sec-hint" aria-hidden="true">{t('security.radar.hint')}</p>}
        </header>

        {status === 'loading' && <p className="sec-note sec-wait" role="status">{t('security.loading')}…</p>}
        {status === 'error' && <p className="sec-note sec-wait" role="alert">{t('security.error')}</p>}
        {data && <SecurityRadar data={data} motion={motion} onToggleMotion={() => setMotion(m => !m)} />}
      </div>

      {data && <Toc current={current} />}

      {/* 筆記不靠抓取的資料，讀取失敗時也照常顯示 */}
      <section className="sec-section c-notes" id="notes">
        <h2 className="section-title">{t('security.sec.notes')}</h2>
        <SecurityNotes />
      </section>

      {data && (
        <>
          <Section id="kev" count={data.kev.items.length}><KevGrid kev={data.kev} /></Section>
          {NEWS_SECTIONS.map(key => (
            <Section key={key} id={key} count={data.news[key].length}><NewsList items={data.news[key]} /></Section>
          ))}
        </>
      )}
    </div>
  )
}
