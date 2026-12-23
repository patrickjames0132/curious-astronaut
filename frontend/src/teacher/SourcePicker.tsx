/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The 📚 Sources filter (the Library filter until v10.7.0): which of the
 * exploration's sources an assistant's answers may search. A labelled chip
 * under the landing chat's bar, a round icon inside the docked assistants'
 * bars (v8.28.0). `ScopePicker` with the sources' wording, shared by both
 * assistants since v8.25.0; the choice lives in `useSourceScope`. It shows
 * at one source: "use it or don't" is a choice too.
 *
 * **With none in the exploration, a ＋ Sources chip stands in its place**
 * (v10.7.0, Patrick): it opens the Library modal picking for the
 * exploration (`requestLibrary`), the way in for a New Exploration, which
 * has no row in the rail, so no Sources ＋, until something saves it.
 * Without the `sources` extra there is neither.
 *
 * It animates in and out with the library, in two beats. Uploading the first
 * source first opens the chip's slot, so its neighbours glide aside rather
 * than jump, and then the chip slowly rises and fades into it from nothing.
 * Deleting the last one sinks and fades it out, then closes the slot. The slot is the `Fold` trick turned on its side: a one-column grid whose
 * track grows from `0fr` (`.source-presence` in teacher.css). The exit runs
 * through `ui/usePresence`, and during it the chip keeps showing the sources
 * it last had, so its badge doesn't flash a "0" on the way out. The entrance
 * plays only for a library that this picker saw loaded *and empty* first. A
 * library that arrives with the page, or a picker remounted between the
 * landing row and the docked bar, just appears.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { requestLibrary } from '../library/sourceRequest'
import { useExtraReady } from '../setup/readiness'
import ScopePicker from './ScopePicker'
import type { useSourceScope } from './useSourceScope'
import { usePresence } from '../ui/usePresence'

/** Longer than the entrance (the chip's 600ms fade, 280ms in), so it only
 *  catches misses. */
const ENTRANCE_FALLBACK_MS = 1200

/** Longer than the exit (slot closing 300ms in, for 340ms), which outlasts
 *  `usePresence`'s default 600ms. */
const EXIT_FALLBACK_MS = 1000

/**
 * Render the picker.
 *
 * @param props Component props.
 * @param props.scope The assistant's `useSourceScope`.
 * @param props.open Whether its popover is open.
 * @param props.onOpenChange Open or close it.
 * @param props.dataTour The tour's anchor, on the Citation Graph's alone.
 * @returns The picker, or the ＋ Sources chip with no sources here (once
 *   the picker's exit has played).
 */
export default function SourcePicker({
  scope,
  open,
  onOpenChange,
  dataTour,
}: {
  scope: ReturnType<typeof useSourceScope>
  open: boolean
  onOpenChange: (open: boolean) => void
  dataTour?: string
}) {
  const hasSources = scope.items.length > 0
  const presence = usePresence(hasSources, EXIT_FALLBACK_MS)
  const libraryReady = useExtraReady('sources')
  // Armed when this picker has seen the library loaded and empty, so the
  // next first source is an arrival worth animating. `opening` carries that
  // arrival until the entrance ends.
  const [armed, setArmed] = useState(false)
  const [opening, setOpening] = useState(false)
  if (!hasSources && scope.loaded && !armed) setArmed(true)
  if (hasSources && armed) {
    setArmed(false)
    setOpening(true)
  }
  // The same guard `usePresence` keeps for exits: an entrance whose
  // `animationend` never comes (reduced motion, jsdom) still ends, so the
  // chip is never left clipped mid-slide.
  useEffect(() => {
    if (!opening) return
    const timer = window.setTimeout(() => setOpening(false), ENTRANCE_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [opening])
  // The last non-empty library, for the exit to keep drawing.
  const lastShown = useRef({ items: scope.items, checkedIds: scope.checkedIds })
  if (hasSources) lastShown.current = { items: scope.items, checkedIds: scope.checkedIds }
  if (!presence.present)
    return libraryReady && scope.loaded ? (
      <div className="scope-wrap">
        <button
          type="button"
          className="scope-btn scope-add"
          data-tour={dataTour}
          onClick={() => requestLibrary(true)}
          title="Add sources to this exploration: a book, PDF or web page from your library, or a new one. Nova searches only the sources an exploration holds."
        >
          <span className="scope-btn-icon">＋</span>
          <span className="scope-btn-label">Sources</span>
        </button>
      </div>
    ) : null
  const shown = presence.closing ? lastShown.current : scope
  const motion = presence.closing ? ' closing' : opening ? ' opening' : ''
  return (
    <div
      className={`source-presence${motion}`}
      // Rise, fade and slot all bubble here; act only on the last of each
      // motion (teacher.css): the chip's fade ends the entrance, the slot
      // closing ends the exit, and only the latter is the wrapper's own.
      onAnimationEnd={(event) => {
        if (event.animationName === 'source-fade') setOpening(false)
        if (event.animationName === 'source-slot-close') presence.onAnimationEnd(event)
      }}
    >
      <div className="source-presence-inner">
        <ScopePicker
          items={shown.items}
          checkedIds={shown.checkedIds}
          dataTour={dataTour}
          open={open && !presence.closing}
          onOpenChange={onOpenChange}
          onToggle={scope.toggle}
          onSelectAll={scope.selectAll}
          onDeselectAll={scope.deselectAll}
          labels={{
            icon: '📚',
            name: 'Sources',
            unit: 'source',
            heading: 'Search in',
            allHint: 'All of this exploration’s sources are searched.',
            someHint: 'Only the checked sources are searched.',
            noneHint: "No sources selected — Nova won't search any.",
            buttonTitle:
              'choose which of this exploration’s books, PDFs and pages Nova may search (add more from its Sources ＋)',
          }}
        />
      </div>
    </div>
  )
}
