import { useCallback, useEffect, useRef, useState } from 'react'

import cartPose from '../../assets/flexy-mascot/flexy/svg/cart.svg'
import deliveryPose from '../../assets/flexy-mascot/flexy/svg/delivery.svg'
import eyesClosedPose from '../../assets/flexy-mascot/flexy/svg/eyes-closed.svg'
import happyPose from '../../assets/flexy-mascot/flexy/svg/happy.svg'
import idlePose from '../../assets/flexy-mascot/flexy/svg/idle.svg'
import lookLeftPose from '../../assets/flexy-mascot/flexy/svg/look-left.svg'
import lookRightPose from '../../assets/flexy-mascot/flexy/svg/look-right.svg'
import paymentPose from '../../assets/flexy-mascot/flexy/svg/payment.svg'
import peekPose from '../../assets/flexy-mascot/flexy/svg/peek.svg'
import pointPose from '../../assets/flexy-mascot/flexy/svg/point.svg'
import searchPose from '../../assets/flexy-mascot/flexy/svg/search.svg'
import surprisedPose from '../../assets/flexy-mascot/flexy/svg/surprised.svg'
import typingPose from '../../assets/flexy-mascot/flexy/svg/typing.svg'
import wavePose from '../../assets/flexy-mascot/flexy/svg/wave.svg'
import wishlistPose from '../../assets/flexy-mascot/flexy/svg/wishlist.svg'
import { brandName } from '../../config/brand'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { DEFAULT_MASCOT_PACK, normalizeMascotPack, type MascotPack } from '../../lib/mascot'

const POSES = {
  idle: idlePose,
  typing: typingPose,
  'eyes-closed': eyesClosedPose,
  peek: peekPose,
  'look-left': lookLeftPose,
  'look-right': lookRightPose,
  happy: happyPose,
  surprised: surprisedPose,
  wave: wavePose,
  point: pointPose,
  cart: cartPose,
  search: searchPose,
  delivery: deliveryPose,
  wishlist: wishlistPose,
  payment: paymentPose,
} as const

export type FlexyPose = keyof typeof POSES

type PoseAssets = Record<FlexyPose, string>

const poseModules = import.meta.glob('../../assets/*/svg/*.svg', { import: 'default' }) as Record<
  string,
  () => Promise<string>
>

const packPoseCache = new Map<MascotPack, PoseAssets>()

async function loadPackAssets(pack: MascotPack): Promise<PoseAssets> {
  const cached = packPoseCache.get(pack)
  if (cached) return cached
  const assets = { ...POSES } as PoseAssets
  const entries = Object.entries(poseModules).filter(([path]) =>
    path.includes(`/assets/${pack}/svg/`),
  )
  await Promise.all(
    entries.map(async ([path, load]) => {
      const pose = path.split('/').pop()?.replace(/\.svg$/, '') ?? ''
      if (pose in POSES) assets[pose as FlexyPose] = await load()
    }),
  )
  packPoseCache.set(pack, assets)
  return assets
}

interface FlexyMascotProps {
  /** Incrementing value to trigger a one-off reaction from the parent. */
  reaction?: { pose: FlexyPose; at: number } | null
  /** Extra class names for positioning tweaks per-page. */
  className?: string
  /** Visual size. "small" fits busy/product pages, "large" for browsing/main screens. */
  size?: 'small' | 'large'
  /** Seller-selected mascot art pack. */
  pack?: MascotPack
}

type Spot = { x: number; y: number }

const PLAYFUL_POSES: FlexyPose[] = ['wave', 'happy', 'peek', 'point', 'surprised', 'wishlist', 'cart']

function isWilayaField(field: HTMLElement): boolean {
  const id = (field.id || '').toLowerCase()
  const name = (field.getAttribute('name') || '').toLowerCase()
  const label = (field.getAttribute('aria-label') || '').toLowerCase()
  return id.includes('wilaya') || name.includes('wilaya') || label.includes('wilaya')
}

function poseForField(target: EventTarget | null): FlexyPose | null {
  if (!(target instanceof HTMLElement)) return null
  const field = target.closest('input, textarea, select')
  if (!(field instanceof HTMLElement)) return null
  if (field instanceof HTMLInputElement) {
    const type = field.type.toLowerCase()
    if (type === 'password') return 'eyes-closed'
    if (type === 'search') return 'search'
    if (type === 'email' || type === 'tel' || type === 'text' || type === 'number') return 'typing'
  }
  if (field instanceof HTMLTextAreaElement) return 'typing'
  if (field instanceof HTMLSelectElement) return isWilayaField(field) ? 'point' : 'point'
  return 'typing'
}

function randomSpot(size: number): Spot {
  if (typeof window === 'undefined') return { x: 16, y: 16 }
  const pad = 12
  const bottomSafe = window.innerWidth < 640 ? 110 : 24 // keep clear of mobile sticky CTA
  const maxX = Math.max(pad, window.innerWidth - size - pad)
  const maxY = Math.max(pad, window.innerHeight - size - bottomSafe)
  // Prefer edges/corners so mascot doesn't sit on content.
  const zones = [
    { x: pad, y: pad + 70 },
    { x: maxX, y: pad + 70 },
    { x: pad, y: maxY },
    { x: maxX, y: maxY },
    { x: maxX, y: Math.round(maxY * 0.45) },
    { x: pad, y: Math.round(maxY * 0.45) },
    { x: Math.round(maxX * 0.5), y: pad + 60 },
  ].filter((z) => z.x >= pad && z.y >= pad && z.x <= maxX && z.y <= maxY)
  const pick = zones[Math.floor(Math.random() * zones.length)] ?? { x: maxX, y: maxY }
  return { x: pick.x, y: pick.y }
}

function spotForWilaya(target: HTMLElement, size: number, rtl: boolean): Spot {
  const rect = target.getBoundingClientRect()
  const pad = 12
  const bottomSafe = window.innerWidth < 640 ? 110 : 24
  const maxX = Math.max(pad, window.innerWidth - size - pad)
  const maxY = Math.max(pad, window.innerHeight - size - bottomSafe)

  // Keep list/layout untouched; choose mascot direction by language.
  // Default mascot art points right (LTR). Flip for RTL so it points left.
  const preferredX = rtl ? rect.right + 10 : rect.left - size - 10
  const alternateX = rtl ? rect.left - size - 10 : rect.right + 10
  const fitsPreferred = preferredX >= pad && preferredX <= maxX
  const x = Math.min(maxX, Math.max(pad, fitsPreferred ? preferredX : alternateX))
  const y = Math.min(maxY, Math.max(pad + 50, rect.top + rect.height / 2 - size * 0.45))

  return { x, y }
}

export function FlexyMascot({ reaction, className = '', size = 'small', pack = DEFAULT_MASCOT_PACK }: FlexyMascotProps) {
  const { isArabic } = useStoreLanguage()
  const [pose, setPose] = useState<FlexyPose>('idle')
  const [assets, setAssets] = useState<PoseAssets>(POSES)
  const [spot, setSpot] = useState<Spot>(() => ({ x: 16, y: 16 }))
  const [moving, setMoving] = useState(false)
  const [popped, setPopped] = useState(false)
  const restPoseRef = useRef<FlexyPose>('idle')
  const timerRef = useRef<number | null>(null)
  const wanderRef = useRef<number | null>(null)
  const lastYRef = useRef(0)
  const lastReactionAtRef = useRef(0)
  const sizeRef = useRef(140)
  const isArabicRef = useRef(isArabic)
  isArabicRef.current = isArabic
  const flip = isArabic // default art faces right (LTR). Flip for Arabic so it points left.

  useEffect(() => {
    const selected = normalizeMascotPack(pack)
    if (selected === DEFAULT_MASCOT_PACK) {
      setAssets(POSES)
      return
    }
    let active = true
    void loadPackAssets(selected).then((loaded) => {
      if (active) setAssets(loaded)
    })
    return () => {
      active = false
    }
  }, [pack])

  const computeSize = useCallback(() => {
    if (typeof window === 'undefined') return 140
    if (size === 'large') {
      return window.innerWidth >= 1024 ? 210 : window.innerWidth >= 640 ? 170 : 128
    }
    return window.innerWidth >= 1024 ? 150 : window.innerWidth >= 640 ? 132 : 96
  }, [size])

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const setRest = (next: FlexyPose) => {
    restPoseRef.current = next
    clearTimer()
    setPose(next)
  }

  const flash = useCallback((next: FlexyPose, ms = 1400) => {
    clearTimer()
    setPose(next)
    timerRef.current = window.setTimeout(() => {
      setPose(restPoseRef.current)
      timerRef.current = null
    }, ms)
  }, [])

  const moveToRandom = useCallback((poseHint?: FlexyPose) => {
    const mascotSize = sizeRef.current
    setMoving(true)
    setSpot(randomSpot(mascotSize))
    if (poseHint) flash(poseHint, 1200)
    window.setTimeout(() => setMoving(false), 700)
  }, [flash])

  useEffect(() => {
    const mascotSize = computeSize()
    sizeRef.current = mascotSize
    setSpot(randomSpot(mascotSize))
  }, [computeSize])

  useEffect(() => {
    lastYRef.current = window.scrollY

    const onFocusIn = (e: FocusEvent) => {
      const next = poseForField(e.target)
      if (next) {
        setRest(next)
        const field = (e.target as HTMLElement).closest?.('input, textarea, select') as HTMLElement | null
        if (field && isWilayaField(field)) {
          // Special case: point directly at the wilaya selector (single mascot only).
          // EN: normal SVG (points right). AR: inverted SVG (points left).
          const rtl = isArabicRef.current
          const mascotSize = sizeRef.current
          const mainSpot = spotForWilaya(field, mascotSize, rtl)
          setRest('point')
          setMoving(true)
          setSpot(mainSpot)
          window.setTimeout(() => setMoving(false), 700)
          return
        }
        // Hop near the focused field side for extra interactivity.
        const rect = (e.target as HTMLElement).getBoundingClientRect?.()
        if (rect) {
          const mascotSize = sizeRef.current
          const preferRight = rect.left < window.innerWidth / 2
          const x = preferRight ? Math.min(window.innerWidth - mascotSize - 12, rect.right + 12) : Math.max(12, rect.left - mascotSize - 12)
          const y = Math.min(Math.max(70, rect.top - mascotSize * 0.25), window.innerHeight - mascotSize - (window.innerWidth < 640 ? 110 : 24))
          setMoving(true)
          setSpot({ x, y })
          window.setTimeout(() => setMoving(false), 700)
        }
      }
    }
    const onFocusOut = (e: FocusEvent) => {
      const fromField = poseForField(e.target)
      if (!fromField) return
      const toField = poseForField(e.relatedTarget)
      if (toField) return
      setRest('idle')
    }
    const onScroll = () => {
      const y = window.scrollY
      const delta = y - lastYRef.current
      lastYRef.current = y
      if (Math.abs(delta) < 10) return
      if (restPoseRef.current !== 'idle') return
      flash(delta > 0 ? 'look-right' : 'look-left', 450)
      // Occasionally drift while scrolling.
      if (Math.abs(delta) > 120 && Math.random() > 0.65) moveToRandom()
    }
    const onPointerMove = (e: PointerEvent) => {
      // Subtle "awareness": peek when pointer passes close.
      if (restPoseRef.current !== 'idle') return
      const size = sizeRef.current
      const cx = spot.x + size / 2
      const cy = spot.y + size / 2
      const dist = Math.hypot(e.clientX - cx, e.clientY - cy)
      if (dist < 140 && Math.random() > 0.985) flash('peek', 700)
    }
    const onResize = () => {
      const mascotSize = computeSize()
      sizeRef.current = mascotSize
      setSpot((s) => ({
        x: Math.min(s.x, Math.max(12, window.innerWidth - mascotSize - 12)),
        y: Math.min(s.y, Math.max(12, window.innerHeight - mascotSize - (window.innerWidth < 640 ? 110 : 24))),
      }))
    }

    const onExternalReaction = (e: Event) => {
      const detail = (e as CustomEvent<{ pose?: FlexyPose; at?: number }>).detail
      if (!detail?.pose) return
      const at = detail.at ?? Date.now()
      if (at === lastReactionAtRef.current) return
      lastReactionAtRef.current = at
      restPoseRef.current = 'idle'
      flash(detail.pose, 1800)
      moveToRandom()
    }

    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('resize', onResize)
    window.addEventListener('flexy:react', onExternalReaction as EventListener)

    flash('wave', 1600)
    wanderRef.current = window.setInterval(() => {
      if (document.hidden) return
      if (restPoseRef.current !== 'idle') return
      const playful = PLAYFUL_POSES[Math.floor(Math.random() * PLAYFUL_POSES.length)]
      moveToRandom(Math.random() > 0.45 ? playful : 'idle')
    }, 5200)

    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('flexy:react', onExternalReaction as EventListener)
      if (wanderRef.current !== null) window.clearInterval(wanderRef.current)
      clearTimer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computeSize])

  useEffect(() => {
    if (!reaction || reaction.at === lastReactionAtRef.current) return
    lastReactionAtRef.current = reaction.at
    restPoseRef.current = 'idle'
    flash(reaction.pose, 1800)
    moveToRandom()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reaction?.at, reaction?.pose])

  const handleClick = () => {
    const playful = PLAYFUL_POSES[Math.floor(Math.random() * PLAYFUL_POSES.length)]
    setPopped(true)
    window.setTimeout(() => setPopped(false), 220)
    flash(playful, 1400)
    moveToRandom()
  }

  const imageClass =
    size === 'large'
      ? 'h-[128px] w-[128px] sm:h-[170px] sm:w-[170px] lg:h-[210px] lg:w-[210px]'
      : 'h-[96px] w-[96px] sm:h-[132px] sm:w-[132px] lg:h-[150px] lg:w-[150px]'

  return (
    <div
      className={`pointer-events-none fixed left-0 top-0 z-40 select-none ${className}`}
      style={{
        transform: `translate3d(${Math.round(spot.x)}px, ${Math.round(spot.y)}px, 0)`,
        transition: moving ? 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)' : 'transform 0ms linear',
      }}
      aria-hidden="true"
    >
      <button
        type="button"
        tabIndex={-1}
        onClick={handleClick}
        className="pointer-events-auto rounded-full bg-transparent p-0 outline-none ring-0"
        aria-label={`${brandName} mascot`}
      >
        <div className={`flexy-mascot-bob ${popped ? 'flexy-mascot-pop' : ''}`} style={{ transform: flip ? 'scaleX(-1)' : undefined }}>
          <img
            src={assets[pose] ?? POSES[pose]}
            alt=""
            width={220}
            height={220}
            draggable={false}
            className={`store-mascot-shadow ${imageClass} bg-transparent [background:transparent]`}
          />
        </div>
      </button>
    </div>
  )
}
