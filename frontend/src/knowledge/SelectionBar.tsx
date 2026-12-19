/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The selection bar (v8.17.0; its own component since v9.78.0): what can be
 * done with the picked nodes, floating just above the legend's row. Patrick
 * found it "really cluttered" at v9.78.0 (five pills on the legend in a
 * see-through fill, running under the lesson panel), so it ranks its
 * actions: the two it is for, ✓ I know these and ◆ Synthesize, are pills;
 * Stop and Hide (an eye crossed out) are quiet marks; Clear is a small ✕,
 * as Esc does.
 *
 * Hide keeps the bar, whole (v9.78.0, Patrick): the selection stays, now
 * "3 hidden", and Hide becomes **Unhide** (the eye open). Everything else
 * still works on the hidden picks, behind the scenes (`KnowledgeNetwork`'s
 * `changeHidden`), and Unhide brings them back with it all, the bar still
 * up. It ends only with Esc (or ✕) or a click on another node.
 *
 * When it doesn't fit the canvas it folds to its icons, each named in its
 * tooltip and its accessible name, measured by `useFold` rather than at a
 * breakpoint. Folded and still too wide, it wraps rather than clip.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useRef } from 'react'
import { MenuIcon } from './KnowledgePanel'
import { useFold } from './useFold'

/** What the bar offers, and the calls behind it. */
export interface SelectionBarProps {
  /** How many nodes are picked (or were hidden). */
  count: number
  /** The picked nodes are hidden (v9.78.0): how many more went with them,
   *  and how to put them back. Hide becomes Unhide; the rest stays. */
  hidden?: { extra: number; onUnhide: () => void }
  /** Every picked node is known already: the first action takes them back. */
  allKnown?: boolean
  /** Check them all off, or take them all back. */
  onKnown?: () => void
  /** Two or more can be synthesized. */
  canSynthesize?: boolean
  /** A synthesis is being named. */
  synthesizing?: boolean
  /** Why Synthesize is refused (a pick inside another), if it is. */
  redundantNote?: string | null
  /** Synthesize them. */
  onSynthesize?: () => void
  /** Why the last synthesis failed, if it did. */
  synthesisError?: string | null
  /** How many picked lessons are being written. */
  writingCount?: number
  /** Stop those lessons. */
  onStop?: () => void
  /** Anything picked but the paper, which can't be hidden. */
  canHide?: boolean
  /** Hide them. */
  onHide?: () => void
  /** Drop the selection. */
  onClear: () => void
  /** The canvas width, so a resize measures again. */
  width: number
}

/**
 * Render the selection bar.
 *
 * @param props Component props.
 * @param props.count How many nodes are picked.
 * @param props.hidden The picked nodes are hidden: Hide becomes Unhide.
 * @param props.allKnown Every picked node is known already.
 * @param props.onKnown Check them off, or take them back.
 * @param props.canSynthesize Two or more can be synthesized.
 * @param props.synthesizing A synthesis is being named.
 * @param props.redundantNote Why Synthesize is refused, if it is.
 * @param props.onSynthesize Synthesize them.
 * @param props.synthesisError Why the last synthesis failed.
 * @param props.writingCount How many picked lessons are being written.
 * @param props.onStop Stop those lessons.
 * @param props.canHide Anything picked but the paper.
 * @param props.onHide Hide them.
 * @param props.onClear Drop the selection.
 * @param props.width The canvas width.
 * @returns The bar.
 */
export default function SelectionBar({
  count,
  hidden,
  allKnown = false,
  onKnown,
  canSynthesize = false,
  synthesizing = false,
  redundantNote = null,
  onSynthesize,
  synthesisError = null,
  writingCount = 0,
  onStop,
  canHide = false,
  onHide,
  onClear,
  width,
}: SelectionBarProps) {
  const barRef = useRef<HTMLDivElement>(null)
  // Folds to its icons when, laid out in full, it is wider than its row.
  const compact = useFold(
    barRef,
    (bar) => bar.offsetWidth > (bar.parentElement?.clientWidth ?? Infinity),
    [width, count, !!hidden, allKnown, canSynthesize, synthesizing, synthesisError, writingCount],
  )

  const clear = (
    <button
      type="button"
      className="link-btn knowledge-selection-clear"
      onClick={onClear}
      title="Clear the selection (Esc)"
      aria-label="Clear the selection"
    >
      ✕
    </button>
  )
  const knownLabel = allKnown ? 'Not known' : '✓ I know these'
  const stopLabel = `Stop${writingCount > 1 ? ` ${writingCount}` : ''}`
  return (
    <div
      ref={barRef}
      className={`knowledge-selection${compact ? ' compact' : ''}`}
      role="toolbar"
      aria-label="Selected items"
    >
      <span
        className="knowledge-selection-count"
        title={
          hidden
            ? `${count} hidden${hidden.extra > 0 ? `, and ${hidden.extra} more with them` : ''}`
            : compact
              ? `${count} selected`
              : undefined
        }
      >
        {compact ? count : `${count} ${hidden ? 'hidden' : 'selected'}`}
      </span>
      <button
        type="button"
        className="knowledge-selection-mark"
        onClick={onKnown}
        title={compact ? knownLabel.replace('✓ ', '') : undefined}
        aria-label={knownLabel}
      >
        {compact ? (allKnown ? '↺' : '✓') : knownLabel}
      </button>
      {canSynthesize &&
        (synthesizing ? (
          <span className="lesson-status" title="Synthesizing…">
            <span className="spin" />
            {!compact && 'Synthesizing…'}
          </span>
        ) : (
          <button
            type="button"
            className="knowledge-selection-mark synthesis"
            onClick={onSynthesize}
            disabled={!!redundantNote}
            aria-label="◆ Synthesize"
            title={
              redundantNote ??
              'Synthesize: add a synthesis to the course, how these concepts (or syntheses) come together, taught just before what they build up to'
            }
          >
            {compact ? '◆' : '◆ Synthesize'}
          </button>
        ))}
      {synthesisError && (
        <span className="lesson-error" title={synthesisError}>
          {compact ? '!' : synthesisError}
        </span>
      )}
      {writingCount > 0 && (
        <button
          type="button"
          className="link-btn knowledge-selection-quiet"
          onClick={onStop}
          aria-label={stopLabel}
          title={`Stop writing ${writingCount === 1 ? 'the selected lesson' : `the ${writingCount} selected lessons`}. Nothing of them is kept; open one to write it again`}
        >
          <span className="stop-glyph" aria-hidden="true" />
          {!compact && stopLabel}
        </button>
      )}
      {hidden ? (
        <button
          type="button"
          className="link-btn knowledge-selection-quiet"
          onClick={hidden.onUnhide}
          aria-label="Unhide"
          title="Bring them back, with whatever was done to them while hidden (or double-click what needed them)"
        >
          <MenuIcon name="unhide" />
          {!compact && 'Unhide'}
        </button>
      ) : (
        <button
          type="button"
          className="link-btn knowledge-selection-quiet"
          onClick={onHide}
          disabled={!canHide}
          aria-label="Hide"
          title={
            canHide
              ? 'Hide these (Delete key), with what only they need and any synthesis left short. Unhide, here, brings them back'
              : 'The paper can’t be hidden'
          }
        >
          <MenuIcon name="hide" />
          {!compact && 'Hide'}
        </button>
      )}
      {clear}
    </div>
  )
}
