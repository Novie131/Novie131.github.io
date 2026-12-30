/* 資安專區共用的時間格式與分類。 */

const DAY = 86_400_000
export const ZH_SOURCES = ['ithome', 'twcert', 'twcert-tvn']
export const NEWS_SECTIONS = ['tw', 'intl', 'ai']

/* 一律顯示台灣時間；資料一天更新兩次，用絕對時間才不會讓「3 小時前」這種字過期 */
const FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const partsOf = value => Object.fromEntries(FORMAT.formatToParts(new Date(value)).map(p => [p.type, p.value]))

export function stamp(value) {
  const p = partsOf(value)
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`
}
export const day = date => date.slice(5).replace('-', '/')
export const nvd = id => `https://nvd.nist.gov/vuln/detail/${id}`

/** 換成台灣的日期（YYYY-MM-DD） */
export function dateOf(value) {
  const p = partsOf(value)
  return `${p.year}-${p.month}-${p.day}`
}
export const today = () => dateOf(Date.now())
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/* CISA 的漏洞名稱都是「廠商 產品 類型 Vulnerability」，從固定用語認出類型；認不出來就顯示原文 */
const TYPES = [
  ['sqli',   /SQL (Command|Injection)/i],
  ['cmd',    /Command Injection|OS Command/i],
  ['code',   /Code Injection|Generation of Code|Eval Injection/i],
  ['noauth', /Missing Authentication/i],
  ['bypass', /Authentication Bypass|Improper Authentication/i],
  ['cred',   /Weak Credentials|Hard-?coded|Default (Credentials|Password)/i],
  ['path',   /(Path|Directory) Traversal/i],
  ['memory', /Use[- ]After[- ]Free|Buffer|Out[- ]of[- ]Bounds|Memory Corruption|Type Confusion|Overflow/i],
  ['deser',  /Deserialization/i],
  ['xss',    /Cross-Site Scripting/i],
  ['upload', /Upload/i],
  ['expose', /Accessible to External|Information Disclosure|Exposure of/i],
  ['ssrf',   /Server-Side Request Forgery/i],
  ['priv',   /Privilege|Access Control|Authorization/i],
]
export const kevType = name => TYPES.find(([, re]) => re.test(name))?.[0] ?? null

/** 把漏洞和新聞攤平成同一種格式，雷達和首頁共用 */
export function flatten(data) {
  const kev = data.kev.items.map(v => ({
    key: v.id, sec: 'kev', src: 'kev', title: v.name, url: nvd(v.id), zh: false,
    ts: Date.parse(`${v.added}T00:00:00Z`), when: day(v.added),
    /* 認得出類型才有短名稱（廠商＋產品），否則用完整名稱，不然看不出是什麼漏洞 */
    type: kevType(v.name), short: v.vendor && kevType(v.name) ? `${v.vendor} ${v.product}` : null,
  }))
  const news = NEWS_SECTIONS.flatMap(sec => data.news[sec].map(n => ({
    key: n.u, sec, src: n.s, title: n.t, url: n.u, zh: ZH_SOURCES.includes(n.s), ts: n.ts, when: stamp(n.ts),
  })))
  return [...kev, ...news]
}

/** 首頁用：漏洞、台灣、AI 各挑最新一則，缺的用國際補上。
    英文版只挑英文標題，台灣和 AI 的新聞多半是中文，看英文版的人讀不懂。 */
export function pickTop(data, lang, count = 3) {
  const pool = flatten(data).filter(item => lang === 'zh' || !item.zh)
  const order = lang === 'zh' ? ['kev', 'tw', 'ai', 'intl'] : ['kev', 'ai', 'intl', 'tw']
  const firsts = order.map(sec => pool.find(item => item.sec === sec)).filter(Boolean)
  const rest = pool.filter(item => item.sec !== 'kev' && !firsts.includes(item)).sort((a, b) => b.ts - a.ts)
  return [...firsts, ...rest].slice(0, count)
}

/* ── 雷達上的位置 ─────────────────────────────────── */

export const SECTORS = ['kev', 'tw', 'intl', 'ai'] /* 從正上方順時針，各佔 90 度 */

/** 半徑用開根號：消息多半集中在這兩天，等比例排的話會全擠在圓心 */
export const radiusOf = days => 0.17 + 0.8 * Math.sqrt(Math.min(Math.max(days, 0), 7) / 7)

/** 半徑由時間決定不能動，所以只挑角度：在自己的扇形裡選離其他點最遠的位置。結果固定，不用亂數。 */
export function placeBlips(items, now) {
  const placed = []
  for (const item of [...items].sort((a, b) => b.ts - a.ts)) {
    const r = radiusOf((now - item.ts) / DAY)
    const start = SECTORS.indexOf(item.sec) * 90
    /* 正下方那條軸線放著時間標籤，兩側多留一點空間 */
    const from = start + (start === 180 ? 13 : 7)
    const to = start + (start === 90 ? 77 : 83)
    let best = null
    for (let deg = from; deg <= to; deg += 2) {
      const rad = (deg * Math.PI) / 180
      const x = r * Math.sin(rad)
      const y = -r * Math.cos(rad)
      const gap = placed.reduce((min, p) => Math.min(min, Math.hypot(p.x - x, p.y - y)), 9)
      if (!best || gap > best.gap + 1e-9) best = { x, y, deg, gap }
    }
    placed.push({ ...item, ...best })
  }
  return placed
}
