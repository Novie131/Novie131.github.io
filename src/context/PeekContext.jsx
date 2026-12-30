import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from './LangContext'
import '../styles/Peek.css'

/* 停留詳解小卡：整站共用一個計時器、一張卡、一個進度圈 */
const RING_DELAY = 500      // 停多久出現進度圈
const OPEN_DELAY = 2000     // 停多久跳卡（含上面那段）
const CLOSE_GRACE = 160     // 離開區域後的緩衝，讓滑鼠移得到卡上
const CURSOR_GAP = 16
const RING_SIZE = 26
const EDGE = 12
const CARD_ID = 'peek-card'
const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 768px)'

const noPeek = () => ({})
const PeekContext = createContext(noPeek)

const clamp = (v, max) => Math.max(EDGE, Math.min(v, max - EDGE))
const viewport = () => ({ vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight })
/* 事件屬於最內層的區域，巢狀時外層不搶 */
const isOwn = e => e.target.closest('[data-peek]') === e.currentTarget
/* enter 事件的 target 永遠是區域本身，要看座標才知道實際指到誰（例如標了 data-peek="off" 的子區塊） */
const isPointed = e => {
  const node = e.type === 'pointerenter' ? document.elementFromPoint(e.clientX, e.clientY) : e.target
  return node?.closest('[data-peek]') === e.currentTarget
}
const inCard = node => Boolean(node?.closest?.('.peek-card'))

function describe(el, on) {
  const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id && id !== CARD_ID)
  if (on) ids.push(CARD_ID)
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '))
  else el.removeAttribute('aria-describedby')
}

/* 計時與位置都放在 React 之外：滑鼠移動只改 DOM 樣式，不觸發重繪 */
function createController() {
  let view = { ring: 0, card: null }
  let pending = null    // 正在倒數的對象
  let opened = null     // 目前開著卡的對象
  let muted = null      // 被點擊／Esc 關掉的區域，離開前不再倒數
  let ringTimer, openTimer, closeTimer
  let ringNode = null
  let seq = 0
  const listeners = new Set()
  const emit = patch => { view = { ...view, ...patch }; listeners.forEach(fn => fn()) }

  const placeRing = () => {
    if (!ringNode || !pending) return
    const { vw, vh } = viewport()
    const { x, y } = pending
    const left = x + CURSOR_GAP + RING_SIZE > vw ? x - CURSOR_GAP - RING_SIZE : x + CURSOR_GAP
    const top = y + CURSOR_GAP + RING_SIZE > vh ? y - CURSOR_GAP - RING_SIZE : y + CURSOR_GAP
    ringNode.style.transform = `translate(${left}px, ${top}px)`
  }

  const cancelPending = () => {
    clearTimeout(ringTimer)
    clearTimeout(openTimer)
    pending = null
    if (view.ring) emit({ ring: 0 })
  }

  const closeCard = () => {
    clearTimeout(closeTimer)
    if (!opened) return
    describe(opened.trigger, false)
    opened = null
    emit({ card: null })
  }

  const reset = () => { cancelPending(); closeCard() }

  const scheduleClose = () => {
    clearTimeout(closeTimer)
    closeTimer = setTimeout(closeCard, CLOSE_GRACE)
  }

  const open = () => {
    const next = pending
    cancelPending()
    if (!next.el.isConnected) return
    if (next.mode === 'key') {
      const r = next.trigger.getBoundingClientRect()
      const { vw, vh } = viewport()
      if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return
    }
    closeCard()
    opened = next
    describe(next.trigger, true)
    emit({ card: { key: ++seq, detail: next.detail } })
  }

  const start = target => {
    cancelPending()
    /* 回到已開卡的區域：留著原卡就好 */
    if (opened?.el === target.el && opened.mode === target.mode) { clearTimeout(closeTimer); return }
    /* 滑鼠換區時舊卡晚一點才收，穿過鄰區移向卡片才不會中途消失 */
    if (target.mode === 'mouse' && opened) scheduleClose()
    else closeCard()
    pending = target
    openTimer = setTimeout(open, OPEN_DELAY)
    if (target.mode === 'mouse' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ringTimer = setTimeout(() => emit({ ring: ++seq }), RING_DELAY)
    }
  }

  /* 滑鼠不在這一區了 */
  const drop = el => {
    if (pending?.el === el && pending.mode === 'mouse') cancelPending()
    if (opened?.el === el && opened.mode === 'mouse') scheduleClose()
  }

  const hover = (e, detail) => {
    if (e.pointerType !== 'mouse' || e.buttons) return
    const el = e.currentTarget
    if (!isPointed(e)) { drop(el); return }
    if (muted === el) return
    /* 捲動造成的假 enter 不能搶走鍵盤的倒數，要真的移動滑鼠才接手 */
    if (e.type === 'pointerenter' && (pending ?? opened)?.mode === 'key') return
    const at = { x: e.clientX, y: e.clientY, detail }
    if (pending?.el === el && pending.mode === 'mouse') {
      Object.assign(pending, at)
      placeRing()
    } else if (pending || opened?.el !== el) {
      start({ el, trigger: el, mode: 'mouse', ...at })
    }
  }

  const leave = e => {
    if (e.pointerType !== 'mouse') return
    const el = e.currentTarget
    if (muted === el) muted = null
    drop(el)
  }

  const focus = (e, detail) => {
    if (!isOwn(e) || !e.target.matches(':focus-visible')) return
    start({ el: e.currentTarget, trigger: e.target, mode: 'key', detail })
  }

  const blur = e => {
    if (muted === e.currentTarget) muted = null
    if (pending?.mode === 'key' && pending.trigger === e.target) cancelPending()
    if (opened?.mode === 'key' && opened.trigger === e.target) closeCard()
  }

  /* 使用者主動打斷（點擊、Esc、換頁、換語言） */
  const dismiss = el => {
    muted = el ?? (pending ?? opened)?.el ?? muted
    reset()
  }

  /* 掛上全域監聽，回傳清除函式（停用或卸載時一併清掉計時器） */
  const listen = () => {
    const onDown = e => { if (!inCard(e.target)) dismiss(e.target.closest?.('[data-peek]')) }
    const onKey = e => { if (e.key === 'Escape') dismiss() }
    const onScroll = e => {
      if (inCard(e.target)) return
      /* 鍵盤 focus 本身會把元素捲進畫面，倒數中的不取消 */
      if (pending?.mode !== 'key') cancelPending()
      closeCard()
    }
    const onReset = () => reset()
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onReset)
    window.addEventListener('blur', onReset)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onReset)
      window.removeEventListener('blur', onReset)
      muted = null
      reset()
    }
  }

  return {
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
    getView: () => view,
    listen,
    dismiss: () => dismiss(),
    peek: detail => detail ? {
      'data-peek': '',
      onPointerEnter: e => hover(e, detail),
      onPointerMove: e => hover(e, detail),
      onPointerLeave: leave,
      onFocus: e => focus(e, detail),
      onBlur: blur,
    } : {},
    mountRing: node => {
      ringNode = node
      placeRing()
      return () => { ringNode = null }
    },
    /* 掛載當下量實際尺寸再定位，定位完才顯示，不會先閃在錯的地方 */
    mountCard: node => {
      if (!node || !opened) return
      const { vw, vh } = viewport()
      const w = node.offsetWidth
      const h = node.offsetHeight
      let left, top
      if (opened.mode === 'mouse') {
        const { x, y } = opened
        left = x + CURSOR_GAP + w > vw - EDGE ? x - CURSOR_GAP - w : x + CURSOR_GAP
        top = y + CURSOR_GAP + h > vh - EDGE ? y - CURSOR_GAP - h : y + CURSOR_GAP
      } else {
        const r = opened.trigger.getBoundingClientRect()
        top = r.top
        if (r.right + EDGE + w <= vw - EDGE) left = r.right + EDGE
        else if (r.left - EDGE - w >= EDGE) left = r.left - EDGE - w
        else {
          left = r.left
          top = r.bottom + EDGE + h <= vh - EDGE ? r.bottom + EDGE : r.top - EDGE - h
        }
      }
      node.style.left = `${clamp(left, vw - w)}px`
      node.style.top = `${clamp(top, vh - h)}px`
      node.style.visibility = 'visible'
    },
    cardEnter: e => {
      if (e.pointerType !== 'mouse') return
      clearTimeout(closeTimer)
      cancelPending()
    },
    cardLeave: e => { if (e.pointerType === 'mouse' && opened?.mode === 'mouse') scheduleClose() },
  }
}

const subscribeDesktop = fn => {
  const mq = window.matchMedia(DESKTOP)
  mq.addEventListener('change', fn)
  return () => mq.removeEventListener('change', fn)
}
const isDesktop = () => window.matchMedia(DESKTOP).matches

function Section({ label, text, items, as, lang }) {
  return (
    <section className="peek-section" lang={lang}>
      {label && <p className="peek-label">{label}</p>}
      {text && <p className="peek-text">{text}</p>}
      {items?.length > 0 && (
        <ul className={as === 'tags' ? 'peek-tags' : 'peek-bullets'}>
          {items.map((item, i) => <li key={i}>{item}</li>)}
        </ul>
      )}
    </section>
  )
}

export function PeekProvider({ enabled, children }) {
  const [ctl] = useState(createController)
  /* 先解構：直接寫 ref={ctl.x} 會讓 React Compiler 把整個 ctl 當成 ref */
  const { mountRing, mountCard, cardEnter, cardLeave } = ctl
  const { ring, card } = useSyncExternalStore(ctl.subscribe, ctl.getView)
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop)
  const active = Boolean(enabled) && desktop
  const { pathname, hash } = useLocation()
  const { lang } = useLang()

  useEffect(() => (active ? ctl.listen() : undefined), [ctl, active])
  useEffect(() => { ctl.dismiss() }, [ctl, pathname, hash, lang])

  return (
    <PeekContext.Provider value={active ? ctl.peek : noPeek}>
      {children}
      {ring > 0 && (
        <svg key={ring} ref={mountRing} className="peek-ring" viewBox="0 0 26 26" aria-hidden="true"
          style={{ '--peek-ring-time': `${OPEN_DELAY - RING_DELAY}ms` }}>
          <circle className="peek-ring-track" cx="13" cy="13" r="10" />
          <circle className="peek-ring-arc" cx="13" cy="13" r="10" pathLength="100" />
        </svg>
      )}
      {card && (
        <div key={card.key} ref={mountCard} id={CARD_ID} className="peek-card" role="tooltip"
          onPointerEnter={cardEnter} onPointerLeave={cardLeave}>
          <p className="peek-title" lang={card.detail.lang}>{card.detail.title}</p>
          {card.detail.meta && <p className="peek-meta">{card.detail.meta}</p>}
          {card.detail.sections?.map((s, i) => <Section key={i} {...s} />)}
          {card.detail.hint && <p className="peek-hint">{card.detail.hint}</p>}
        </div>
      )}
    </PeekContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const usePeek = () => useContext(PeekContext)
