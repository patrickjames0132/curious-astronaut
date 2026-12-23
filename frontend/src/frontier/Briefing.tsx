/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's briefing (stage 3, v9.95.0): the window's papers
 * summarized in Nova's lecture voice and grouped into a few labelled themes,
 * every claim cited. A panel over the table, folded to one line until
 * opened (the caret at the bar's far end); written on the reader's word
 * ("Write briefing", one model call per window, kept for a day on the
 * server), never on its own, and **streamed**: the summary fills in as it's
 * written (Patrick, 2026-12-21), its numbers turning into buttons once the
 * whole arrives. Each citation is a numbered button that opens its paper;
 * each theme a chip that narrows the table to its papers, so the themes
 * double as filters. The panel itself is the shared `ui/BriefingPanel`
 * (v9.104.0, with the Criticisms card's); this is what's Frontier's.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  fetchFrontierBriefing,
  peekFrontierBriefing,
  type FrontierBriefing,
  type FrontierPaper,
  type FrontierQuery,
  type FrontierTheme,
} from '../api'
import { useFeatureReady } from '../setup/readiness'
import BriefingPanel, { CiteButton, forgetBriefingPanels } from '../ui/BriefingPanel'

/** Frontier's briefings' key prefix in the shared panel's stores. */
const PREFIX = 'frontier|'

/** Forget every Frontier briefing (the tests' isolation). */
export function forgetBriefings() {
  forgetBriefingPanels(PREFIX)
}

/**
 * A window's key: what makes one briefing differ from another.
 *
 * @param query The window.
 * @returns The key.
 */
function keyOf(query: FrontierQuery): string {
  return (
    PREFIX +
    [query.provider, query.paper.id, query.since, query.until, query.related_from].join('|')
  )
}

/**
 * Render the briefing panel for the card's window.
 *
 * @param props Component props.
 * @param props.query The window it's for.
 * @param props.papers The card's rows, which the briefing cites.
 * @param props.theme The theme the table is narrowed to, by label, if any.
 * @param props.onTheme Narrow the table to a theme, or clear it with null.
 * @param props.onOpen Open a paper as its own thread.
 * @returns The panel.
 */
export default function Briefing({
  query,
  papers,
  theme,
  onTheme,
  onOpen,
}: {
  query: FrontierQuery
  papers: FrontierPaper[]
  theme: string | null
  onTheme: (theme: FrontierTheme | null) => void
  onOpen: (paper: FrontierPaper) => void
}) {
  const ready = useFeatureReady('briefing')
  const key = keyOf(query)
  const byId = new Map(papers.map((paper) => [paper.id, paper]))
  return (
    <BriefingPanel<FrontierBriefing>
      source={{
        key,
        // Registered with the card home's spinner and the tab's, by the
        // paper id Frontier's look uses (`tools/busy`).
        busyKey: `frontier:${query.paper.id}:briefing:${key}`,
        write: (fresh, onSummary, signal) => fetchFrontierBriefing(query, fresh, onSummary, signal),
        peek: (signal) => peekFrontierBriefing(query, signal),
      }}
      ready={ready}
      tour="frontier-briefing"
      className="frontier-briefing"
      defaultOpen={false}
      meta={(briefing) => {
        if (!briefing)
          return 'A short summary of these papers and the directions they took, by Nova'
        const themes = briefing.themes.length
        return [
          `${themes} ${themes === 1 ? 'theme' : 'themes'}`,
          briefing.read < briefing.total
            ? `from ${briefing.read.toLocaleString()} of ${briefing.total.toLocaleString()} papers`
            : `from ${briefing.read.toLocaleString()} ${briefing.read === 1 ? 'paper' : 'papers'}`,
        ].join(' · ')
      }}
      writeTitle="Have Nova summarize this window and group its papers into themes (one model call, kept for the day)"
      againTitle="Write it again from these papers (a model call)"
      emptyText="Nothing to brief in this window."
      renderCite={(number, briefing) => {
        const paper = byId.get(briefing.sources[String(number)] ?? '')
        if (!paper) return null
        return (
          <CiteButton
            number={number}
            title={`${paper.title}: open it as its own thread`}
            onClick={() => onOpen(paper)}
          />
        )
      }}
      extra={(briefing) =>
        briefing.themes.length > 0 && (
          <div className="frontier-themes" role="group" aria-label="Themes">
            {briefing.themes.map((item) => (
              <button
                key={item.label}
                type="button"
                className="frontier-chip frontier-theme"
                aria-pressed={theme === item.label}
                onClick={() => onTheme(theme === item.label ? null : item)}
                title={`${item.summary} Click to show only its papers.`}
              >
                {item.label}
                <span className="frontier-theme-count">{item.paper_ids.length}</span>
              </button>
            ))}
          </div>
        )
      }
    />
  )
}
