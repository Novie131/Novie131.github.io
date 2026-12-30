/**
 * 抓資安新聞與 CISA KEV，產生 public/data/security.json 給 /security 頁讀。
 *
 * 在建置前由 GitHub Actions 執行（見 deploy.yml 的 schedule），產生的檔案不進版控。
 * 瀏覽器不能直接抓：這些來源都沒有開 CORS。
 *
 * - 只收標題、來源、時間、連結，不收摘要與圖片（iThome 標示轉載必究）。
 * - 外部內容一律視為不可信：連結只收 https 且網域在白名單內，標題當純文字處理。
 * - 某個來源失敗時沿用上一版，不讓整次部署失敗；失敗會記在 sources[].ok，頁面會標明。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = join(process.cwd(), 'public/data/security.json')
const LIVE = 'https://novie131.github.io/data/security.json'

const DAY = 86_400_000
const KEEP_DAYS = 7
const KEV_LIMIT = 12
const AI_LIMIT = 10
const MAX_BYTES = 10 * 1024 * 1024

/* limit 是每個來源在自己區塊的上限：iThome 一天約 30 則，不設限會把 TWCERT 整個擠掉 */
const FEEDS = [
  { id: 'ithome',     section: 'tw',   limit: 12, host: 'www.ithome.com.tw',  url: 'https://www.ithome.com.tw/rss/security' },
  { id: 'twcert',     section: 'tw',   limit: 5,  host: 'www.twcert.org.tw',  url: 'https://www.twcert.org.tw/tw/rss-104-1.xml' },
  { id: 'twcert-tvn', section: 'tw',   limit: 6,  host: 'www.twcert.org.tw',  url: 'https://www.twcert.org.tw/tw/rss-132-1.xml' },
  { id: 'thn',        section: 'intl', limit: 14, host: 'thehackernews.com',  url: 'https://feeds.feedburner.com/TheHackersNews' },
  { id: 'krebs',      section: 'intl', limit: 4,  host: 'krebsonsecurity.com', url: 'https://krebsonsecurity.com/feed/' },
]

const KEV_URLS = [
  'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
  'https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json',
]

const AI_PATTERN = new RegExp(
  '\\b(AI|LLMs?|GenAI|chatbots?|agentic|MCP|OpenAI|ChatGPT|GPT-?\\d*|Anthropic|Claude|Gemini|Copilot|DeepSeek|Mistral|Ollama|LiteLLM|vLLM|Hugging ?Face|LangChain|prompt injection)\\b'
  + '|人工智慧|生成式|語言模型|提示詞?注入|機器學習|深偽', 'i')

/* ── 解析 ─────────────────────────────────────────── */

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }

const fromCode = n => (n > 0 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) ? String.fromCodePoint(n) : '')

/** RSS 標題 → 純文字。解碼後可能出現 <script> 字樣，所以輸出只能當文字渲染，不能當 HTML。 */
export function cleanText(raw, max = 200) {
  const text = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex, dec, name) =>
      hex ? fromCode(parseInt(hex, 16)) : dec ? fromCode(Number(dec)) : NAMED[name.toLowerCase()] ?? m)
    .replace(/<\/?(?:b|i|em|strong|span|sup|sub|br)\b[^>]*>/gi, '')
    /* 控制字元與雙向文字控制碼（可用來偽裝標題顯示順序） */
    .replace(/[\p{Cc}\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/* 長段說明要停在完整單字，不把字切一半 */
function clipWords(text, max) {
  if (text.length <= max) return text
  const head = text.slice(0, max)
  const space = head.lastIndexOf(' ')
  return `${head.slice(0, space > 0 ? space : max - 1)}…`
}

/** 只放行白名單網域的 https 連結，其餘回傳 null */
export function cleanUrl(raw, host) {
  try {
    const url = new URL(cleanText(raw))
    if (url.protocol !== 'https:' || url.hostname !== host || url.port || url.username || url.password) return null
    for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key)
    return url.href
  } catch {
    return null
  }
}

/** iThome 的時間沒有時區（2026-12-30 11:08），是台灣時間；其餘來源是 RFC 822 */
export function parseDate(raw) {
  const local = raw.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2})?$/)
  return Date.parse(local ? `${local[1]}T${local[2]}:00+08:00` : raw)
}

export function parseFeed(xml, feed) {
  const items = []
  for (const [, body] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
    /* 先拿掉內文，免得內文裡的標籤被誤認成欄位 */
    const head = body.replace(/<(description|content:encoded)\b[^>]*>[\s\S]*?<\/\1>/g, '')
    const field = name => head.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? ''
    items.push({ t: field('title'), u: field('link'), s: feed.id, ts: parseDate(cleanText(field('pubDate'))) })
  }
  return items
}

/** 新抓的與沿用的資料都走同一道檢查：連結、時間範圍、去重 */
export function tidy(items, feed, now) {
  const seen = new Set()
  return items
    .map(item => ({ t: cleanText(String(item.t ?? '')), u: cleanUrl(String(item.u ?? ''), feed.host), s: feed.id, ts: item.ts }))
    .filter(({ t, u, ts }) => {
      /* 未來時間（多半是活動預告）會一直釘在最上面，直接排除；留 10 分鐘給時鐘誤差 */
      if (!t || !u || !Number.isFinite(ts) || ts > now + 10 * 60_000 || ts < now - KEEP_DAYS * DAY) return false
      if (seen.has(u)) return false
      seen.add(u)
      return true
    })
    .sort((a, b) => b.ts - a.ts)
}

const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

export function parseKev(json, now) {
  const all = json?.vulnerabilities
  if (!Array.isArray(all) || !all.length) throw new Error('KEV 格式不符')
  const valid = all.filter(v => /^CVE-\d{4}-\d{4,}$/.test(v.cveID) && isDate(v.dateAdded))
  const since = new Date(now - KEEP_DAYS * DAY).toISOString().slice(0, 10)
  return {
    week: valid.filter(v => v.dateAdded >= since).length,
    items: valid
      .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
      .slice(0, KEV_LIMIT)
      .map(v => ({
        id: v.cveID,
        name: cleanText(String(v.vulnerabilityName ?? `${v.vendorProject} ${v.product}`)),
        vendor: cleanText(String(v.vendorProject ?? '')),
        product: cleanText(String(v.product ?? '')),
        desc: clipWords(cleanText(String(v.shortDescription ?? ''), Infinity), 240),
        added: v.dateAdded,
        due: isDate(v.dueDate) ? v.dueDate : null,
        ransomware: v.knownRansomwareCampaignUse === 'Known',
      })),
  }
}

/** 一則新聞只進一個區塊：AI 相關的進 ai，其餘依來源進 tw／intl */
export function arrange(byFeed) {
  const all = byFeed.flatMap(({ items }) => items).sort((a, b) => b.ts - a.ts)
  const ai = all.filter(item => AI_PATTERN.test(item.t)).slice(0, AI_LIMIT)
  const taken = new Set(ai.map(item => item.u))
  const pick = section => byFeed
    .filter(({ feed }) => feed.section === section)
    .flatMap(({ feed, items }) => items.filter(item => !taken.has(item.u)).slice(0, feed.limit))
    .sort((a, b) => b.ts - a.ts)
  return { tw: pick('tw'), intl: pick('intl'), ai }
}

/* ── 抓取 ─────────────────────────────────────────── */

async function get(url, timeout = 20_000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; rss-reader)', accept: 'application/rss+xml, application/json, text/xml, */*' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const text = await res.text()
  if (text.length > MAX_BYTES) throw new Error('回應過大')
  return text
}

/** 依序試每個網址，全部失敗才丟錯；parse 失敗（例如拿到防火牆頁面）也算失敗 */
async function firstOk(urls, parse, timeout) {
  let last
  for (const url of urls) {
    try { return parse(await get(url, timeout)) } catch (err) { last = err }
  }
  throw last
}

async function loadPrevious() {
  try { return JSON.parse(await readFile(OUT, 'utf8')) } catch { /* CI 上沒有本機檔，改讀線上版 */ }
  try { return JSON.parse(await get(LIVE)) } catch { return null }
}

const warn = (id, err) => {
  const msg = `資安來源 ${id} 抓取失敗，沿用上一版：${err.cause?.code ?? err.message}`
  console.warn(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : msg)
}

async function main() {
  const now = Date.now()
  const stamp = new Date(now).toISOString()
  const prev = await loadPrevious()
  const prevItems = Object.values(prev?.news ?? {}).flat()
  const prevAt = id => prev?.sources?.find(s => s.id === id)?.at ?? null
  const sources = []

  const [kev, ...byFeed] = await Promise.all([
    firstOk(KEV_URLS, text => parseKev(JSON.parse(text), now), 40_000)
      .then(data => { sources.push({ id: 'kev', ok: true, at: stamp }); return data })
      .catch(err => {
        warn('kev', err)
        sources.push({ id: 'kev', ok: false, at: prevAt('kev') })
        return prev?.kev ?? { week: 0, items: [] }
      }),
    ...FEEDS.map(async feed => {
      try {
        /* 同一個網址試兩次，擋掉偶發的逾時 */
        const raw = await firstOk([feed.url, feed.url], xml => {
          const items = parseFeed(xml, feed)
          if (!items.length) throw new Error('沒有解析到任何項目')
          return items
        })
        sources.push({ id: feed.id, ok: true, at: stamp })
        return { feed, items: tidy(raw, feed, now) }
      } catch (err) {
        warn(feed.id, err)
        sources.push({ id: feed.id, ok: false, at: prevAt(feed.id) })
        return { feed, items: tidy(prevItems.filter(item => item.s === feed.id), feed, now) }
      }
    }),
  ])

  const news = arrange(byFeed)
  /* updated 是「至少有一個來源成功」的時間；全部失敗就保留舊時間，不假裝更新過 */
  const updated = sources.some(s => s.ok) ? stamp : prev?.updated ?? null
  /* 全部失敗又沒有上一版：不寫檔，讓頁面顯示讀取失敗，而不是「近 7 天沒有新的消息」 */
  if (!updated) throw new Error('所有來源都失敗，也沒有上一版可沿用')
  await mkdir(dirname(OUT), { recursive: true })
  await writeFile(OUT, JSON.stringify({ updated, sources, kev, news }), 'utf8')

  const okCount = sources.filter(s => s.ok).length
  console.log(`security: 來源 ${okCount}/${sources.length} 成功，KEV ${kev.items.length}、台灣 ${news.tw.length}、國際 ${news.intl.length}、AI ${news.ai.length}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
