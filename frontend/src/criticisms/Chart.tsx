/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Criticisms card's timeline: one lane per criticism over the years
 * from the paper to today, an orange dot for each paper raising it (in the
 * year it did), teal for one that also addressed it. The lane runs on to
 * today whether or not it was addressed, since addressed isn't settled
 * (Patrick), dashed when nothing has addressed it yet. A row opens its
 * criticism in full, as a briefing's citation does.
 *
 * It first stood above the pairs (2026-12-21), came out at review for the
 * briefing (kept at `refs/wip/criticisms-chart`), and came back in
 * v10.20.0 as a **folded panel under the briefing** (`TimelinePanel`,
 * Patrick's pick), in the briefing bar's shape: one line, the caret at its
 * far end, folded until opened.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import type { Criticism } from '../api'
import Fold from '../ui/Fold'
import '../ui/briefingPanel.css'

/** Room between two dots raised in the same year, in pixels. */
const SAME_YEAR_STEP = 9

/** One paper's dot on a lane. */
interface LaneDot {
  key: string
  year: number
  /** How many dots of the same year come before it. */
  stack: number
  addressed: boolean
  title: string
}

/**
 * The years the chart spans: from the paper (or its first critic, when its
 * year is unknown) to this year.
 *
 * @param criticisms The card's criticisms.
 * @param paperYear The criticised paper's year, when known.
 * @param thisYear The current year.
 * @returns The first and last year, at least one apart.
 */
export function chartSpan(
  criticisms: Criticism[],
  paperYear: number | null,
  thisYear: number,
): { first: number; last: number } {
  const years = criticisms.flatMap((criticism) =>
    criticism.quotes.flatMap((quote) => (quote.paper.year ? [quote.paper.year] : [])),
  )
  const first = Math.min(paperYear ?? Infinity, ...years, thisYear)
  const last = Math.max(thisYear, ...years)
  return { first, last: last > first ? last : first + 1 }
}

/**
 * The years labelled under the chart: the first, the last, and about two
 * evenly spaced between them.
 *
 * @param first The first year.
 * @param last The last year.
 * @returns The years, in order.
 */
export function chartTicks(first: number, last: number): number[] {
  const step = Math.max(1, Math.ceil((last - first) / 3))
  const ticks: number[] = []
  for (let year = first; year < last; year += step) ticks.push(year)
  // A tick crowding the last one gives way to it.
  if (ticks.length > 1 && last - ticks[ticks.length - 1] < step / 2) ticks.pop()
  return [...ticks, last]
}

/**
 * A criticism's dots: one per paper raising it, in year order, marked when
 * that paper is one of the ways it was addressed.
 *
 * @param criticism The criticism.
 * @returns Its dots; a paper with no year has none.
 */
export function laneDots(criticism: Criticism): LaneDot[] {
  const addressers = new Set(criticism.ways.map((way) => way.paper.id))
  const papers = new Map<string, { title: string; year: number }>()
  for (const quote of criticism.quotes)
    if (quote.paper.year && !papers.has(quote.paper.id))
      papers.set(quote.paper.id, { title: quote.paper.title, year: quote.paper.year })
  const sorted = [...papers.entries()].sort(([, one], [, other]) => one.year - other.year)
  const seen = new Map<number, number>()
  return sorted.map(([id, paper]) => {
    const stack = seen.get(paper.year) ?? 0
    seen.set(paper.year, stack + 1)
    const addressed = addressers.has(id)
    return {
      key: id,
      year: paper.year,
      stack,
      addressed,
      title: `${paper.title}, ${paper.year}: ${addressed ? 'raised and addressed it' : 'raised it'}`,
    }
  })
}

/**
 * Render the chart.
 *
 * @param props Component props.
 * @param props.criticisms The card's criticisms, numbered from 1 in order.
 * @param props.paperYear The criticised paper's year, when known.
 * @param props.shown Whether a criticism passes the filter (dimmed if not).
 * @param props.litNumber The criticism picked last, lit until the reader
 *        scrolls by hand.
 * @param props.onPick Open a criticism, by its number.
 * @returns The chart.
 */
export default function Chart({
  criticisms,
  paperYear,
  shown,
  litNumber,
  onPick,
}: {
  criticisms: Criticism[]
  paperYear: number | null
  shown: (criticism: Criticism) => boolean
  litNumber: number | null
  onPick: (number: number) => void
}) {
  const { first, last } = chartSpan(criticisms, paperYear, new Date().getFullYear())
  const place = (year: number) => `${((year - first) / (last - first)) * 100}%`
  const ticks = chartTicks(first, last)
  const tickShift = (year: number) =>
    year === first ? 'none' : year === last ? 'translateX(-100%)' : 'translateX(-50%)'
  return (
    <section className="criticisms-chart" aria-label="When each criticism was raised and addressed">
      <div className="chart-row chart-head" aria-hidden="true">
        <span />
        <span />
        <span className="chart-track">
          {ticks.map((year) => (
            <span
              key={year}
              className="chart-year"
              style={{ left: place(year), transform: tickShift(year) }}
            >
              {year}
            </span>
          ))}
        </span>
        <span />
      </div>
      {criticisms.map((criticism, index) => {
        const number = index + 1
        const dots = laneDots(criticism)
        const addressed = criticism.ways.length > 0
        const start = dots.length ? dots[0].year : last
        const label =
          `${criticism.name}: raised in ${dots.map((dot) => dot.year).join(', ') || 'unknown years'}; ` +
          (addressed
            ? `addressed ${criticism.ways.length} ${criticism.ways.length === 1 ? 'way' : 'ways'}`
            : 'not yet addressed')
        return (
          <button
            key={criticism.name}
            type="button"
            className={`chart-row chart-lane${shown(criticism) ? '' : ' dim'}${litNumber === number ? ' lit' : ''}`}
            onClick={() => onPick(number)}
            aria-label={label}
            title={`Open criticism ${number} in full`}
          >
            <span className="chart-number">{number}</span>
            <span className="chart-name">{criticism.name}</span>
            <span className="chart-track" aria-hidden="true">
              {ticks.map((year) => (
                <span key={year} className="chart-grid" style={{ left: place(year) }} />
              ))}
              <span
                className={`chart-line${addressed ? '' : ' open'}`}
                style={{ left: place(start) }}
              />
              {dots.map((dot) => (
                <span
                  key={dot.key}
                  className={`chart-dot${dot.addressed ? ' addressed' : ''}`}
                  style={{ left: `calc(${place(dot.year)} + ${dot.stack * SAME_YEAR_STEP}px)` }}
                  title={dot.title}
                />
              ))}
            </span>
            <span className={`chart-tag${addressed ? '' : ' open'}`}>
              {addressed
                ? `${criticism.ways.length} ${criticism.ways.length === 1 ? 'way' : 'ways'} addressed`
                : 'not yet addressed'}
            </span>
          </button>
        )
      })}
      <div className="chart-legend" aria-hidden="true">
        <span>
          <span className="chart-dot chart-key" /> paper raises it
        </span>
        <span>
          <span className="chart-dot chart-key addressed" /> paper addresses it
        </span>
        <span>
          <span className="chart-line chart-key open" /> not yet addressed
        </span>
      </div>
    </section>
  )
}

/**
 * The timeline's mark: three lanes, a dot on each.
 *
 * @returns The icon.
 */
function TimelineIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.45"
      />
      <circle cx="5" cy="4.5" r="1.6" fill="currentColor" />
      <circle cx="10" cy="8" r="1.6" fill="currentColor" />
      <circle cx="7" cy="11.5" r="1.6" fill="currentColor" />
    </svg>
  )
}

/**
 * The timeline's bar while the card gathers: its mark and name, what it
 * will span shimmering (`ui/skeleton.css`), as the briefing's waits.
 *
 * @returns The bar.
 */
export function TimelineSkeleton() {
  return (
    <section className="briefing criticisms-timeline is-waiting" aria-hidden="true">
      <div className="briefing-head">
        <span className="briefing-toggle">
          <TimelineIcon />
          <span className="briefing-title">Timeline</span>
          <span className="skel briefing-meta-skel" />
        </span>
      </div>
    </section>
  )
}

/** Whether the timeline is open, for the session: folded until the reader
 *  opens it, then as they left it, on every paper's card. */
let timelineOpen = false

/** Fold the timeline again (the tests' isolation). */
export function forgetTimeline() {
  timelineOpen = false
}

/**
 * The timeline as a folded panel under the briefing (v10.20.0), in the
 * briefing bar's shape (`ui/briefingPanel.css`): its mark, "Timeline", the
 * years it spans, and the caret at the far end.
 *
 * @param props Component props.
 * @param props.criticisms The card's criticisms, numbered from 1 in order.
 * @param props.paperYear The criticised paper's year, when known.
 * @param props.shown Whether a criticism passes the filter (dimmed if not).
 * @param props.litNumber The criticism picked last, lit until the reader
 *        scrolls by hand.
 * @param props.onPick Open a criticism, by its number.
 * @returns The panel.
 */
export function TimelinePanel(props: {
  criticisms: Criticism[]
  paperYear: number | null
  shown: (criticism: Criticism) => boolean
  litNumber: number | null
  onPick: (number: number) => void
}) {
  const [open, setOpen] = useState(timelineOpen)
  const toggle = () => {
    timelineOpen = !open
    setOpen(!open)
  }
  const { first, last } = chartSpan(props.criticisms, props.paperYear, new Date().getFullYear())
  const count = props.criticisms.length
  const title = open ? 'Fold the timeline' : 'Open the timeline'
  return (
    <section
      className={`briefing criticisms-timeline${open ? ' open' : ''}`}
      data-tour="criticisms-timeline"
    >
      <div className="briefing-head">
        <button
          type="button"
          className="briefing-toggle"
          onClick={toggle}
          aria-expanded={open}
          title={title}
        >
          <TimelineIcon />
          <span className="briefing-title">Timeline</span>
          <span className="briefing-meta">
            When each of the {count} {count === 1 ? 'criticism was' : 'criticisms were'} raised and
            addressed, {first} to {last}
          </span>
        </button>
        <button
          type="button"
          className="briefing-fold"
          onClick={toggle}
          aria-expanded={open}
          aria-label={title}
          title={title}
        >
          <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
        </button>
      </div>
      <Fold open={open}>
        <div className="criticisms-timeline-body">
          <Chart {...props} />
        </div>
      </Fold>
    </section>
  )
}
