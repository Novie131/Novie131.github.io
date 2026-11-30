import { useLang } from '../context/LangContext'
import projects from '../content/projects.json'
import Zoomable from '../components/Zoomable'
import '../styles/Resume.css'
import '../styles/Portfolio.css'

const { items, filters } = projects

/* 分類區塊的錨點 id；App.jsx 導覽列子選單用同樣規則（/portfolio#ai） */
const categoryId = key => key.toLowerCase()

/* 跟履歷頁一樣一次列出全部，依分類分區，上方晶片只是錨點、點了平滑捲過去。
   每個專案只放一區、不重複：取分類欄裡第一個「不是 AI 且在 filters 裡」的分類，
   都沒有才歸 AI（AI 幾乎每個專案都有，先比 AI 的話其他區會是空的） */
const groups = filters
  .filter(key => key !== 'All')
  .map(key => ({
    key,
    list: items.filter(p => {
      const cats = p.category.split('/').map(s => s.trim())
      const home = cats.find(c => c !== 'AI' && filters.includes(c)) ?? 'AI'
      return home === key
    }),
  }))
  .filter(g => g.list.length)

function ProjectCard({ project, lang, t }) {
  return (
    <article className={`exp-card project-card${project.featured ? ' featured' : ''}`}>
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
  )
}

export default function Portfolio() {
  const { lang, t } = useLang()

  return (
    <div className="page portfolio">
      <header className="page-header">
        <p className="page-eyebrow">~/projects</p>
        <h1>{t('port.title')}</h1>
        <p className="page-desc">{t('port.desc')}</p>
        <nav className="resume-toc" aria-label={t('port.title')}>
          {groups.map(({ key }) => (
            <a key={key} href={`#${categoryId(key)}`} className="toc-chip">{key}</a>
          ))}
        </nav>
      </header>

      {groups.map(({ key, list }) => (
        <section key={key} className="resume-section" id={categoryId(key)}>
          <h2 className="section-title">
            {key}
            <span className="resume-count">{list.length} {t('port.count')}</span>
          </h2>
          <div className="exp-list project-list">
            {list.map(project => <ProjectCard key={project.id} project={project} lang={lang} t={t} />)}
          </div>
        </section>
      ))}
    </div>
  )
}
