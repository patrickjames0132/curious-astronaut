/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The pill in the ↑'s place: back to the tool this one was opened from, back
 * to Skylab, or back to the top of the page. Holding Shift turns it into the
 * ↑, straight up to the thread's cards (Patrick, 2026-12-31): it took going
 * back first, then that tool's own ↑. Shift and not Ctrl, which on a Mac
 * makes a click a right-click. It keeps its size as the ↑, so the pointer
 * over its edge is still over it.
 *
 * A line under it on hover, **shift + click to return home**, is
 * how a reader finds that out without the tour. It always shows (Patrick,
 * 2027-01-01): it first went for good after one use, which is easily
 * forgotten.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useId, type ReactNode } from 'react'
import type { ThreadRecord } from '../store/explorations'
import { backLabel, useToolNav } from './toolNav'
import UpGlyph from './UpGlyph'
import { useShiftHeld } from './useShiftHeld'

/**
 * The pill.
 *
 * @param props Component props.
 * @param props.thread The thread on screen, whose cards Shift goes up to.
 * @param props.label Its words.
 * @param props.title Its tooltip.
 * @param props.icon Its icon.
 * @param props.className Classes beside `tool-return`.
 * @param props.returnTo The tool it goes back to, for the tour.
 * @param props.onBack A plain click.
 * @param props.onCards Anything to do as Shift goes up to the cards.
 * @returns The button.
 */
export default function BackPill({
  thread,
  label,
  title,
  icon,
  className,
  returnTo,
  onBack,
  onCards,
}: {
  thread: Pick<ThreadRecord, 'identity' | 'title'>
  label: string
  title: string
  icon: ReactNode
  className?: string
  returnTo?: string
  onBack: () => void
  onCards?: () => void
}) {
  const openTool = useToolNav()
  const up = useShiftHeld()
  const hintId = useId()
  return (
    <button
      type="button"
      className={`tool-return${className ? ` ${className}` : ''}${up ? ' is-up' : ''}`}
      data-tour={returnTo ? 'tool-return' : undefined}
      data-return={returnTo}
      // Shift-click would stretch a text selection to here.
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault()
      }}
      onClick={(event) => {
        if (!event.shiftKey) {
          onBack()
          return
        }
        onCards?.()
        openTool('cards')
      }}
      title={up ? `Up to the cards for ${thread.title}` : title}
      aria-describedby={up ? undefined : hintId}
      aria-label={up ? backLabel(thread) : label}
    >
      {icon}
      <span className="tool-return-label">{label}</span>
      {up && (
        <span className="tool-return-up">
          <UpGlyph />
        </span>
      )}
      <span className="tool-return-hint" id={hintId}>
        <kbd>shift</kbd> + click to return home
      </span>
    </button>
  )
}
