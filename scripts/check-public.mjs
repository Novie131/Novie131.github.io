/**
 * 這是公開 repo，推上去的東西全世界都看得到，而且刪檔案也清不掉歷史。
 * 這支檢查由 .githooks/pre-commit 與 pre-push 呼叫：只放行網站用得到的檔案（白名單），
 * 不在名單內的一律擋下，所以多出一個沒想到的資料夾時，預設是「不公開」。
 *
 * 新增一種網站檔案時，把它加進 ALLOWED。圖片裡的個資檢查不到，放進 public/ 前要自己看過。
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const ALLOWED = [
  /^(\.gitignore|README\.md|deploy\.sh|index\.html|package(-lock)?\.json|(eslint|vite)\.config\.js|banner-2112x480\.jpg)$/,
  /^\.claude\/launch\.json$/,
  /^\.github\/workflows\/[^/]+\.yml$/,
  /^\.githooks\/pre-(commit|push)$/,
  /^docs\/[^/]+\.md$/,
  /^plugins\/[^/]+\.js$/,
  /^scripts\/[^/]+\.mjs$/,
  /^public\/(?!data\/).+\.(webp|png|jpe?g|svg|ico|xml|txt|woff2)$/,
  /^src\/.+\.(jsx?|css|json|webp|png|jpe?g|svg)$/,
]
const BINARY = /\.(webp|png|jpe?g|ico|woff2)$/
const NO_COMMIT = /^0+$/

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const list = out => out.split('\0').filter(Boolean)

/** 身分證字號有檢查碼，順便驗一下，免得把亂碼誤認成證號 */
function isTaiwanId(id) {
  const n = 'ABCDEFGHJKLMNPQRSTUVXYWZIO'.indexOf(id[0]) + 10
  const digits = [Math.floor(n / 10), n % 10, ...id.slice(1)].map(Number)
  return digits.reduce((sum, d, i) => sum + d * [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1][i], 0) % 10 === 0
}

function personalData(text) {
  const found = []
  if ((text.match(/(?<![A-Za-z0-9])[A-Z][12]\d{8}(?![A-Za-z0-9])/g) ?? []).some(isTaiwanId)) found.push('身分證字號')
  if (/(?<![\w.])09\d{2}[- ]?\d{3}[- ]?\d{3}(?![\w.])/.test(text)) found.push('手機號碼')
  return found
}

/** ref 是 commit SHA，空字串代表暫存區 */
function check(ref, paths) {
  return paths.flatMap(path => {
    if (!ALLOWED.some(rule => rule.test(path))) return [`${path}（不在白名單）`]
    if (BINARY.test(path) || path === 'package-lock.json') return []
    /* 只報種類，不印出內容 */
    return personalData(git('show', `${ref}:${path}`)).map(kind => `${path}（疑似含${kind}）`)
  })
}

const problems = new Set()
if (process.argv[2] === 'push') {
  /* 逐一檢查每個要推的 commit：中途加入又刪掉的檔案，推上去一樣公開 */
  for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const [, local, , remote] = line.split(' ')
    if (NO_COMMIT.test(local)) continue
    const range = NO_COMMIT.test(remote) ? [local, '--not', '--remotes'] : [local, `^${remote}`]
    for (const sha of git('rev-list', ...range).split('\n').filter(Boolean)) {
      const paths = list(git('diff-tree', '--root', '-m', '-r', '-z', '--no-commit-id', '--name-only', '--no-renames', '--diff-filter=d', sha))
      for (const p of check(sha, [...new Set(paths)])) problems.add(`${sha.slice(0, 7)} ${p}`)
    }
  }
} else {
  const paths = list(git('diff', '--cached', '-z', '--name-only', '--no-renames', '--diff-filter=d'))
  for (const p of check('', paths)) problems.add(p)
}

if (problems.size) {
  console.error('\n🛑 已擋下，沒有任何東西被公開。這些檔案不該進公開 repo：\n')
  for (const p of problems) console.error(`   ${p}`)
  console.error(process.argv[2] === 'push'
    ? '\n   這些檔案已經在本機的 commit 裡，只再刪一次檔案沒有用。'
      + '\n   執行 git reset --soft origin/main 退回未推送的 commit（檔案都會留著），排除私人檔案後重新 commit。'
    : '\n   私人檔案：執行 git restore --staged . 取消暫存，再把資料夾加進 .gitignore。')
  console.error('   網站要用的新檔案：把路徑加進 scripts/check-public.mjs 的 ALLOWED。\n')
  process.exit(1)
}
