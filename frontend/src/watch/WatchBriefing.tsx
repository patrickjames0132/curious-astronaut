/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The briefings in the inbox (Nova keeps watch, stage 3, v10.23.0). The
 * inbox reads as mail (Patrick, 2026-12-25: "that sort of Outlook email
 * feel"): a period across every exploration heads its section
 * (`WatchOverview`), and each exploration's message opens in the reading
 * pane under its briefing (`WatchBriefingBlock`), the same briefing its row
 * previews (`plainText`), its body below it (`BriefingBody`).
 *
 * The two are named for their scope (Patrick, 2026-12-25 and -26): "At a
 * glance" across every exploration, "Briefing" heading one exploration's
 * message; the section's title gives the dates. The briefing is written by the server after a
 * check; its card folds, its `**name**` is bold (the models bold an
 * exploration's or a paper's name; anything else stays as written), and its
 * citations are numbered afresh in the order the text cites them, each the
 * house `CiteButton` opening its paper, with the papers listed under it by
 * title (`citedPapers`). Under the card, the message's body
 * (`BriefingBody`): three tabs that say whose each list is — Sentinel's
 * picks, the briefing's themes, the window's news — animated (the tabs
 * rise in turn, switching cross-fades the view and staggers its papers in).
 * The cited papers fold behind a "grounded in N papers ✦" line, as Nova's
 * answers keep theirs; each theme is a card folding its papers, which read
 * as the picks' cards do (date, venue, TL;DR); the news has a line over it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import type { FrontierNewsItem, WatchBriefing, WatchBriefingPaper } from '../api'
import { NewsIcon } from '../frontier/tabIcons'
import { publishedOn } from '../frontier/window'
import { FoundToggle } from '../teacher/transcript/FoundList'
import { CiteButton } from '../ui/BriefingPanel'
import Fold from '../ui/Fold'
import { agoText } from './ago'
import { requestFindingOpen } from './openFinding'
import './watch.css'

/**
 * A paragraph's inline text: `**bold**` bold, each `[n]` what `renderCite`
 * makes of it (dropped when it gives null).
 *
 * @param text The text.
 * @param renderCite A citation's button, or null; omitted, `[n]` stays text.
 * @returns The pieces.
 */
export function inline(text: string, renderCite?: (number: number) => ReactNode): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(part)
    if (bold) return <strong key={index}>{inline(bold[1], renderCite)}</strong>
    if (!renderCite) return <Fragment key={index}>{part}</Fragment>
    return (
      <Fragment key={index}>
        {part.split(/(\[\d+\])/).map((piece, place) => {
          const number = Number(/^\[(\d+)\]$/.exec(piece)?.[1] ?? 0)
          return number ? <Fragment key={place}>{renderCite(number)}</Fragment> : piece
        })}
      </Fragment>
    )
  })
}

/**
 * A briefing's text as one plain line, for a message's preview: no bold
 * marks, no citations.
 *
 * @param text The briefing.
 * @returns Its words.
 */
export function plainText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/\s*\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The briefing's icon: lines of text, as the house panel's.
 *
 * @returns The icon.
 */
function LinesIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 3.5h10M3 6.5h10M3 9.5h6M3 12.5h8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * The overview's name (Patrick, 2026-12-25: "This week" beside each
 * message's "Weekly briefing" read as the same thing; 2026-12-26, a period
 * needn't be a week, nor a check weekly: its section's title gives the
 * dates, so the names say only the scope).
 */
export const AT_A_GLANCE = 'At a glance'

/** The briefing card's name: one exploration's, beside "At a glance". */
export const BRIEFING = 'Briefing'

/**
 * A period across every exploration, atop its section: its head folds and
 * unfolds the text (animated, `ui/Fold`).
 *
 * @param props Component props.
 * @param props.summary The overview.
 * @param props.writtenAt When it was written (epoch seconds).
 * @returns Its card.
 */
export function WatchOverview({ summary, writtenAt }: { summary: string; writtenAt: number }) {
  const [open, setOpen] = useState(true)
  return (
    <section className={`watch-overview${open ? ' open' : ''}`} aria-label={AT_A_GLANCE}>
      <button
        type="button"
        className="watch-overview-head"
        aria-expanded={open}
        aria-label={open ? `Fold ${AT_A_GLANCE}` : `Open ${AT_A_GLANCE}`}
        title={open ? 'Fold it' : 'Open it'}
        onClick={() => setOpen((was) => !was)}
      >
        <span className="watch-overview-icon">
          <LinesIcon />
        </span>
        <span className="watch-overview-title">{AT_A_GLANCE}</span>
        <span className="watch-overview-meta">across your explorations · {agoText(writtenAt)}</span>
        <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
      </button>
      <Fold open={open}>
        <p className="watch-overview-text">{inline(summary)}</p>
      </Fold>
    </section>
  )
}

/**
 * The site a page lives on, for its line.
 *
 * @param url The page.
 * @returns Its host, without www.
 */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * One item of the window's news, as Frontier's In the news shows one.
 *
 * @param props Component props.
 * @param props.item The item.
 * @param props.index Its place, for the stagger as the list opens.
 * @returns Its card.
 */
function NewsCard({ item, index }: { item: FrontierNewsItem; index: number }) {
  const host = hostOf(item.url)
  const byline = [item.source, host && host !== item.source.toLowerCase() ? host : '']
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="watch-news-item" style={{ '--index': index } as CSSProperties}>
      <p className="watch-news-when">
        <span className="watch-news-date">{publishedOn(item.published, null)}</span>
        {byline && <span className="watch-news-source">{byline}</span>}
      </p>
      <a className="watch-news-title" href={item.url} target="_blank" rel="noreferrer">
        {item.title}
        <span aria-hidden="true"> ↗</span>
      </a>
      {item.note && <p className="watch-news-note">{item.note}</p>}
    </li>
  )
}

/**
 * Open a briefing's paper in its exploration, then close the panel.
 *
 * @param briefing The briefing.
 * @param paper The paper.
 * @param onOpened Close the panel.
 */
function openPaperOf(briefing: WatchBriefing, paper: WatchBriefingPaper, onOpened: () => void) {
  requestFindingOpen({
    exploration: briefing.exploration_id,
    seed: paper.arxiv_id || paper.id,
    provider: paper.provider,
  })
  onOpened()
}

/**
 * The papers a briefing cites, numbered afresh in the order the text first
 * cites them (Patrick, 2026-12-25: the model's numbers ran to 30 over every
 * paper it read, and said nothing of which paper was which).
 *
 * @param briefing The briefing.
 * @returns Each model number's paper and its new number, in order.
 */
export function citedPapers(
  briefing: WatchBriefing,
): Map<number, { number: number; paper: WatchBriefingPaper }> {
  const cited = new Map<number, { number: number; paper: WatchBriefingPaper }>()
  for (const match of briefing.summary.matchAll(/\[(\d+)\]/g)) {
    const asked = Number(match[1])
    const paper = briefing.papers[briefing.sources[String(asked)] ?? '']
    if (paper && !cited.has(asked)) cited.set(asked, { number: cited.size + 1, paper })
  }
  return cited
}

/**
 * An exploration's briefing, the header card of its message: its head folds
 * and unfolds it (animated, `ui/Fold`); the paragraph's citations are
 * numbered afresh, each opening its paper, and listed under it by title.
 *
 * @param props Component props.
 * @param props.briefing The briefing.
 * @param props.onOpened Called after a paper asks to open (to close the panel).
 * @returns Its card.
 */
export function WatchBriefingBlock({
  briefing,
  onOpened,
}: {
  briefing: WatchBriefing
  onOpened: () => void
}) {
  const [open, setOpen] = useState(true)
  const [citedOpen, setCitedOpen] = useState(false)
  const cited = citedPapers(briefing)
  const renderCite = (asked: number) => {
    const found = cited.get(asked)
    if (!found) return null
    return (
      <CiteButton
        number={found.number}
        title={`${found.paper.title}: open it in this exploration`}
        onClick={() => openPaperOf(briefing, found.paper, onOpened)}
      />
    )
  }
  const days = `${publishedOn(briefing.since, null)} to ${publishedOn(briefing.until, null)}`
  const read = `${briefing.read} ${briefing.read === 1 ? 'paper' : 'papers'} read`
  return (
    <section className={`watch-briefing${open ? ' open' : ''}`} aria-label={BRIEFING}>
      <button
        type="button"
        className="watch-briefing-label"
        aria-expanded={open}
        aria-label={open ? `Fold ${BRIEFING}` : `Open ${BRIEFING}`}
        title={open ? 'Fold it' : 'Open it'}
        onClick={() => setOpen((was) => !was)}
      >
        <LinesIcon />
        <span className="watch-briefing-title">{BRIEFING}</span>
        <span className="watch-briefing-meta">
          {days} · {read}
        </span>
        <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
      </button>
      <Fold open={open}>
        <div className="watch-briefing-body">
          {briefing.summary
            .split(/\n\s*\n/)
            .filter(Boolean)
            .map((text, index) => (
              <p key={index} className="watch-briefing-text">
                {inline(text, renderCite)}
              </p>
            ))}
          {/* What grounds it, folded behind a count as Nova's answers keep
              theirs (Patrick, 2026-12-25). */}
          {cited.size > 0 && (
            <div className="chat-cited watch-grounding">
              <FoundToggle open={citedOpen} onToggle={() => setCitedOpen((was) => !was)}>
                grounded in {cited.size} {cited.size === 1 ? 'paper' : 'papers'} ✦
              </FoundToggle>
              <Fold open={citedOpen}>
                <ol className="watch-cited" aria-label="Papers cited">
                  {[...cited.values()].map(({ number, paper }) => (
                    <li key={number}>
                      <span className="watch-cited-number">{number}</span>
                      <button
                        type="button"
                        className="watch-cited-title"
                        title="Open it in this exploration"
                        onClick={() => openPaperOf(briefing, paper, onOpened)}
                      >
                        {paper.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </Fold>
            </div>
          )}
        </div>
      </Fold>
    </section>
  )
}

/**
 * A paper as a card, as Sentinel's picks show theirs: its title opening it,
 * its date and venue, its TL;DR (else its abstract's opening), and a tag
 * when Sentinel picked it.
 *
 * @param props Component props.
 * @param props.paper The paper.
 * @param props.picked Whether Sentinel picked it.
 * @param props.why Sentinel's line on why, for a pick: shown in place of
 *   the TL;DR (Patrick, 2026-12-26: the tag then says why it's there).
 * @param props.index Its place, for the stagger.
 * @param props.onOpen Open it in the exploration.
 * @returns Its card.
 */
function PaperCard({
  paper,
  picked,
  why,
  index,
  onOpen,
}: {
  paper: WatchBriefingPaper
  picked: boolean
  why?: string | null
  index: number
  onOpen: () => void
}) {
  const facts = [publishedOn(paper.pub_date ?? null, paper.year ?? null), paper.venue].filter(
    Boolean,
  )
  return (
    <li className="watch-item watch-paper-card" style={{ '--index': index } as CSSProperties}>
      <div className="watch-item-body">
        <button
          type="button"
          className="watch-title"
          title="Open it in this exploration"
          onClick={onOpen}
        >
          {paper.title}
        </button>
        {(facts.length > 0 || picked) && (
          <p className="watch-facts">
            {facts.join(' · ')}
            {picked && (
              <>
                {' '}
                <span className="watch-picked-tag">Picked</span>
              </>
            )}
          </p>
        )}
        {why ? (
          <p className="watch-why">{why}</p>
        ) : (
          paper.tldr && <p className="watch-summary">{paper.tldr}</p>
        )}
      </div>
    </li>
  )
}

/**
 * One of the period's themes as a card (in the Criticisms and Frontier
 * cards' idiom: rounded, bordered, a number in the ink): its number, label
 * and count in a head that folds its papers open and shut (animated,
 * `ui/Fold`), its sentence always showing.
 *
 * @param props Component props.
 * @param props.briefing The briefing.
 * @param props.theme The theme.
 * @param props.number Its place among the themes, from 1.
 * @param props.whys Sentinel's line on why, by paper id, for its picks.
 * @param props.onOpen Open a paper in the exploration.
 * @returns Its card.
 */
function ThemeCard({
  briefing,
  theme,
  number,
  whys,
  onOpen,
}: {
  briefing: WatchBriefing
  theme: WatchBriefing['themes'][number]
  number: number
  whys: Record<string, string>
  onOpen: (paper: WatchBriefingPaper) => void
}) {
  const [open, setOpen] = useState(number === 1)
  const picked = new Set(briefing.picked)
  const papers = theme.paper_ids
    .map((paperId) => briefing.papers[paperId])
    .filter((paper): paper is WatchBriefingPaper => Boolean(paper))
  return (
    <section
      className={`watch-theme-card${open ? ' open' : ''}`}
      style={{ '--index': number - 1 } as CSSProperties}
      aria-label={theme.label}
    >
      <button
        type="button"
        className="watch-theme-head"
        aria-expanded={open}
        aria-label={open ? `Fold ${theme.label}` : `Open ${theme.label}`}
        onClick={() => setOpen((was) => !was)}
      >
        <span className="watch-theme-number">{number}</span>
        <span className="watch-theme-label">{theme.label}</span>
        <span className="watch-theme-count">
          {papers.length} {papers.length === 1 ? 'paper' : 'papers'}
        </span>
        <span className={`briefing-caret${open ? ' open' : ''}`} aria-hidden="true" />
      </button>
      {/* Its numbers were the model's; the papers are listed below. */}
      {theme.summary && <p className="watch-theme-summary">{inline(theme.summary, () => null)}</p>}
      <Fold open={open}>
        <ul className="watch-list watch-theme-papers">
          {papers.map((paper, index) => (
            <PaperCard
              key={paper.id}
              paper={paper}
              picked={picked.has(paper.id)}
              why={picked.has(paper.id) ? whys[paper.id] : null}
              index={index}
              onOpen={() => onOpen(paper)}
            />
          ))}
        </ul>
      </Fold>
    </section>
  )
}

/**
 * A page: what the picks and the themes' tabs carry, for they're only about
 * papers (Patrick, 2026-12-25). `stack` lays three sheets, the themes'
 * gathering; otherwise one sheet with a tick, Sentinel's picks.
 *
 * @param props Component props.
 * @param props.stack The stack, for the themes.
 * @returns The icon.
 */
function PaperIcon({ stack = false }: { stack?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {stack ? (
        <>
          <path d="M5.5 1.75h6.75v9" stroke="currentColor" strokeWidth="1.3" />
          <path d="M3.75 3.5h6.75v9" stroke="currentColor" strokeWidth="1.3" opacity="0.7" />
          <rect
            x="2"
            y="5.25"
            width="6.75"
            height="9"
            rx="1"
            stroke="currentColor"
            strokeWidth="1.3"
          />
        </>
      ) : (
        <>
          <path
            d="M4 1.75h5.25L12.5 5v8.25a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1Z"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 9.25l1.6 1.6 3.2-3.35"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  )
}

/** A message body's tabs. */
type Tab = 'picks' | 'themes' | 'news'

/**
 * A message's body, under its briefing (Patrick, 2026-12-25: "like the body
 * of an email"), in three tabs that say whose each list is: **Picked for
 * you**, Sentinel's picks (the findings, each with why); **Themes**, the briefing's grouping of every paper it read; and **In the
 * news**. One is always open, the first that has anything; switching
 * cross-fades the view and staggers its papers in.
 *
 * @param props Component props.
 * @param props.briefing The briefing, or null when there's none.
 * @param props.picks Sentinel's picks: how many and their list, or null.
 * @param props.whys Sentinel's line on why, by paper id, for its picks.
 * @param props.onOpened Called after a paper asks to open (to close the panel).
 * @returns The body, or null with nothing to show.
 */
export function BriefingBody({
  briefing,
  picks,
  whys = {},
  onOpened,
}: {
  briefing: WatchBriefing | null
  picks: { count: number; list: ReactNode } | null
  whys?: Record<string, string>
  onOpened: () => void
}) {
  const themes = briefing?.themes ?? []
  const news = briefing?.news ?? []
  const tabs: { tab: Tab; label: ReactNode; count: number; title: string }[] = [
    ...(picks
      ? [
          {
            tab: 'picks' as const,
            label: (
              <>
                <PaperIcon />
                Picked for you
              </>
            ),
            count: picks.count,
            title: 'Sentinel’s picks: the new papers it kept as mattering to you, each with why',
          },
        ]
      : []),
    ...(themes.length
      ? [
          {
            tab: 'themes' as const,
            label: (
              <>
                <PaperIcon stack />
                Themes
              </>
            ),
            count: themes.length,
            title: 'The briefing’s grouping of every paper it read this period',
          },
        ]
      : []),
    ...(news.length
      ? [
          {
            tab: 'news' as const,
            label: (
              <>
                <NewsIcon size={14} />
                In the news
              </>
            ),
            count: news.length,
            title: 'What the web said in this window',
          },
        ]
      : []),
  ]
  const [chosen, setChosen] = useState<Tab | null>(null)
  if (tabs.length === 0) return null
  const current = tabs.find((each) => each.tab === chosen) ?? tabs[0]
  return (
    <div className="watch-body-tabs">
      <div className="watch-body-tablist" role="tablist" aria-label="Picks, themes and news">
        {tabs.map((each, index) => (
          <button
            key={each.tab}
            type="button"
            role="tab"
            className="watch-body-tab"
            style={{ '--index': index } as CSSProperties}
            aria-selected={each.tab === current.tab}
            title={each.title}
            onClick={() => setChosen(each.tab)}
          >
            {each.label}
            <span className="watch-chip-count">{each.count}</span>
          </button>
        ))}
      </div>
      <div className="watch-view" role="tabpanel" key={current.tab}>
        {current.tab === 'picks' && (
          <>
            {/* A grey line over the picks, as the themes and the news have
                theirs (Patrick, 2026-12-26). */}
            {briefing?.picks_summary && (
              <p className="watch-theme-summary watch-news-summary">{briefing.picks_summary}</p>
            )}
            {picks?.list}
          </>
        )}
        {current.tab === 'themes' && briefing && (
          <div className="watch-theme-cards">
            {themes.map((theme, index) => (
              <ThemeCard
                key={theme.label}
                briefing={briefing}
                theme={theme}
                number={index + 1}
                whys={whys}
                onOpen={(paper) => openPaperOf(briefing, paper, onOpened)}
              />
            ))}
          </div>
        )}
        {current.tab === 'news' && (
          <>
            {briefing?.news_summary && (
              <p className="watch-theme-summary watch-news-summary">{briefing.news_summary}</p>
            )}
            <ul className="watch-news">
              {news.map((item, index) => (
                <NewsCard key={item.url} item={item} index={index} />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
