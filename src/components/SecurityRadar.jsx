import { useEffect, useMemo, useState } from 'react'
import { useLang } from '../context/LangContext'
import { flatten, placeBlips, radiusOf, SECTORS } from '../utils/security'

const SWEEP = 10      /* 掃一圈的秒數，要和 Security.css 的 --sweep 一致 */
const HEADLINES = 8   /* 自動輪播最新的幾則 */
const RINGS = [['day1', 1], ['day3', 3], ['day7', 7]]

/* 每個點都是一則真的消息：扇形是分類、離圓心越近越新。
   點只給滑鼠與觸控用（aria-hidden、不能 Tab 到），同樣的內容下面的清單都有。 */
export default function SecurityRadar({ data, motion, onToggleMotion }) {
  const { t } = useLang()
  const [turn, setTurn] = useState(0)
  const [pinned, setPinned] = useState(null)
  const [hover, setHover] = useState(null)

  const blips = useMemo(() => placeBlips(flatten(data), Date.parse(data.updated)), [data])
  /* KEV 只有日期沒有時間，排不出先後，所以頭條只輪播新聞 */
  const latest = useMemo(() => blips.filter(b => b.sec !== 'kev').slice(0, HEADLINES), [blips])

  const held = hover ?? pinned
  const active = blips.find(b => b.key === held) ?? latest[turn % latest.length] ?? blips[0]

  useEffect(() => {
    if (!motion || held) return
    const id = setInterval(() => { if (!document.hidden) setTurn(n => n + 1) }, 6000)
    return () => clearInterval(id)
  }, [motion, held])

  if (!active) return null

  return (
    <>
      <div className="radar" aria-hidden="true">
        {SECTORS.map(sec => (
          <span key={sec} className={`radar-label at-${sec} c-${sec}`}>
            <b>{sec === 'kev' ? data.kev.items.length : data.news[sec].length}</b>
            {t(`security.sec.${sec}`)}
          </span>
        ))}
        <div className="radar-dish">
          <div className="radar-lens"><div className="radar-sweep" /></div>
          <svg className="radar-grid" viewBox="-1 -1 2 2">
            {RINGS.map(([key, days]) => <circle key={key} r={radiusOf(days)} />)}
            <path d="M0-1V1M-1 0H1" />
          </svg>
          {RINGS.map(([key, days]) => (
            <span key={key} className="radar-ring-label" style={{ top: `${50 + radiusOf(days) * 50}%` }}>
              {t(`security.radar.${key}`)}
            </span>
          ))}
          {blips.map(b => (
            <button
              key={b.key}
              type="button"
              tabIndex={-1}
              className={`radar-blip c-${b.sec}${b.key === active.key ? ' is-active' : ''}`}
              style={{
                left: `${50 + b.x * 50}%`,
                top: `${50 + b.y * 50}%`,
                '--delay': `${(b.deg / 360) * SWEEP - SWEEP}s`,
              }}
              onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(b.key) }}
              onPointerLeave={() => setHover(null)}
              onClick={() => setPinned(p => (p === b.key ? null : b.key))}
            >
              <i />
            </button>
          ))}
        </div>
      </div>

      <div className={`readout c-${active.sec}`}>
        <p className="readout-meta">
          <span className="sec-src">{t(`security.src.${active.src}`)}</span>
          <time>{active.when}</time>
        </p>
        <a
          key={active.key}
          className="readout-title"
          href={active.url}
          target="_blank"
          rel="noreferrer"
          lang={active.zh ? 'zh-TW' : 'en'}
        >
          {active.title}
        </a>
        <div className="readout-ctrl">
          <button type="button" onClick={() => { setPinned(null); setTurn(n => n + 1) }}>
            {t('security.radar.next')}
          </button>
          <button type="button" onClick={onToggleMotion}>
            {t(motion ? 'security.motion.pause' : 'security.motion.play')}
          </button>
        </div>
      </div>
    </>
  )
}
