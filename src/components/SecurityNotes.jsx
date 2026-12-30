import { Fragment } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from '../context/LangContext'
import notes from '../content/security-notes.json'

/* 流程圖就是封面：小點沿著線往右走，經過的關卡用主色標出 */
function Flow({ steps }) {
  const { lang } = useLang()
  return (
    <span className="flow">
      {steps.map((step, i) => (
        <Fragment key={step.label.en}>
          {i > 0 && <span className="flow-wire" style={{ '--i': i - 1, '--n': steps.length - 1 }}><i /></span>}
          <span className={`flow-node${step.gate ? ' is-gate' : ''}`}>{step.label[lang]}</span>
        </Fragment>
      ))}
    </span>
  )
}

export default function SecurityNotes() {
  const { lang, t } = useLang()
  const { hash } = useLocation()
  return (
    <>
      <p className="sec-note">{t('security.notes.intro')}</p>
      <div className="note-grid">
        {notes.items.map(note => (
          /* 網址帶 #note-xxx 時直接打開那一則，方便單獨分享 */
          <details key={note.id} id={`note-${note.id}`} className="note" open={hash === `#note-${note.id}`}>
            <summary>
              <Flow steps={note.flow} />
              <h3 className="note-title">{note.title[lang]}</h3>
              <span className="note-summary">{note.summary[lang]}</span>
              <span className="tags">{note.tags.map(tag => <span key={tag} className="tag">{tag}</span>)}</span>
            </summary>
            <div className="note-body">
              {note.blocks.map(block => (
                <section key={block.h.en}>
                  <h4>{block.h[lang]}</h4>
                  <p>{block.p[lang]}</p>
                </section>
              ))}
              {note.link && (
                <a className="sec-more" href={note.link} target="_blank" rel="noreferrer">{t('security.notes.code')}</a>
              )}
            </div>
          </details>
        ))}
      </div>
    </>
  )
}
