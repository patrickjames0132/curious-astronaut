/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The detail panel's top-right tools (v9.73.0): the pin, a ⋮ menu of the
 * ways out from this paper, and the close. Until then the pin, the
 * "Expand on this graph" row and the full-width "Explore in a thread" button
 * stacked up under the abstract (Patrick: "oof"); here they take one corner.
 *
 * Every tool has its own icon, and every icon plays a short animation when
 * it's clicked: the pin drops in, the references' papers slide in from the
 * left (where the layout puts them), the citers' slide out to the right,
 * and the explore arrow launches. An icon replays by remounting (`key` is
 * the click count), so a second click plays it again.
 *
 * The menu stays open after an expand, so its spinner and then its ✓ are
 * seen where the click was; Explore closes it, after its animation, since
 * it leaves this map.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ExpandHop } from '../api'
import type { ExpansionStatus } from './DetailPanel'
import MarkIcon from '../ui/MarkIcon'
import { usePresence } from '../ui/usePresence'

/** How long Explore's launch plays before it leaves the map. */
const LAUNCH_MS = 320

/** The hops in menu order, with their words. */
const HOPS: { hop: ExpandHop; noun: string; icon: IconKind }[] = [
  { hop: 'references', noun: 'references', icon: 'refs' },
  { hop: 'citations', noun: 'citers', icon: 'citers' },
]

/** Which tool an icon draws. */
type IconKind = 'pin' | 'refs' | 'citers' | 'explore'

/**
 * One tool's icon, drawn in its button's ink.
 *
 * @param props The icon.
 * @param props.kind Which tool.
 * @param props.filled The pin, pinned: drawn solid.
 * @returns The 14px glyph.
 */
function ToolGlyph({ kind, filled = false }: { kind: IconKind; filled?: boolean }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 14 14',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.3,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  if (kind === 'pin')
    return (
      <svg {...common}>
        <path d="M5 1.8h4l-.6 3.6 2.4 2.2H3.2l2.4-2.2z" fill={filled ? 'currentColor' : 'none'} />
        <path d="M7 7.6v4.6" />
      </svg>
    )
  if (kind === 'explore')
    return (
      <svg {...common}>
        <circle cx="4" cy="10" r="2" fill="currentColor" stroke="none" />
        <g className="tool-glyph-move">
          <path d="M6.5 7.5 11.5 2.5" />
          <path d="M7.5 2.5h4v4" />
        </g>
      </svg>
    )
  // The paper on one side, three papers fanned out on the other: its
  // references to the left, its citers to the right.
  const left = kind === 'refs'
  const hub = left ? 11 : 3
  const leaf = left ? 3 : 11
  return (
    <svg {...common}>
      <circle cx={hub} cy="7" r="2" fill="currentColor" stroke="none" />
      <g className="tool-glyph-move">
        {[2.5, 7, 11.5].map((leafY) => (
          <g key={leafY}>
            <path d={`M${hub} 7 L${leaf + (left ? 1.4 : -1.4)} ${leafY}`} />
            <circle cx={leaf} cy={leafY} r="1.3" fill="currentColor" stroke="none" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/**
 * An icon that plays its animation each time its tool is clicked.
 *
 * @param props The icon and its click count.
 * @param props.kind Which tool, and so which animation.
 * @param props.plays How many times it's been clicked: a new count replays it.
 * @param props.children The glyph.
 * @returns The icon.
 */
function PlayingIcon({
  kind,
  plays,
  children,
}: {
  kind: IconKind
  plays: number
  children: ReactNode
}) {
  return (
    <span
      key={plays}
      className={`tool-icon tool-icon-${kind}${plays ? ' play' : ''}`}
      aria-hidden="true"
    >
      {children}
    </span>
  )
}

/** What the panel's tools act on, and with what. */
export interface DetailToolsProps {
  /** The paper is held where it was dragged. */
  isPinned: boolean
  /** Pin or unpin it; absent where pinning means nothing. */
  onTogglePin?: () => void
  /** Close the panel. */
  onClose: () => void
  /** Re-seed on it, in a new thread; absent on the seed. */
  onExplore?: () => void
  /** Run one hop; absent on the seed. */
  onExpand?: (hop: ExpandHop) => void
  /** Undo one hop. */
  onUnexpand?: (hop: ExpandHop) => void
  /** Where each hop stands. */
  expansion?: Partial<Record<ExpandHop, ExpansionStatus>>
}

/**
 * The pin, the ⋮ menu and the close, in the panel's top-right corner.
 *
 * @param props See {@link DetailToolsProps}.
 * @param props.isPinned The paper is held where it was dragged.
 * @param props.onTogglePin Pin or unpin it.
 * @param props.onClose Close the panel.
 * @param props.onExplore Re-seed on it.
 * @param props.onExpand Run one hop.
 * @param props.onUnexpand Undo one hop.
 * @param props.expansion Where each hop stands.
 * @returns The corner's tools.
 */
export default function DetailTools({
  isPinned,
  onTogglePin,
  onClose,
  onExplore,
  onExpand,
  onUnexpand,
  expansion,
}: DetailToolsProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = usePresence(menuOpen)
  const [plays, setPlays] = useState<Partial<Record<IconKind, number>>>({})
  const play = (kind: IconKind) => setPlays((prev) => ({ ...prev, [kind]: (prev[kind] ?? 0) + 1 }))
  const moreRef = useRef<HTMLDivElement>(null)
  const launch = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(launch.current), [])

  // Closes on a press anywhere outside it, or Escape — which stops there, or
  // the graph's own Escape would clear the selection and shut the panel too.
  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !moreRef.current?.contains(event.target))
        setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [menuOpen])

  const hasMenu = !!onExpand || !!onExplore
  const working = HOPS.some(({ hop }) => expansion?.[hop]?.state === 'busy')

  return (
    <div className="detail-tools">
      {onTogglePin && (
        <button
          type="button"
          className={`detail-tool${isPinned ? ' on' : ''}`}
          data-tour="detail-pin"
          aria-label={isPinned ? 'Unpin' : 'Pin'}
          aria-pressed={isPinned}
          title={
            isPinned
              ? 'Unpin: let this paper drift with the layout again'
              : 'Pin: hold this paper where you dragged it, so the layout leaves it there'
          }
          onClick={() => {
            play('pin')
            onTogglePin()
          }}
        >
          <PlayingIcon kind="pin" plays={plays.pin ?? 0}>
            <ToolGlyph kind="pin" filled={isPinned} />
          </PlayingIcon>
        </button>
      )}
      {hasMenu && (
        <div className="detail-more" ref={moreRef} data-tour="detail-more">
          <button
            type="button"
            className={`detail-tool${working ? ' working' : ''}`}
            aria-label="Explore from this paper"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="Expand on this graph, or explore from this paper"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            ⋮
          </button>
          {menu.present && (
            <div
              className={`rail-menu detail-menu${menu.closing ? ' closing' : ''}`}
              role="menu"
              onAnimationEnd={menu.onAnimationEnd}
            >
              {onExpand && (
                <>
                  <div className="detail-menu-head">Expand on this graph</div>
                  {HOPS.map(({ hop, noun, icon }) => {
                    const status = expansion?.[hop]
                    const done = status?.state === 'done'
                    const busy = status?.state === 'busy'
                    const undoable = done && !!onUnexpand
                    return (
                      <button
                        type="button"
                        role="menuitem"
                        key={hop}
                        className={done ? 'done' : undefined}
                        disabled={busy || (done && !undoable)}
                        aria-busy={busy}
                        aria-pressed={done}
                        title={
                          done
                            ? `Take the ${noun} this added off the graph`
                            : hop === 'references'
                              ? 'Add every paper this one cites to the graph, linked to it'
                              : 'Add the papers citing this one to the graph, picked over its whole history the way the seed’s are'
                        }
                        onClick={() => {
                          play(icon)
                          if (done) onUnexpand?.(hop)
                          else onExpand(hop)
                        }}
                      >
                        <PlayingIcon kind={icon} plays={plays[icon] ?? 0}>
                          <ToolGlyph kind={icon} />
                        </PlayingIcon>
                        <span className="detail-menu-label">
                          {done ? `Remove its ${noun}` : `Add its ${noun}`}
                        </span>
                        <span className="detail-menu-mark" aria-hidden="true">
                          {busy ? (
                            <span className="spin" />
                          ) : done ? (
                            <span className={`expand-mark${status.fresh ? ' fresh' : ''}`}>
                              <span className="expand-check">
                                <MarkIcon kind="check" />
                              </span>
                              <span className="expand-undo">
                                <MarkIcon kind="cross" />
                              </span>
                            </span>
                          ) : null}
                        </span>
                      </button>
                    )
                  })}
                </>
              )}
              {onExplore && (
                <>
                  {onExpand && <div className="detail-menu-rule" />}
                  <button
                    type="button"
                    role="menuitem"
                    title="Open a new map with this paper as its seed"
                    onClick={() => {
                      play('explore')
                      window.clearTimeout(launch.current)
                      launch.current = window.setTimeout(() => {
                        setMenuOpen(false)
                        onExplore()
                      }, LAUNCH_MS)
                    }}
                  >
                    <PlayingIcon kind="explore" plays={plays.explore ?? 0}>
                      <ToolGlyph kind="explore" />
                    </PlayingIcon>
                    <span className="detail-menu-label">Explore in a new thread</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <button type="button" className="detail-tool" aria-label="Close" onClick={onClose}>
        ✕
      </button>
    </div>
  )
}
