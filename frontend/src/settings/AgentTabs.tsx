/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Agent Settings' tabs, one per agent, on a single row that scrolls sideways
 * (v10.29.0, Patrick: scrollable, not stacked). An end with more tabs past it
 * fades out under an arrow that moves the row that way (v10.39.0, Patrick:
 * not everyone can scroll), the selected tab is kept clear of both, and an
 * ordinary mouse wheel moves the row, since not every mouse can scroll
 * sideways.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Room, in px, kept between the selected tab and the row's ends: the width
 *  of the fade in `settings.css`, plus a little. */
const EDGE_ROOM = 50

/** How much of the row's width one press of an arrow moves it: the last tabs
 *  in sight stay in sight, to keep the reader's place. */
const PAGE = 0.7

/**
 * The id of one agent's tab, which its panel is labelled by.
 *
 * @param idBase The modal's own id prefix.
 * @param name The agent's name.
 * @returns The element id.
 */
export function agentTabId(idBase: string, name: string | undefined): string {
  return `${idBase}-tab-${name?.replaceAll(' ', '-')}`
}

/**
 * The row of agent tabs.
 *
 * @param props Component props.
 * @param props.names The agents, in order.
 * @param props.selected The one whose settings show.
 * @param props.idBase The modal's own id prefix, for the tab and panel ids.
 * @param props.onSelect Show another agent's settings.
 * @returns The tab list.
 */
export default function AgentTabs({
  names,
  selected,
  idBase,
  onSelect,
}: {
  names: string[]
  selected: string | undefined
  idBase: string
  onSelect: (name: string) => void
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })

  /** Note which ends have tabs past them. */
  const measure = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const left = row.scrollLeft > 1
    const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 1
    setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useLayoutEffect(() => {
    measure()
    const row = rowRef.current
    if (!row || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [measure])

  // Only the row moves: `scrollIntoView` could scroll the modal as well.
  useLayoutEffect(() => {
    const row = rowRef.current
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!row || !tab) return
    const rowBox = row.getBoundingClientRect()
    const tabBox = tab.getBoundingClientRect()
    const pastLeft = tabBox.left - (rowBox.left + EDGE_ROOM)
    const pastRight = tabBox.right - (rowBox.right - EDGE_ROOM)
    if (pastLeft < 0) row.scrollLeft += pastLeft
    else if (pastRight > 0) row.scrollLeft += pastRight
  }, [selected])

  // By hand, because React's wheel listeners are passive and can't stop the
  // page behind from taking the wheel too.
  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (event.ctrlKey || row.scrollWidth <= row.clientWidth) return
      event.preventDefault()
      // A wheel can report lines rather than pixels (Firefox).
      const step = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
      row.scrollBy({ left: event.deltaY * step, behavior: 'instant' })
    }
    row.addEventListener('wheel', onWheel, { passive: false })
    return () => row.removeEventListener('wheel', onWheel)
  }, [])

  /**
   * An end's arrow: there only while tabs are past that end. Out of the tab
   * order, since the arrow keys already walk the tabs.
   *
   * @param side Which end.
   * @returns The button.
   */
  const arrow = (side: 'left' | 'right') => (
    <button
      type="button"
      className={`settings-agent-tabs-arrow ${side}${more[side] ? ' shown' : ''}`}
      tabIndex={-1}
      disabled={!more[side]}
      aria-label={side === 'left' ? 'Earlier agents' : 'More agents'}
      title={side === 'left' ? 'Earlier agents' : 'More agents'}
      onClick={() => {
        const row = rowRef.current
        // The row's own `scroll-behavior` glides it, or not, under reduced motion.
        row?.scrollBy({ left: row.clientWidth * PAGE * (side === 'left' ? -1 : 1) })
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={side === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
      </svg>
    </button>
  )

  return (
    <div className="settings-agent-tabs-band">
      {arrow('left')}
      <div
        ref={rowRef}
        className={`settings-agent-tabs${more.left ? ' more-left' : ''}${more.right ? ' more-right' : ''}`}
        role="tablist"
        aria-label="Agents"
        onScroll={measure}
      >
        {names.map((name, index) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={agentTabId(idBase, name)}
            aria-selected={name === selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={name === selected ? 0 : -1}
            onClick={() => onSelect(name)}
            onKeyDown={(event) => {
              let nextIndex = index
              if (event.key === 'ArrowRight') nextIndex = (index + 1) % names.length
              else if (event.key === 'ArrowLeft')
                nextIndex = (index + names.length - 1) % names.length
              else if (event.key === 'Home') nextIndex = 0
              else if (event.key === 'End') nextIndex = names.length - 1
              else return
              event.preventDefault()
              onSelect(names[nextIndex])
              const tabs = rowRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
              tabs?.[nextIndex].focus({ preventScroll: true })
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {arrow('right')}
    </div>
  )
}
