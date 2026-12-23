/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Criticisms card's briefing (v9.98.0): the state of the critique in
 * Nova's lecture voice, what the field objects to most, what has been
 * addressed and at what cost, what stands open. It took the place of the
 * lane chart (Patrick, 2026-12-22). Frontier's briefing panel, in the card's
 * orange: one line until opened, written on the reader's word ("Write
 * briefing", one model call, kept with the card on the server), never on
 * its own, and streamed, the summary filling in as it's written. It cites
 * criticisms, not papers: each `[n]` is a button that opens that criticism
 * in full. The panel itself is the shared `ui/BriefingPanel` (v9.104.0,
 * with Frontier's), which also fixed leaving mid-write and coming back
 * showing the old briefing with no sign it was writing; this is what's the
 * Criticisms card's.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  fetchCriticismsBriefing,
  peekCriticismsBriefing,
  type CriticisedPaper,
  type Criticism,
  type CriticismsBriefing,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import BriefingPanel, { CiteButton, CitePending, forgetBriefingPanels } from '../ui/BriefingPanel'

/** The Criticisms briefings' key prefix in the shared panel's stores. */
const PREFIX = 'criticisms|'

/** Forget every Criticisms briefing (the tests' isolation). */
export function forgetCriticismsBriefings() {
  forgetBriefingPanels(PREFIX)
}

/**
 * A card's key: its paper and its criticisms, so Gather again's new card
 * never shows the old card's briefing (the server keys it the same way).
 *
 * @param paper The card's paper.
 * @param criticisms Its criticisms.
 * @returns The key.
 */
function keyOf(paper: CriticisedPaper, criticisms: Criticism[]): string {
  return (
    PREFIX + [paper.id, ...criticisms.map((item) => `${item.name}:${item.ways.length}`)].join('|')
  )
}

/**
 * Render the briefing panel for a card.
 *
 * @param props Component props.
 * @param props.paper The card's paper.
 * @param props.criticisms Its criticisms, which the briefing cites.
 * @param props.onOpen Open a criticism in full, by number.
 * @returns The panel.
 */
export default function Briefing({
  paper,
  criticisms,
  onOpen,
}: {
  paper: CriticisedPaper
  criticisms: Criticism[]
  onOpen: (number: number) => void
}) {
  const ready = useFeatureReady('briefing')
  const key = keyOf(paper, criticisms)
  return (
    <BriefingPanel<CriticismsBriefing>
      source={{
        key,
        // The card home's spinner, under the Criticisms card's prefix.
        busyKey: `reviews:${paper.id}:briefing`,
        write: (fresh, onSummary, signal) =>
          fetchCriticismsBriefing(paper, fresh, onSummary, signal),
        peek: (signal) => peekCriticismsBriefing(paper, signal),
      }}
      ready={ready}
      tour="criticisms-briefing"
      className="criticisms-briefing"
      // Open unfolded: it's what the card leads with.
      defaultOpen
      meta={(briefing) =>
        briefing
          ? `from ${briefing.read} ${briefing.read === 1 ? 'criticism' : 'criticisms'}`
          : 'Where the critique stands: what’s been addressed, and what’s still open, by Nova'
      }
      writeTitle="Have Nova sum up where the critique stands (one model call, kept with the card)"
      againTitle="Write it again from these criticisms (a model call)"
      emptyText="Nothing to brief on this card."
      renderCite={(number) => {
        const criticism = criticisms[number - 1]
        if (!criticism) return <CitePending number={number} />
        return (
          <CiteButton
            number={number}
            title={`${number}. ${criticism.name}: open it in full`}
            onClick={() => onOpen(number)}
          />
        )
      }}
    />
  )
}
