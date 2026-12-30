/* 停留小卡的內容。全部取自站上已有的資料，沒有比畫面多的資訊就回傳 null（不出小卡）。
   resume.experience 的 org 是公司名，任何小卡都不可以用。 */
import projects from '../content/projects.json'
import resume from '../content/resume.json'
import { termsIn } from './glossary'
import { day, kevType } from './security'

const MAX_ITEMS = 5
const MAX_POINTS = 3   // 重點只挑前三條，小卡不用捲就看得完

const byId = list => id => list?.find(x => x.id === id)
const experience = byId(resume.experience)
const publication = byId(resume.publications)
const education = byId(resume.education)
const community = byId(resume.community)
const certification = byId(resume.certifications)

/* 有些欄位是雙語物件，有些是單一字串 */
const pick = (value, lang) => (typeof value === 'string' ? value : value?.[lang])

/* ── 首頁 ─────────────────────────────────────────── */

export const projectPeek = (p, lang, t) => ({
  title: p.title,
  meta: p.category,
  sections: [
    { label: t('peek.points'), items: p.features[lang].slice(0, MAX_POINTS), as: 'bullets' },
    { label: t('peek.tech'), items: p.tech, as: 'tags' },
  ],
  hint: t(p.repoLink ? 'peek.hint.code' : 'peek.hint.portfolio'),
})

function experiencePeek(id, lang, t, hint) {
  const e = experience(id)
  return e && {
    title: e.title[lang],
    meta: e.roles[lang],
    sections: [
      { text: e.summary[lang] },
      { label: t('peek.points'), items: e.highlights[lang].slice(0, MAX_POINTS - 1), as: 'bullets' },
    ],
    hint,
  }
}

function publicationPeek(id, lang, t, hint) {
  const p = publication(id)
  return p && {
    title: pick(p.title, lang),
    lang: typeof p.title === 'string' ? 'en' : undefined,
    meta: p.meta[lang],
    sections: [
      { text: pick(p.venue, lang), lang: typeof p.venue === 'string' ? 'en' : undefined },
      { label: t('peek.summary'), text: p.summary[lang] },
    ],
    hint,
  }
}

/* 首頁實績卡對應到履歷的哪一筆，用 label 明確指定，不靠字串猜 */
const HIGHLIGHTS = {
  'COMPUTEX 2025': (lang, t, hint) => experiencePeek('multi-agent-platform', lang, t, hint),
  'ICoICT 2026': (lang, t, hint) => publicationPeek('icoict-2026', lang, t, hint),
}
export const highlightPeek = (label, lang, t) => HIGHLIGHTS[label]?.(lang, t, t('peek.hint.resume'))

export const certPeek = (c, t) => ({
  title: c.title,
  meta: [c.issuer, c.date].filter(Boolean).join(' · '),
  sections: [],
  hint: t('peek.hint.verify'),
})

/* 「平台 — 子專案」共用同一個平台時，平台名只寫一次 */
const mergeTitles = ([first, ...rest]) => {
  const platform = `${first.split(' — ')[0]} — `
  return [first, ...rest.map(v => v.replace(platform, ''))].join(' / ')
}

/* 只有站上資料能精確對上的數字才有小卡；證照增減後對不上就自動不出 */
const INTL_CERTS = ['nvidia-ncaaio', 'aws-aif', 'az-900', 'its-python']

export function statPeek(stat, lang, t) {
  if (stat.labelKey === 'stat.industry') {
    /* 同一個平台的子專案共用 short，合併成一項 */
    const groups = new Map()
    for (const e of resume.experience) groups.set(e.short, [...(groups.get(e.short) ?? []), e.title[lang]])
    if (groups.size !== Number(stat.value)) return null
    return { title: t('stat.industry'), sections: [{ items: [...groups.values()].map(mergeTitles), as: 'bullets' }] }
  }
  if (stat.labelKey === 'stat.certs') {
    const items = INTL_CERTS.map(certification).filter(Boolean).map(c => c.title)
    if (items.length !== Number(stat.value)) return null
    return { title: t('stat.certs'), sections: [{ items, as: 'bullets' }] }
  }
  if (stat.labelKey === 'stat.events') {
    const c = community('iet-chair')
    if (!c || !c.desc[lang].includes(stat.value)) return null
    return { title: c.title[lang], meta: c.period, sections: [{ text: c.desc[lang] }] }
  }
  return null
}

/* ── 資安漏洞 ─────────────────────────────────────── */

export function kevPeek(v, t) {
  if (!v) return null
  const type = kevType(v.name)
  /* 兩者都沒有的話，小卡只剩畫面上已經有的東西 */
  if (!type && !v.desc) return null
  const sections = []
  if (type) sections.push({ label: t('peek.whatis'), text: `${t(`security.type.${type}`)}${t('peek.colon')}${t(`security.explain.${type}`)}` })
  if (v.desc) sections.push({ label: t('peek.official'), text: v.desc, lang: 'en' })
  const urgent = [v.due && `${t('peek.due')}${t('peek.colon')}${v.due}`, v.ransomware && t('peek.ransom.text')].filter(Boolean)
  if (urgent.length) sections.push({ items: urgent, as: 'bullets' })
  return {
    title: v.vendor ? `${v.vendor} ${v.product}` : v.name,
    lang: 'en',
    meta: [v.id, `${t('security.kev.added')} ${day(v.added)}`].join(' · '),
    sections,
    hint: t('peek.hint.nvd'),
  }
}

/* 新聞因版權不收摘要，只解釋標題裡的名詞；沒有認得的名詞就不出小卡 */
export function newsPeek(title, lang, t) {
  const terms = termsIn(title, lang, t)
  if (!terms.length) return null
  return {
    title: t('peek.terms'),
    meta: t('peek.terms.note'),
    sections: terms.map(({ name, text }) => ({ label: name, text })),
    hint: t('peek.hint.news'),
  }
}

/* ── 關於頁：技術表 ───────────────────────────────── */

const firstSentence = text => text.split(/(?<=。)|(?<=\.)\s/)[0]

/**
 * 技術 → 用過它的專案，直接從 projects.json 與 resume.json 的產學經歷推導。
 *
 * 技術棧以前是一組自評百分比，跟作品集互相獨立 —— 於是宣稱了站上找不到證據的
 * 技術，又漏掉了真正用過的（例如 Nelo 的 Go）。改成從作品推導之後，
 * 兩邊不可能對不起來，而且新增專案時這一區會自己更新。
 * 同一個平台拆成多個子專案時（例如企業多代理平台）共用 short 名稱，這裡去重。
 */
const USAGE = [
  ...projects.items.map(p => ({ name: p.title, tech: p.tech, desc: lang => firstSentence(p.description[lang]) })),
  ...(resume.experience ?? []).map(e => ({ name: e.short, tech: e.tech, desc: lang => e.title[lang] })),
].reduce((map, { name, tech, desc }) => {
  for (const t of tech) {
    const names = (map[t] ??= new Map())
    names.set(name, [...(names.get(name) ?? []), desc])
  }
  return map
}, {})

export const usedIn = tech => (USAGE[tech] ? [...USAGE[tech].keys()] : undefined)

export function stackPeek(tech, lang, t) {
  const used = USAGE[tech]
  if (!used) return null
  /* 太多就只列名稱，不然小卡比整張表還長 */
  const brief = used.size > MAX_ITEMS
  const items = brief
    ? [...used.keys()]
    : [...used].map(([name, descs]) => `${name}${t('peek.colon')}${descs.map(d => d(lang)).join(t('peek.join'))}`)
  return {
    title: tech,
    meta: t('peek.count').replace('{n}', used.size),
    sections: [{ label: t('stack.col.used'), items, as: brief ? 'tags' : 'bullets' }],
  }
}

/* ── 關於頁：時間軸 ───────────────────────────────── */

const educationPeek = (id, lang) => {
  const e = education(id)
  return e && {
    title: `${e.school[lang]} ${e.degree[lang]}`,
    meta: e.period,
    sections: [{ text: e.note[lang] }],
  }
}

const communityPeek = (id, lang) => {
  const c = community(id)
  return c && { title: c.title[lang], meta: c.period, sections: [{ text: c.desc[lang] }] }
}

/* 同一個時間軸項目底下的幾個子專案，各列一段摘要 */
const groupPeek = (ids, title, lang) => ({
  title,
  sections: ids.map(experience).filter(Boolean).map(e => ({ label: e.title[lang], text: e.summary[lang] })),
})

/* 時間軸 id 對應到哪一筆資料；沒列在這裡的就沒有更多內容可看 */
const TIMELINE = {
  'icoict-2026': ({ lang, t }) => publicationPeek('icoict-2026', lang, t),
  'iet-chair': ({ lang }) => communityPeek('iet-chair', lang),
  'enterprise-agent': ({ lang, title }) => groupPeek(['enterprise-agent-auth', 'enterprise-agent-guardrails'], title, lang),
  'research-analytics': ({ lang, title }) => groupPeek(['audience-analytics', 'media-analytics'], title, lang),
  'ncut-graduate': ({ lang }) => educationPeek('nutc-ms', lang),
  'trade-show': ({ lang, t }) => experiencePeek('multi-agent-platform', lang, t),
  'ncut-bachelor': ({ lang }) => educationPeek('nutc-bs', lang),
  imac: ({ lang }) => communityPeek('imac-iot', lang),
}

export const timelinePeek = (item, lang, t) => TIMELINE[item.id]?.({ lang, t, title: item.title[lang] })
