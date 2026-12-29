/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The selection bar (v8.17.0; its own component since v9.78.0): what can be
 * done with the picked nodes, floating just above the legend's row. Patrick
 * found it "really cluttered" at v9.78.0 (five pills on the legend in a
 * see-through fill, running under the lesson panel), so it ranks its
 * actions: the two it is for, ✓ I know these and ◆ Synthesize, come first;
 * then Rewrite (v9.83.0), Stop, Unpin (v10.37.0, only with a pinned node
 * picked) and Hide (an eye crossed out); Clear is a
 * small ✕, as Esc does. Since v9.83.0 every action is a pill of one size,
 * each in its own ink (Rewrite gold, Stop red, Hide grey): the quieter
 * word-marks read as another font and size beside the pills (Patrick).
 * A pill's count is a badge in its ink (v9.83.0), never in its words: how
 * many it acts on, shown only when that's fewer than the selection (✓ I
 * know these ② of five, three already known), since the bar's own count
 * says the rest.
 *
 * Rewrite writes the picked lessons again, past the cache, as the panel's
 * "Rewrite this lesson" does one, and those never written for the first
 * time (Patrick: a little misleading, but one button for both); `KnowledgeNetwork` starts
 * them a few at a time, and Stop takes back those still waiting too.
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
  /** How many the first action changes: those not yet known, or, when
   *  every one is, them all. */
  knownCount?: number
  /** Check them all off, or take them all back. */
  onKnown?: () => void
  /** Two or more can be synthesized. */
  canSynthesize?: boolean
  /** How many of them go into a synthesis (concepts and syntheses). */
  synthesisCount?: number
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
  /** How many picked lessons Rewrite writes: again if written, for the
   *  first time if not; none already being written. */
  rewriteCount?: number
  /** Write them (again). */
  onRewrite?: () => void
  /** How many of the picked nodes are pinned (0 hides Unpin). */
  unpinCount?: number
  /** Unpin them, and no others (v10.37.0). */
  onUnpin?: () => void
  /** How many can be hidden: everything picked but the paper. */
  hideCount?: number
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
 * @param props.knownCount How many the first action changes.
 * @param props.onKnown Check them off, or take them back.
 * @param props.canSynthesize Two or more can be synthesized.
 * @param props.synthesisCount How many go into a synthesis.
 * @param props.synthesizing A synthesis is being named.
 * @param props.redundantNote Why Synthesize is refused, if it is.
 * @param props.onSynthesize Synthesize them.
 * @param props.synthesisError Why the last synthesis failed.
 * @param props.writingCount How many picked lessons are being written.
 * @param props.onStop Stop those lessons.
 * @param props.rewriteCount How many picked lessons Rewrite writes.
 * @param props.onRewrite Write them (again).
 * @param props.unpinCount How many of them are pinned.
 * @param props.onUnpin Unpin them, and no others.
 * @param props.hideCount How many can be hidden.
 * @param props.onHide Hide them.
 * @param props.onClear Drop the selection.
 * @param props.width The canvas width.
 * @returns The bar.
 */
export default function SelectionBar({
  count,
  hidden,
  allKnown = false,
  knownCount = count,
  onKnown,
  canSynthesize = false,
  synthesisCount = count,
  synthesizing = false,
  redundantNote = null,
  onSynthesize,
  synthesisError = null,
  writingCount = 0,
  onStop,
  rewriteCount = 0,
  onRewrite,
  unpinCount = 0,
  onUnpin,
  hideCount = 0,
  onHide,
  onClear,
  width,
}: SelectionBarProps) {
  const barRef = useRef<HTMLDivElement>(null)
  // Folds to its icons when, laid out in full, it is wider than its row.
  const compact = useFold(
    barRef,
    (bar) => bar.offsetWidth > (bar.parentElement?.clientWidth ?? Infinity),
    [
      width,
      count,
      !!hidden,
      allKnown,
      knownCount,
      canSynthesize,
      synthesisCount,
      hideCount,
      synthesizing,
      synthesisError,
      writingCount,
      rewriteCount,
      unpinCount,
    ],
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
  /**
   * A count badge (v9.83.0): how many an action acts on, shown only when
   * that's fewer than the selection, which the bar's count already says.
   *
   * @param acting How many the action acts on.
   * @returns The badge, or nothing.
   */
  const badge = (acting: number) =>
    acting > 0 && acting < count ? (
      <span className="knowledge-selection-badge" aria-hidden="true">
        {acting}
      </span>
    ) : null
  /**
   * An action's accessible name, with its badge's count when it has one.
   *
   * @param word The action's name.
   * @param acting How many it acts on.
   * @returns The name.
   */
  const named = (word: string, acting: number) =>
    acting > 0 && acting < count ? `${word}, ${acting} of ${count}` : word
  const canHide = hideCount > 0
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
        title={
          allKnown
            ? 'Take them all back to not known'
            : knownCount < count
              ? `Check off the ${knownCount} not known yet`
              : 'Check them all off'
        }
        aria-label={named(knownLabel, knownCount)}
      >
        {compact ? (allKnown ? '↺' : '✓') : knownLabel}
        {badge(knownCount)}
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
            aria-label={named('◆ Synthesize', synthesisCount)}
            title={
              redundantNote ??
              'Synthesize: add a synthesis to the course, how these concepts (or syntheses) come together, taught just before what they build up to'
            }
          >
            {compact ? '◆' : '◆ Synthesize'}
            {badge(synthesisCount)}
          </button>
        ))}
      {synthesisError && (
        <span className="lesson-error" title={synthesisError}>
          {compact ? '!' : synthesisError}
        </span>
      )}
      {rewriteCount > 0 && (
        <button
          type="button"
          className="knowledge-selection-mark rewrite"
          onClick={onRewrite}
          aria-label={named('Rewrite', rewriteCount)}
          title={`Write ${rewriteCount === 1 ? 'the selected lesson' : `the ${rewriteCount} selected lessons`} from scratch, a few at a time: again if written, for the first time if not. Stop takes back any not yet started`}
        >
          <MenuIcon name="rewrite" />
          {!compact && 'Rewrite'}
          {badge(rewriteCount)}
        </button>
      )}
      {writingCount > 0 && (
        <button
          type="button"
          className="knowledge-selection-mark stop"
          onClick={onStop}
          aria-label={named('Stop', writingCount)}
          title={`Stop writing ${writingCount === 1 ? 'the selected lesson' : `the ${writingCount} selected lessons`}. Nothing of them is kept; open one to write it again`}
        >
          <span className="stop-glyph" aria-hidden="true" />
          {!compact && 'Stop'}
          {badge(writingCount)}
        </button>
      )}
      {unpinCount > 0 && (
        <button
          type="button"
          className="knowledge-selection-mark unpin"
          onClick={onUnpin}
          aria-label={named('Unpin', unpinCount)}
          title="Unpin these, so the layout can move them again. Other pinned nodes stay where you put them"
        >
          <MenuIcon name="unpin" />
          {!compact && 'Unpin'}
          {badge(unpinCount)}
        </button>
      )}
      {hidden ? (
        <button
          type="button"
          className="knowledge-selection-mark hide"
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
          className="knowledge-selection-mark hide"
          onClick={onHide}
          disabled={!canHide}
          aria-label={named('Hide', hideCount)}
          title={
            canHide
              ? 'Hide these (Delete key), with what only they need and any synthesis left short. Unhide, here, brings them back'
              : 'The paper can’t be hidden'
          }
        >
          <MenuIcon name="hide" />
          {!compact && 'Hide'}
          {badge(hideCount)}
        </button>
      )}
      {clear}
    </div>
  )
}
