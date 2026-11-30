import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLang } from '../context/LangContext'
import projects from '../content/projects.json'
import Zoomable from '../components/Zoomable'
import '../styles/Resume.css'
import '../styles/Portfolio.css'

const { items, filters } = projects

export default function Portfolio() {
  const { lang, t } = useLang()
  /* 篩選放在網址（?filter=AI），導覽列的子選單才能直接帶著篩選進來 */
  const [params, setParams] = useSearchParams()
  const active = filters.includes(params.get('filter')) ? params.get('filter') : 'All'
  const setActive = key => setParams(key === 'All' ? {} : { filter: key }, { replace: true })

  /* 換篩選後平滑捲到專案區塊頂端，手感與履歷頁的錨點導覽一致。
     要等列表重新渲染完（高度確定）再捲，否則目標位置會被版面變動打斷；首次進頁不捲 */
  const sectionRef = useRef(null)
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [active])

  /* 列表滑入方向：往右邊的篩選按，新列表從右邊進來；往左按就從左邊進來 */
  /* 只在篩選改變的那次渲染決定方向並記住；之後的重新渲染（例如膠囊量位置）沿用，
     不然 className 會被改回 right，動畫重播成反方向（React 文件的「依前一個值調整 state」寫法） */
  const activeIndex = filters.indexOf(active)
  const [slide, setSlide] = useState({ index: activeIndex, direction: 'right' })
  if (slide.index !== activeIndex) {
    setSlide({ index: activeIndex, direction: activeIndex > slide.index ? 'right' : 'left' })
  }
  const direction = slide.index === activeIndex
    ? slide.direction
    : activeIndex > slide.index ? 'right' : 'left'

  /* 選中晶片底下的高亮膠囊：量選中按鈕的位置與大小，換篩選時用 transition 滑過去。
     語言切換會改變晶片寬度、視窗縮放可能換行，兩者都要重新量 */
  const barRef = useRef(null)
  const [pill, setPill] = useState(null)
  useLayoutEffect(() => {
    const measure = () => {
      const btn = barRef.current?.querySelector('.toc-chip.active')
      if (btn) setPill({ x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(barRef.current)
    return () => ro.disconnect()
  }, [active, lang])

  const visible = active === 'All'
    ? items
    : items.filter(p => p.category.includes(active))

  return (
    <div className="page portfolio">
      <header className="page-header">
        <p className="page-eyebrow">~/projects</p>
        <h1>{t('port.title')}</h1>
        <p className="page-desc">{t('port.desc')}</p>
      </header>

      <section className="resume-section" ref={sectionRef}>
        <h2 className="section-title">
          {t('port.section')}
          <span className="resume-count">{visible.length} {t('port.count')}</span>
        </h2>

        <nav className="resume-toc filter-bar" aria-label={t('port.title')} ref={barRef}>
          {pill && (
            <span
              className="chip-indicator"
              aria-hidden="true"
              style={{ width: pill.w, height: pill.h, transform: `translate(${pill.x}px, ${pill.y}px)` }}
            />
          )}
          {filters.map(key => (
            <button
              key={key}
              className={`toc-chip${active === key ? ' active' : ''}`}
              aria-pressed={active === key}
              onClick={() => setActive(key)}
            >
              {key === 'All' ? t('port.filter.all') : key}
            </button>
          ))}
        </nav>

        <div className={`exp-list project-list slide-from-${direction}`} key={active}>
          {visible.map(project => (
            <article
              key={project.id}
              className={`exp-card project-card${project.featured ? ' featured' : ''}`}
            >
              <Zoomable src={project.image} alt={project.title} closeLabel={t('zoom.close')} />
              <p className="exp-org">{project.category}</p>
              <h3 className="exp-title">{project.title}</h3>
              <p className="exp-summary">{project.description[lang]}</p>
              {project.note && <p className="project-note" role="note">{project.note[lang]}</p>}

              <ul className="exp-highlights">
                {project.features[lang].map((f, i) => <li key={i}>{f}</li>)}
              </ul>

              <div className="tags rs-tags">
                {project.tech.map(tech => <span key={tech} className="tag">{tech}</span>)}
              </div>

              {(project.repoLink || project.demoLink) && (
                <div className="project-links">
                  {project.repoLink && (
                    <a href={project.repoLink} className="project-link secondary" target="_blank" rel="noreferrer">
                      {t('port.github')}
                    </a>
                  )}
                  {project.demoLink && (
                    <a href={project.demoLink} className="project-link primary" target="_blank" rel="noreferrer">
                      {t('port.demo')}
                    </a>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
