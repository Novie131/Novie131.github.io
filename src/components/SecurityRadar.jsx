import { useEffect, useMemo, useState } from 'react'
import { useLang } from '../context/LangContext'
import { flatten, placeBlips, radiusOf, SECTORS } from '../utils/security'

const SWEEP = 10      /* 掃一圈的秒數，要和 Security.css 的 --sweep 一致 */
const HEADLINES = 8   /* 自動輪播最新的幾則 */
const RINGS = [['day1', 1], ['day3', 3], ['day7', 7]]

/* 點旁邊的小卡。滑過只是預覽，點下去才固定住，也才有連結可按 */
function BlipCard({ item, pinned, onClose }) {
  const { t } = useLang()
  const Title = pinned ? 'a' : 'span'
  const link = { href: item.url, target: '_blank', rel: 'noreferrer' }
  return (
    <div
      className={`radar-card c-${item.sec} ${item.y > 0 ? 'is-above' : 'is-below'}${pinned ? '' : ' is-preview'}`}
      style={{ '--x': `${50 + item.x * 50}%`, '--y': `${50 + item.y * 50}%` }}
      aria-hidden={pinned ? undefined : true}
    >
      <p className="readout-meta">
        <span className="sec-src">{t(`security.src.${item.src}`)}</span>
        <time>{item.when}</time>
      </p>
      <Title className="radar-card-title" lang={item.zh ? 'zh-TW' : 'en'} {...(pinned && link)}>
        {item.short ?? item.title}
      </Title>
      {item.short && <p className="radar-card-type">{t(`security.type.${item.type}`)}</p>}
      {pinned && (
        <>
          <a className="sec-more" {...link}>{t('security.radar.open')}</a>
          <button type="button" className="radar-card-close" aria-label={t('security.radar.close')} onClick={onClose}>×</button>
        </>
      )}
    </div>
  )
}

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

  const headline = latest[turn % latest.length] ?? blips[0]
  /* 固定住的優先，滑鼠移往小卡時會經過別的點，不能因此換掉 */
  const held = blips.find(b => b.key === (pinned ?? hover))
  const locked = held ?? headline
  const paused = Boolean(held)

  useEffect(() => {
    if (!motion || paused) return
    const id = setInterval(() => { if (!document.hidden) setTurn(n => n + 1) }, 6000)
    return () => clearInterval(id)
  }, [motion, paused])

  /* 點旁邊或按 Esc 就收起來 */
  useEffect(() => {
    if (!pinned) return
    const onDown = e => { if (!e.target.closest('.radar-blip, .radar-card')) setPinned(null) }
    const onKey = e => { if (e.key === 'Escape') setPinned(null) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [pinned])

  if (!headline) return null

  return (
    <>
      <div className="radar">
        {SECTORS.map(sec => (
          <div key={sec} className={`radar-label at-${sec} c-${sec}`} aria-hidden="true">
            <span>{t(`security.sec.${sec}`)}</span>
            <b>{sec === 'kev' ? data.kev.items.length : data.news[sec].length}</b>
          </div>
        ))}
        <div className="radar-dish">
          <div aria-hidden="true">
            <svg className="radar-grid" viewBox="-1 -1 2 2">
              {SECTORS.map((sec, i) => (
                <g key={sec} className={`c-${sec}`} transform={`rotate(${i * 90})`}>
                  <path className="radar-sector" d="M0 0V-1A1 1 0 0 1 1 0Z" />
                  <path className="radar-arc" d="M0-.99A.99 .99 0 0 1 .99 0" />
                </g>
              ))}
              {RINGS.map(([key, days]) => <circle key={key} r={radiusOf(days)} />)}
              <path d="M0-1V1M-1 0H1" />
            </svg>
            <div className="radar-lens"><div className="radar-sweep" /></div>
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
                className={`radar-blip c-${b.sec}${b.key === locked.key ? ' is-active' : ''}`}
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
          {held && <BlipCard key={held.key} item={held} pinned={Boolean(pinned)} onClose={() => setPinned(null)} />}
        </div>
      </div>

      <div className={`readout c-${headline.sec}`}>
        <p className="readout-meta">
          <span className="sec-src">{t(`security.src.${headline.src}`)}</span>
          <time>{headline.when}</time>
        </p>
        <a
          key={headline.key}
          className="readout-title"
          href={headline.url}
          target="_blank"
          rel="noreferrer"
          lang={headline.zh ? 'zh-TW' : 'en'}
        >
          {headline.title}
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
