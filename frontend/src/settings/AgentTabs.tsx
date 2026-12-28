/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Agent Settings' tabs, one per agent, on a single row that scrolls sideways
 * (v10.29.0, Patrick: scrollable, not stacked). An end with more tabs past it
 * fades out, the selected tab is kept clear of both fades, and an ordinary
 * mouse wheel moves the row, since not every mouse can scroll sideways.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** Room, in px, kept between the selected tab and the row's ends: the width
 *  of the fade in `settings.css`, plus a little. */
const EDGE_ROOM = 40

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

  return (
    <div className="settings-agent-tabs-band">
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
    </div>
  )
}
