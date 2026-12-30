import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../context/LangContext'
import { usePeek } from '../context/PeekContext'
import { useSecurityFeed } from '../hooks/useSecurityFeed'
import { kevPeek, newsPeek } from '../utils/peekDetails'
import { dateOf, daysBetween, pickTop, today } from '../utils/security'
import '../styles/security-hues.css'

const MAX_AGE = 7 /* 自動更新停擺超過這個天數就整塊收起來，首頁不放過期新聞 */

/* 首頁只是預告，讀不到資料就不顯示，錯誤說明留給資安專區 */
export default function HomeSecurity() {
  const { lang, t } = useLang()
  const { status, data } = useSecurityFeed()
  const [now] = useState(today)
  const peek = usePeek()

  /* 先佔好高度，資料到的時候下面的內容才不會跳 */
  if (status === 'loading') return <div className="home-sec home-sec-wait" aria-hidden="true" />
  if (!data) return null

  const age = daysBetween(dateOf(data.updated), now)
  const items = pickTop(data, lang)
  if (age > MAX_AGE || items.length === 0) return null

  return (
    <section className="home-block home-sec">
      <div className="home-block-head">
        {/* 不是今天更新的就不寫「今日」 */}
        <h2 className="home-block-label">{t(age <= 0 ? 'home.sec.today' : 'home.sec.latest')}</h2>
        <Link to="/security" className="home-block-more">{t('home.sec.all')}</Link>
      </div>
      <ul className="home-sec-list">
        {items.map(item => (
          <li
            key={item.key}
            className={`home-sec-row c-${item.sec}`}
            {...peek(item.sec === 'kev'
              ? kevPeek(data.kev.items.find(v => v.id === item.key), t)
              : newsPeek(item.title, lang, t))}
          >
            <span className="home-sec-cat"><span>{t(`security.sec.${item.sec}`)}</span></span>
            <a className="home-sec-link" href={item.url} target="_blank" rel="noreferrer">
              <span lang={item.zh ? 'zh-TW' : 'en'}>{item.short ?? item.title}</span>
              {item.short && <span className="home-sec-type">{t(`security.type.${item.type}`)}</span>}
            </a>
            <span className="home-sec-meta">
              <span>{t(`security.src.${item.src}`)}</span>
              <time dateTime={new Date(item.ts).toISOString()}>{item.when}</time>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
