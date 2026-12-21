/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Three dots that pulse in turn, after a word saying what's under way
 * ("Gathering…", "Writing…"). Each keeps its place while it fades, so the
 * word beside them never shifts. Born in the Citation Graph's controls
 * (v9.73.0); shared since v9.93.0, when Frontier's briefing wanted the same
 * "Writing…" (Patrick).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import './workingDots.css'

/**
 * The animated ellipsis.
 *
 * @returns The dots; screen readers hear a plain "…".
 */
export default function WorkingDots() {
  return (
    <span className="working-dots" aria-label="…">
      <i aria-hidden="true">.</i>
      <i aria-hidden="true">.</i>
      <i aria-hidden="true">.</i>
    </span>
  )
}
