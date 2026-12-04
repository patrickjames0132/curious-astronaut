/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A change Nova proposed, shown where it would go (v9.21.0): the lines it
 * removes in red, the lines it adds in green, long runs it leaves alone
 * folded to a few lines either side, and **Accept** / **Reject**. A cell
 * shows it in place of its editor, a new cell as a green cell of its own,
 * a note in place of the note (`proposals`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { lineDiff, type DiffLine } from './notebook/diff'
import { accept, reject, type Proposal } from './proposals'

/** Unchanged lines kept either side of a change; longer runs fold. */
export const CONTEXT_LINES = 3

/** A diff line, or a fold standing for unchanged lines left out. */
export type ShownLine = DiffLine | { kind: 'fold'; count: number }

/**
 * A diff with each long run of unchanged lines folded, keeping a few lines
 * of context either side of every change.
 *
 * @param lines The whole diff.
 * @param context Unchanged lines kept either side of a change.
 * @returns The lines to show.
 */
export function folded(lines: DiffLine[], context = CONTEXT_LINES): ShownLine[] {
  const near = lines.map((_line, index) =>
    lines
      .slice(Math.max(0, index - context), index + context + 1)
      .some((other) => other.kind !== 'same'),
  )
  const shown: ShownLine[] = []
  let skipped = 0
  lines.forEach((line, index) => {
    if (line.kind !== 'same' || near[index]) {
      if (skipped) shown.push({ kind: 'fold', count: skipped })
      skipped = 0
      shown.push(line)
    } else skipped++
  })
  if (skipped) shown.push({ kind: 'fold', count: skipped })
  return shown
}

/**
 * One proposal, inline.
 *
 * @param props Component props.
 * @param props.proposal The proposal.
 * @param props.before The text now ('' for a new cell).
 * @param props.after The text it proposes.
 * @param props.title What it is: "Nova suggests a change to this cell".
 * @param props.acceptable Whether Accept can act (the file is on screen).
 * @param props.inCell Lay the lines out as a cell's content (a new cell): the
 *   header across the whole box, the lines in an inner box past the cells'
 *   gutter, as a cell's code sits (Patrick).
 * @returns The diff and its buttons.
 */
export default function ProposalView({
  proposal,
  before,
  after,
  title,
  acceptable = true,
  inCell = false,
}: {
  proposal: Proposal
  before: string
  after: string
  title: string
  acceptable?: boolean
  inCell?: boolean
}) {
  const diff = lineDiff(before, after).filter((line) => before !== '' || line.kind !== 'removed')
  const lines = (
    <pre className="proposal-lines">
      {folded(diff).map((line, index) =>
        // Each line a row: its + or − in the margin, its text in a column of
        // its own, so a wrapped line keeps its indent and copying the code
        // leaves the marks behind (Patrick: the marks in the margin).
        line.kind === 'fold' ? (
          <span key={index} className="proposal-row proposal-fold">
            <span className="proposal-mark" aria-hidden="true" />
            <span className="proposal-text">
              {`⋯ ${line.count} unchanged line${line.count > 1 ? 's' : ''}\n`}
            </span>
          </span>
        ) : (
          <span key={index} className={`proposal-row proposal-${line.kind}`}>
            <span className="proposal-mark" aria-hidden="true">
              {line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''}
            </span>
            <span className="proposal-text">
              {line.text}
              {'\n'}
            </span>
          </span>
        ),
      )}
    </pre>
  )
  return (
    <div
      className="proposal"
      role="group"
      aria-label={title}
      data-proposal={proposal.id}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="proposal-head">
        <span className="proposal-title">{title}</span>
        <span className="proposal-actions">
          <button
            type="button"
            className="proposal-accept"
            onClick={() => accept(proposal.id)}
            disabled={!acceptable}
            title="Make this change"
          >
            Accept
          </button>
          <button
            type="button"
            className="proposal-reject"
            onClick={() => reject(proposal.id)}
            title="Leave it as it is"
          >
            Reject
          </button>
        </span>
      </div>
      {inCell ? <div className="proposal-cell">{lines}</div> : lines}
    </div>
  )
}
