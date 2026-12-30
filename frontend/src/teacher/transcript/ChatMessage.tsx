/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One chat turn: the library-retrieval summary (graph-free mode), the
 * researcher's trace chips, the prose interleaved with its `<<FIG n>>` figures,
 * and the cited-papers footer. Clickable when the answer carries citations —
 * clicking re-lights the papers it was grounded in.
 *
 * Since v7.20.0 a turn's answer may be a **lecture** rather than prose — the
 * router sent the message to the lecturer — in which case the same `BeatList`
 * the panel's lecture section uses renders here instead, under a line naming
 * which assistant answered and offering the other.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PROVIDER_LABEL } from '../../api'
import type { AnswerFigure, Beat, BorrowedThread, ChatMsg, Provider, TraceEvent } from '../../api'
import MathText from '../../notation/MathText'
import FigCard from '../../figures/FigCard'
import AnswerVisuals from './AnswerVisuals'
import FigureLink from '../../figures/FigureLink'
import HopDots from '../HopDots'
import { splitAnswer } from '../../figures/split'
import AnswerMarkdown from './AnswerMarkdown'
import { useReveal } from './useReveal'
import { FoundList, FoundToggle, passagesBySource, withCitedPassages } from './FoundList'
import type { FoundActions } from './FoundList'
import BeatList from './BeatList'
import { provenanceLine } from './provenance'
import { requestCellReveal } from '../../skylab/revealCell'
import { describeScope } from '../../scope/resolve'
import Fold from '../../ui/Fold'
import QuickResponse from '../../ui/QuickResponse'
import AttachedChips from '../../mentions/AttachedChips'
import { splitAttached } from '../../mentions/attachments'
import ResponseTimer from '../ResponseTimer'
import Switch from '../../ui/Switch'
import SendGlyph from '../../ui/SendGlyph'
import SkylabIcon from '../../skylab/SkylabIcon'
import { offerName } from '../../skylab/handoff'

/** The edit box's switch to ask an edit where the reader is (v9.59.0), and
 *  its tooltip (Patrick's words). */
const EDIT_HERE_LABEL = 'Chat from current page'
const EDIT_HERE_HINT =
  'Chat with Nova from the current page. Otherwise, you go back to the page this was ' +
  'asked on, and Nova answers there.'

/**
 * Why a failed search never turned anything up, in plain words — "the budget
 * ran out" and "Semantic Scholar errored" read very differently to someone
 * watching the trace. Undefined `reason` (older saved sessions, or a passing
 * search) renders nothing extra, same as before this field existed.
 *
 * @param reason The trace's failure-reason code, when one was sent.
 * @returns The plain-words explanation, or null for nothing extra.
 */
function searchFailReason(reason: TraceEvent['reason']): string | null {
  switch (reason) {
    case 'budget_exhausted':
      return 'search budget used up'
    case 'steps_exhausted':
      return 'out of steps'
    case 'empty_query':
      return 'empty query'
    case 'error':
      return 'search failed'
    default:
      return null
  }
}

/**
 * One trace chip: a human line per researcher action, failures included.
 *
 * A step that turned something up carries the items (v9.33.0), and its count
 * folds open to list them under the chip; older saves carry only the number,
 * which stays plain text.
 *
 * @param props Component props.
 * @param props.trace   The step.
 * @param props.actions What a click on a listed item opens.
 * @param props.figures The turn's figures, for a figure chip to lead to its own.
 * @returns The rendered trace line.
 */
function TraceLine({
  trace,
  actions,
  figures,
}: {
  trace: TraceEvent
  actions: FoundActions
  figures?: AnswerFigure[]
}) {
  const [open, setOpen] = useState(false)
  const listed =
    (trace.papers?.length ?? 0) + (trace.sources?.length ?? 0) + (trace.pages?.length ?? 0)
  // The count, as a toggle when there is a list behind it.
  const count = (words: string) => (
    <em>
      {listed > 0 ? (
        <FoundToggle open={open} onToggle={() => setOpen((prev) => !prev)}>
          {words}
        </FoundToggle>
      ) : (
        words
      )}
    </em>
  )
  const list =
    listed > 0 ? (
      <FoundList
        open={open}
        papers={trace.papers}
        sources={trace.sources}
        pages={trace.pages}
        actions={trace.provider ? { ...actions, provider: trace.provider } : actions}
      />
    ) : null
  if (trace.action === 'edit') {
    // Nova wrote or added a notebook cell in Autonomous mode (Skylab stage
    // 5). The code lives in the notebook, not the chat (Patrick); the blue
    // word opens the notebook at the cell, as a run's chip does.
    const { file, cell } = trace
    const added = trace.operation === 'insert'
    const name = file?.split('/').pop() ?? 'the notebook'
    const word = added ? 'new' : 'updated'
    return (
      <div className={`trace-line${trace.ok ? '' : ' fail'}`}>
        ✎ {added ? 'Added' : 'Edited'} <b>cell {cell}</b> of <b>{name}</b>
        <em>
          {file && cell ? (
            <button
              type="button"
              className="found-toggle"
              title={`Open ${name} at cell ${cell}`}
              onClick={(event) => {
                // The bubble itself re-lights this answer's papers; this isn't that.
                event.stopPropagation()
                requestCellReveal(file, cell, trace.cell_id)
              }}
            >
              {word}
            </button>
          ) : (
            word
          )}
        </em>
      </div>
    )
  }
  if (trace.action === 'run') {
    // Nova ran a notebook cell (Skylab stage 5). Its outcome, in the blue
    // the other chips' counts use, opens the notebook at that cell
    // (Patrick); saved turns keep the path and number.
    const { file, cell } = trace
    const verb = trace.pending ? 'Running' : trace.ok ? 'Ran' : 'Couldn’t run'
    const outcome = trace.pending || !trace.ok ? null : trace.failed ? 'error' : 'success'
    const name = file?.split('/').pop() ?? 'the notebook'
    return (
      <div
        className={`trace-line${!trace.ok || trace.failed ? ' fail' : ''}${trace.pending ? ' pending' : ''}`}
      >
        ▶ {verb} <b>cell {cell}</b> of <b>{name}</b>
        {trace.pending && <span className="spin trace-spin" role="img" aria-label="Running" />}
        {outcome && (
          <em>
            {file && cell ? (
              <button
                type="button"
                className="found-toggle"
                title={`Open ${name} at cell ${cell}`}
                onClick={(event) => {
                  // The bubble itself re-lights this answer's papers; this isn't that.
                  event.stopPropagation()
                  requestCellReveal(file, cell, trace.cell_id)
                }}
              >
                {outcome}
              </button>
            ) : (
              outcome
            )}
          </em>
        )}
      </div>
    )
  }
  if (trace.action === 'lesson') {
    // Nova read one of the course's lessons whole (v9.71.0). Its "lesson"
    // opens it in the Knowledge Graph, on the course's own answers.
    const { concept } = trace
    return (
      <div className={`trace-line${trace.ok ? '' : ' fail'}`}>
        🎓 {trace.ok ? 'Read the lesson on' : 'No lesson to read on'}{' '}
        <b>{trace.title ?? 'an item not in the course'}</b>
        {trace.ok && (
          <em>
            {concept && actions.onConcept ? (
              <button
                type="button"
                className="found-toggle"
                title={`Open the lesson on ${trace.title ?? 'this concept'}`}
                onClick={(event) => {
                  // The bubble itself re-lights this answer's concepts; this isn't that.
                  event.stopPropagation()
                  actions.onConcept?.(concept)
                }}
              >
                lesson
              </button>
            ) : (
              'lesson'
            )}
          </em>
        )}
      </div>
    )
  }
  if (trace.action === 'figure') {
    // Its "source" leads where the figure's caption does (v9.41.0): the
    // library's viewer, the paper's Reader when it has a thread here, else
    // the paper's or the web's page. Found among the turn's figures: a
    // paper's by its [n] and number, a library one's by its title and number.
    const shown = trace.ok
      ? figures?.find((figure) =>
          trace.index != null
            ? figure.index === trace.index && figure.figure === trace.figure
            : figure.index == null &&
              figure.figure === trace.figure &&
              figure.title === trace.title,
        )
      : undefined
    return (
      <div className={`trace-line ${trace.ok ? '' : 'fail'}`}>
        🖼 {trace.ok ? 'Showed' : 'Tried'} <b>{trace.label ?? `Figure ${trace.figure}`}</b>
        {trace.title ? (
          <>
            {' '}
            of <b>{trace.title}</b>
          </>
        ) : null}
        {shown?.link && (
          <em>
            <FigureLink
              link={shown.link}
              paper={shown.paper}
              label={shown.label}
              className="found-toggle"
            >
              source
            </FigureLink>
          </em>
        )}
      </div>
    )
  }
  if (trace.action === 'search_sources')
    return (
      <div className={`trace-line ${trace.ok ? '' : 'fail'}`}>
        📚 {trace.ok ? 'Searched your sources' : 'Tried your sources'}
        {trace.query ? (
          <>
            {' '}
            for <b>“{trace.query}”</b>
          </>
        ) : null}
        {trace.ok &&
          count(trace.found ? `${trace.found} passage${trace.found > 1 ? 's' : ''}` : 'nothing')}
        {list}
      </div>
    )
  if (trace.action === 'search_web')
    return (
      <div className={`trace-line ${trace.ok ? '' : 'fail'}${trace.pending ? ' pending' : ''}`}>
        🌐 {trace.pending ? 'Searching the web' : trace.ok ? 'Searched the web' : 'Tried the web'}
        {trace.need ? (
          <>
            {' '}
            for <b>“{trace.need}”</b>
          </>
        ) : null}
        {trace.pending ? (
          <span className="spin trace-spin" role="img" aria-label="Searching" />
        ) : (
          trace.ok &&
          count(trace.found ? `${trace.found} page${trace.found > 1 ? 's' : ''}` : 'nothing')
        )}
        {list}
      </div>
    )
  if (trace.action === 'search') {
    // "Searching OpenAlex for …" names the corpus while it runs, then
    // "Searched OpenAlex for …" once it has. The name comes off the event,
    // never the dropdown: a turn saved under one provider and replayed under
    // the other still says where it looked. Turns from before the field
    // existed have no name to give and read as they always did.
    const corpus = trace.provider ? PROVIDER_LABEL[trace.provider] : null
    const verb = trace.pending ? 'Searching' : trace.ok ? 'Searched' : 'Tried'
    return (
      <div className={`trace-line ${trace.ok ? '' : 'fail'}${trace.pending ? ' pending' : ''}`}>
        🔎 {corpus ? `${verb} ${corpus} for` : trace.pending ? 'Searching for' : verb}{' '}
        <b>“{trace.query}”</b>
        {trace.year_from || trace.year_to ? (
          <span>
            {' '}
            ({trace.year_from ?? '…'}–{trace.year_to ?? 'now'})
          </span>
        ) : null}
        {trace.pending && <span className="spin trace-spin" role="img" aria-label="Searching" />}
        {!trace.pending && trace.ok && count(trace.found ? `${trace.found} new` : 'nothing new')}
        {!trace.ok && searchFailReason(trace.reason) && <em>{searchFailReason(trace.reason)}</em>}
        {list}
      </div>
    )
  }
  if (trace.action === 'expand')
    return (
      <div className={`trace-line ${trace.ok ? '' : 'fail'}`}>
        🔗 {trace.ok ? 'Expanded' : 'Tried'} <b>{trace.relation}</b> of{' '}
        <b>{trace.title || `paper #${trace.index}`}</b>
        {trace.ok && count(trace.found ? `${trace.found} new` : 'nothing new')}
        {list}
      </div>
    )
  return (
    <div className={`trace-line ${trace.ok ? '' : 'fail'}`}>
      📖 {trace.ok ? 'Read' : 'Tried'} <b>{trace.title || `paper #${trace.index}`}</b>
      <em>
        {/* Opens the paper (v9.41.0): since v9.91.0 "full text" in its
            Reader and "summary" on its cards, the abstract, even on the
            paper already open, where opening it as its [n] would went
            nowhere. Reads saved before v9.41.0 carry no id and stay plain. */}
        {trace.paper && (actions.onRead || actions.onPaper) ? (
          <button
            type="button"
            className="found-toggle"
            title={
              actions.onRead
                ? trace.detail === 'full'
                  ? `Open ${trace.title ?? 'the paper'} in its Reader`
                  : `Open ${trace.title ?? 'the paper'}’s abstract, on its cards`
                : `Open ${trace.title ?? 'the paper'}`
            }
            onClick={(event) => {
              event.stopPropagation()
              const paper = {
                node_id: trace.paper ?? '',
                idx: trace.index,
                title: trace.title ?? '',
                url: trace.url ?? undefined,
              }
              if (actions.onRead)
                actions.onRead(paper, trace.detail === 'full' ? 'full' : 'summary')
              else actions.onPaper?.(paper)
            }}
          >
            {trace.detail === 'full' ? 'full text' : 'summary'}
          </button>
        ) : trace.detail === 'full' ? (
          'full text'
        ) : (
          'summary'
        )}
      </em>
    </div>
  )
}

/**
 * The agent's tool trace, collapsible, and self-collapsing when it finishes.
 *
 * Watching the agent work is the interesting part *while it works*; once the
 * answer is there the trace is a wall of chips above the thing the reader
 * actually came for. So it opens on its own when a run starts and folds away
 * when the run ends — and a reader who wants it back (or wants it gone early)
 * has the caret.
 *
 * **A reader's own click wins.** Once they have opened or closed it by hand,
 * the automatic collapse stops fighting them for the rest of that turn: the
 * point of the affordance is to be in control of it.
 *
 * **⚡ Quick response rides its header** (v8.30.0) while the agent is still
 * searching: the one place a reader is already looking when the wait feels
 * long, as on the lesson's step line.
 *
 * @param props Component props.
 * @param props.trace   The steps to show.
 * @param props.working This turn's agent is still running.
 * @param props.onQuick Stop searching and answer now, when that's on offer.
 * @param props.actions What a click on a step's listed item opens.
 * @param props.figures The turn's figures, for its figure chips to lead to.
 * @returns The collapsible trace block.
 */
function TraceBlock({
  trace,
  working,
  onQuick,
  actions,
  figures,
}: {
  trace: TraceEvent[]
  working: boolean
  onQuick?: () => void
  actions: FoundActions
  figures?: AnswerFigure[]
}) {
  const [open, setOpen] = useState(working)
  const chosenByReader = useRef(false)
  useEffect(() => {
    if (!chosenByReader.current) setOpen(working)
  }, [working])
  const steps = trace.length
  return (
    <div className={`chat-trace${open ? '' : ' collapsed'}`}>
      <div className="trace-head">
        <button
          type="button"
          className="trace-toggle"
          aria-expanded={open}
          onClick={(event) => {
            // The bubble itself re-lights this answer's papers; toggling the
            // trace is not that.
            event.stopPropagation()
            chosenByReader.current = true
            setOpen((prev) => !prev)
          }}
        >
          <span className={`trace-caret${open ? ' open' : ''}`} aria-hidden="true">
            ▸
          </span>
          {working ? 'Working' : `${steps} step${steps > 1 ? 's' : ''}`}
        </button>
        {working && onQuick && (
          <QuickResponse
            onClick={onQuick}
            title="Stop searching: an answer now, from what's already here and the model's own knowledge"
          />
        )}
      </div>
      <Fold open={open}>
        <div className="trace-steps">
          {trace.map((event, index) => (
            <TraceLine key={index} trace={event} actions={actions} figures={figures} />
          ))}
        </div>
      </Fold>
    </div>
  )
}

/** Between a paper's title and its tool's name in a tag (`store/chats`). */
const TAG_SEPARATOR = ' › '

/**
 * A tag's words, the paper's title giving way to a narrow bubble before the
 * tool's name does: the tool is the part that says where it was asked.
 *
 * @param props Component props.
 * @param props.label The tag's label, `General` or `<paper> › <tool>`.
 * @returns The two parts.
 */
export function TagText({ label }: { label: string }) {
  const at = label.lastIndexOf(TAG_SEPARATOR)
  if (at === -1) return <span className="chat-tag-paper">{label}</span>
  return (
    <>
      <span className="chat-tag-paper">{label.slice(0, at)}</span>
      <span className="chat-tag-tool">{label.slice(at)}</span>
    </>
  )
}

/**
 * Render one chat turn end-to-end.
 *
 * @returns The turn's bubble (retrieval line, trace chips, prose, figures).
 */
export default function ChatMessage({
  message,
  active,
  streaming,
  working,
  onActivate,
  onRetry,
  onRefClick,
  onPaperSeed,
  onPaperRead,
  onThreadOpen,
  provider,
  onEnlarge,
  onInteractive,
  onContinueInSkylab,
  onQuote,
  onConcept,
  activeBeat,
  onBeatClick,
  onBeatStep,
  onReroute,
  onQuick,
  tagLabel,
  tagHint,
  onTagOpen,
  askInstead,
  onEdit,
  editHere,
  turn,
  // Defaults open: a caller that forgets to manage this shows the lecture
  // rather than silently hiding it, which is the right way round to fail.
  beatsOpen = true,
  onToggleBeats,
  onReveal,
}: {
  message: ChatMsg
  /** This answer's cited papers are currently lit on the graph. */
  active: boolean
  /** An answer is streaming app-wide (drives the placeholder ellipsis). */
  streaming: boolean
  /** THIS turn's agent is still running — drives the trace's auto-collapse. */
  working?: boolean
  /** Re-light this answer's cited papers (undefined = not clickable). */
  onActivate?: () => void
  /** Ask this turn's question again (undefined = retry unavailable). */
  onRetry?: () => void
  /** Spotlight one paper from a clicked inline `[n]` marker. */
  onRefClick?: (nodeId: string) => void
  /** Paper ids still on the graph; a `[n]` outside it greys out. */
  /** Follow a chat the question carried: here, or (v9.32.0) in another space. */
  onThreadOpen?: (thread: BorrowedThread) => void
  /** Build a graph seeded on a cited paper (graph-free answers only). */
  onPaperSeed?: (nodeId: string, refProvider?: Provider) => void
  /** Open a paper from a read chip (v9.91.0): its Reader for "full text",
   *  its cards for "summary"; `url`, its page, for when it can't be had;
   *  `title`, for the "Opening …" toast (v10.21.0). */
  onPaperRead?: (
    nodeId: string,
    tool: 'reader' | 'cards',
    refProvider?: Provider,
    url?: string,
    title?: string,
  ) => void
  /** The selected backend, so a citation from the other one says so. */
  provider?: Provider
  onEnlarge: (figure: AnswerFigure) => void
  /** ✦ on an answer's figure (v10.11.0): ask Nova to make it interactive.
   *  Absent while Nova is answering, and the cards offer no ✦. */
  onInteractive?: (figure: AnswerFigure) => void
  /** Continue in Skylab (the hand-off, 2026-12-27): open the notebook this
   *  answer offers, with the chat beside it. Absent in Skylab itself. */
  onContinueInSkylab?: () => void
  /** Light a ⟦quote⟧ of the paper being read (the Reader's, v8.45.0). */
  onQuote?: (quote: string) => void
  /** Open one of the course's lessons from a lesson step (v9.71.0). */
  onConcept?: (nodeId: string) => void
  /** Which of this turn's beats is lit, when its answer is a lecture. */
  activeBeat?: number | null
  /** Light one of this turn's beats (undefined = beats render unclickable). */
  onBeatClick?: (index: number, beat: Beat) => void
  /** Step from the lit beat to the one before or after (v8.50.0, the
   *  Reader's guided read): shows Back / Next on it. */
  onBeatStep?: (index: number, step: -1 | 1) => void
  /** Send this turn's question to the other assistant — only wired when a
   *  model chose this one, so a reader's own choice carries no offer. */
  onReroute?: () => void
  /** Where this question was asked (v9.0.0): `General`, or a paper and its
   *  tool. Shown on the question; absent, nothing is. */
  tagLabel?: string
  /** The tag's tooltip: where it was asked, and where a click goes. */
  tagHint?: string
  /** Go where it was asked (undefined: the tag is plain text). */
  onTagOpen?: () => void
  /** The router placed this question elsewhere (v9.0.0, stage 4b), or it was
   *  edited from elsewhere (2026-12-29): ask it
   *  where it was typed instead, named by `label`, `hint` its tooltip. */
  askInstead?: { label: string; hint: string; onAsk: () => void }
  /** Edit this question and send it again, the chat cut at it (undefined:
   *  not editable now). Given the edited words, and whether to ask it here,
   *  where the reader is, rather than where it was asked (`editHere`). */
  onEdit?: (body: string, askHere: boolean) => void
  /** The reader is somewhere other than where this question was asked
   *  (v9.59.0): the edit box offers **Chat from current page**. */
  editHere?: boolean
  /** Its index in the chat, so the panel can find it again however the chat
   *  is filtered (`data-turn`). */
  turn?: number
  /** ⚡ Quick response: stop this working answer's search and answer now
   *  (v8.30.0). Offered only while it is still searching, before prose. */
  onQuick?: () => void
  /** The seed of the graph currently on screen, so a turn from another one can
   *  say which. Undefined graph-free, where nothing is on screen to differ. */
  /** Whether this turn's beats are expanded. */
  beatsOpen?: boolean
  /** Fold or unfold this turn's beats (undefined = not a lecture turn). */
  onToggleBeats?: () => void
  /** More of the answer came out (v10.41.1): it is paced on screen, so it
   *  grows after its text has arrived, and the transcript has to follow. */
  onReveal?: () => void
}) {
  const clickable = !!onActivate
  const beats = message.beats ?? []
  // A question's `@` attachments (v8.29.0) ride on its leading `Attached:`
  // line; read them back into chips and show only the reader's own words.
  const { attached, body: whole } =
    message.role === 'user' ? splitAttached(message.text) : { attached: [], body: message.text }
  // An answer that lands all at once still comes out word by word (v10.41.1).
  const {
    shown: body,
    revealing,
    fading,
  } = useReveal(
    whole,
    message.role === 'assistant' && (!!working || (!!message.unfinished && !message.failed)),
    message.startedAt,
  )
  useLayoutEffect(() => {
    if (fading) onReveal?.()
  }, [body, fading, onReveal])
  // Editing the question in place: the draft while it is open, null shut.
  const [draft, setDraft] = useState<string | null>(null)
  // Ask the edit here instead of where it was asked: off each time the box
  // opens, so the tag stays unless the reader says otherwise.
  const [askHere, setAskHere] = useState(false)
  const editing = draft !== null && !!onEdit
  const resend = () => {
    const edited = draft?.trim()
    if (!edited || !onEdit) return
    setDraft(null)
    onEdit(edited, !!editHere && askHere)
  }
  // Focused once, as it opens, with the caret at the end ready to fix the
  // typo — never again per render, or a streaming answer would pull focus
  // back here on every token.
  const editField = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const field = editField.current
    if (!editing || !field) return
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
  }, [editing])
  const borrowed = (title: string) =>
    message.borrowedThreads?.find((thread) => thread.title === title)
  // What a listed item opens (v9.33.0): a paper as its `[n]` would — the
  // spotlight on a turn asked over a graph, a thread of its own on one asked
  // without — and a source through the turn's `[Sn]` index.
  const found: FoundActions = {
    onPaper:
      message.graph && onRefClick
        ? (paper) => onRefClick(paper.node_id)
        : onPaperSeed
          ? (paper, refProvider) => onPaperSeed(paper.node_id, refProvider ?? provider)
          : (paper) => {
              if (paper.url) window.open(paper.url, '_blank', 'noreferrer')
            },
    onRead: onPaperRead
      ? (paper, detail, refProvider) =>
          onPaperRead(
            paper.node_id,
            detail === 'full' ? 'reader' : 'cards',
            refProvider ?? provider,
            paper.url,
            paper.title,
          )
      : undefined,
    sourceRefs: message.sourceRefs,
    onConcept,
  }
  // What the turn's source searches found, for its `[Sn, p.N]` to light.
  const sourcePassages = useMemo(() => passagesBySource(message.trace), [message.trace])
  // The grounding line's list, folded shut until asked for.
  const [groundingOpen, setGroundingOpen] = useState(false)
  const lectureHeader =
    message.role === 'assistant' && (message.routedTo === 'lecture' || beats.length > 0)
  const quickHeader = message.role === 'assistant' && !!message.quickResponse
  // Still being written, by whichever engine is writing it.
  const writing = !!message.unfinished && !message.failed
  const metadata = (
    <>
      {(() => {
        // What the turn was scoped to, when that was anything other than
        // "what you were looking at": the message's ask ("the references,
        // 2010–2019 · 12 papers") or the hand-picked selection. The one
        // place the priority list is visible in the transcript, so a reader
        // can tell why an answer covered what it did — and why a filtered-out
        // paper turned up anyway.
        const scoped = message.scope ? describeScope(message.scope) : null
        return scoped ? <div className="chat-scoped">Scoped to {scoped}</div> : null
      })()}
      {message.routedTo && (
        // Which assistant answered, and the offer of the other. This line is
        // what makes routing by model acceptable at all: a misroute costs one
        // click rather than a wrong answer the reader has to notice and work
        // around. It stays on a correction (v9.72.0), so the reader can
        // switch back and forth; it is absent only where no choice between
        // the two was made.
        <div className="chat-routed">
          {/* Present tense while it is still being written (v9.72.0): the
              offer shows the moment the route is known. */}
          <span>
            {writing ? 'Answering' : 'Answered'} as a{' '}
            {message.routedTo === 'lecture' ? 'lecture' : 'question'}
          </span>
          {onReroute && (
            <button
              type="button"
              className="chat-reroute"
              onClick={(event) => {
                event.stopPropagation()
                onReroute()
              }}
              title={`${writing ? 'Stop, and ' : ''}${
                message.routedTo === 'lecture'
                  ? 'ask this as a question instead'
                  : 'ask for a lecture on this instead'
              }`.replace(/^a/, 'A')}
            >
              {message.routedTo === 'lecture'
                ? 'Answer as a question instead'
                : 'Answer as a lecture instead'}
            </button>
          )}
        </div>
      )}
    </>
  )
  const timer =
    message.role === 'assistant' ? (
      <ResponseTimer
        startedAt={message.startedAt}
        respondedIn={message.respondedIn}
        running={!!working}
      />
    ) : null
  return (
    <div
      className={`chat ${message.role}${clickable ? ' clickable' : ''}${active ? ' active' : ''}`}
      data-turn={turn}
      // Letting go of a highlight (the chat's menu, v9.35.0) isn't a click
      // on the answer: it would re-light its papers under the menu.
      onClick={
        onActivate
          ? () => {
              if (window.getSelection()?.isCollapsed === false) return
              onActivate()
            }
          : undefined
      }
    >
      {lectureHeader || quickHeader ? (
        <div className="chat-lecture-header">
          <div className="chat-lecture-meta">
            {quickHeader ? (
              <span
                className="chat-quick-response"
                title="Answered from the model's own knowledge."
              >
                <svg
                  className="quick-bolt"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M13.5 2 5 13.5h6L9.5 22 19 9.5h-6.2L13.5 2Z" />
                </svg>
                Quick response
              </span>
            ) : (
              metadata
            )}
          </div>
          {timer}
        </div>
      ) : (
        timer
      )}
      {tagLabel &&
        (onTagOpen ? (
          <button
            type="button"
            className="chat-tag"
            onClick={(event) => {
              event.stopPropagation()
              onTagOpen()
            }}
            title={tagHint}
            aria-label={tagLabel}
          >
            <TagText label={tagLabel} />
          </button>
        ) : (
          <span className="chat-tag" title={tagHint ?? tagLabel}>
            <TagText label={tagLabel} />
          </span>
        ))}
      {tagLabel && askInstead && (
        // The router's choice of place is visible and correctable, as its
        // choice of lecture or answer is: one click asks it where it was
        // typed, beside the answer it got where it was placed.
        <button
          type="button"
          className="chat-tag-instead"
          onClick={(event) => {
            event.stopPropagation()
            askInstead.onAsk()
          }}
          title={askInstead.hint}
          // Said whole: the spans' edge spaces drop out of a computed name.
          aria-label={`Ask from ${askInstead.label} instead`}
        >
          {/* One line like the tag above it: the title gives way, never
              "› Citation Graph instead" (Patrick: wrapped, it centred into a
              ragged block in a narrow dock). The tooltip has it whole. */}
          <span className="chat-tag-tool">Ask from </span>
          <TagText label={askInstead.label} />
          <span className="chat-tag-tool"> instead</span>
        </button>
      )}
      <AttachedChips
        chips={attached.map((item, index) => {
          const thread = item.kind === 'thread' ? borrowed(item.title) : undefined
          return {
            key: `${item.kind}:${index}`,
            kind: item.kind,
            title: item.title,
            onOpen: thread && onThreadOpen ? () => onThreadOpen(thread) : undefined,
          }
        })}
      />
      {/* The chips above already name (and open) the chats a question
          attached; this line stays for turns from before them. */}
      {!!message.borrowedThreads?.length && attached.length === 0 && (
        <div className="chat-borrowed">
          Context from{' '}
          {message.borrowedThreads.map((thread) =>
            onThreadOpen ? (
              <button
                type="button"
                key={thread.id}
                onClick={(event) => {
                  event.stopPropagation()
                  onThreadOpen(thread)
                }}
              >
                {thread.title}
              </button>
            ) : (
              <span key={thread.id}>{thread.title}</span>
            ),
          )}
        </div>
      )}
      {/* Library-chat retrieval summary (graph-free mode). */}
      {message.retrieve && (
        <div className="chat-trace">
          <div className={`trace-line ${message.retrieve.found ? '' : 'fail'}`}>
            📚 Searched your library
            <em>
              {message.retrieve.found
                ? `${message.retrieve.found} passage${message.retrieve.found > 1 ? 's' : ''}`
                : 'nothing'}
            </em>
            {message.retrieve.sources.length > 0 && (
              <span className="trace-srcs"> from {message.retrieve.sources.join(', ')}</span>
            )}
          </div>
        </div>
      )}
      {message.trace && message.trace.length > 0 && (
        <TraceBlock
          trace={message.trace}
          working={!!working}
          onQuick={!body ? onQuick : undefined}
          actions={found}
          figures={message.figures}
        />
      )}
      {message.failed && !message.text && (
        <div className="chat-failed" role="status">
          <span className="chat-failed-msg">⚠ {message.failed}</span>
          {onRetry && (
            <button
              type="button"
              className="chat-retry"
              onClick={(event) => {
                event.stopPropagation()
                onRetry()
              }}
            >
              Try again
            </button>
          )}
        </div>
      )}
      {(!lectureHeader || quickHeader) && metadata}
      {beats.length > 0 && (
        // A lecture delivered as this answer, behind its own caret. Twelve
        // beats are fine as the newest thing on screen and unusable as the
        // third lecture you have scrolled past — and the Lecture section that
        // could once fold them away is gone (v7.21.0), so the turn folds
        // itself. Which one is open is decided by the caller: the newest
        // lecture, until the reader says otherwise.
        <div className="chat-beats" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={`beats-toggle${beatsOpen ? ' open' : ''}`}
            onClick={onToggleBeats}
            aria-expanded={!!beatsOpen}
            title={beatsOpen ? 'Fold this lecture away' : 'Show this lecture'}
          >
            <span className="beats-caret" aria-hidden="true">
              ▸
            </span>
            {beats.length} beat{beats.length > 1 ? 's' : ''}
          </button>
          {/* Kept mounted rather than unmounted: a folded lecture keeps its
              beats' figures loaded, so unfolding it is instant rather than a
              flash of re-fetched images. */}
          <Fold open={!!beatsOpen} keepMounted>
            <BeatList
              beats={beats}
              activeBeat={activeBeat ?? null}
              sourceRefs={message.sourceRefs}
              onBeatClick={(index, beat) => onBeatClick?.(index, beat)}
              onStep={onBeatStep}
              onRefClick={onRefClick}
              onEnlarge={onEnlarge}
              onInteractive={onInteractive}
            />
          </Fold>
        </div>
      )}
      {editing ? (
        <form
          className="chat-edit"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault()
            resend()
          }}
        >
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            // As the ask bar: Enter sends, Shift+Enter is a new line, and
            // Esc puts the question back as it was.
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                resend()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setDraft(null)
              }
            }}
            ref={editField}
            rows={Math.min(8, Math.max(2, (draft ?? '').split('\n').length))}
            spellCheck
            autoCorrect="on"
            aria-label="Edit your question"
          />
          <div className="chat-edit-actions">
            {editHere && (
              <span className="chat-edit-here" title={EDIT_HERE_HINT}>
                <Switch checked={askHere} label={EDIT_HERE_LABEL} onChange={setAskHere}>
                  {EDIT_HERE_LABEL}
                </Switch>
              </span>
            )}
            {/* Each button carries its word and an icon; a narrow chat shows
                the icon alone (teacher.css), named by its aria-label. */}
            <button
              type="button"
              className="chat-retry chat-edit-button"
              onClick={() => setDraft(null)}
              title="Put the question back as it was"
              aria-label="Cancel"
            >
              <span className="chat-edit-word">Cancel</span>
              <span className="chat-edit-icon" aria-hidden="true">
                ✕
              </span>
            </button>
            <button
              type="submit"
              className="chat-retry chat-resend chat-edit-button"
              disabled={!draft?.trim()}
              title="Send the edited question in place of this one and its answer"
              aria-label="Resend"
            >
              <span className="chat-edit-word">Resend</span>
              <span className="chat-edit-icon">
                <SendGlyph />
              </span>
            </button>
          </div>
        </form>
      ) : (
        (() => {
          if (!body) {
            // Waiting on the first token, with nothing else yet to show. The
            // same hopping dots the send button and a generating lecture use —
            // one "working" rhythm across the panel, rather than a static `…`
            // here and a cascade everywhere else.
            return message.role === 'assistant' &&
              streaming &&
              !message.failed &&
              !message.trace?.length &&
              !message.retrieve &&
              beats.length === 0 ? (
              <HopDots label="Thinking" />
            ) : (
              ''
            )
          }
          // Interleave the prose with the figures the agent placed via
          // <<FIG n>> markers; unplaced figures fall back to the end.
          const { parts, leftover } = splitAnswer(body, message.figures)
          return (
            <>
              {parts.map((part, index) =>
                typeof part === 'string' ? (
                  message.role === 'assistant' ? (
                    // Agent prose: full Markdown + math + clickable [n] citations.
                    <AnswerMarkdown
                      key={index}
                      text={part}
                      graphRefs={message.graphRefs}
                      sourceRefs={message.sourceRefs}
                      sourcePassages={sourcePassages}
                      paperRefs={message.paperRefs}
                      onRefClick={onRefClick}
                      onPaperSeed={onPaperSeed}
                      provider={provider}
                      onQuote={onQuote}
                      fading={fading}
                    />
                  ) : (
                    // The user's own question — plain text, math typeset, no Markdown.
                    <span key={index}>
                      <MathText>{part}</MathText>
                    </span>
                  )
                ) : (
                  <div key={index} className="chat-figs chat-figs-inline">
                    <FigCard figure={part} onEnlarge={onEnlarge} onInteractive={onInteractive} />
                  </div>
                ),
              )}
              {leftover.length > 0 && !revealing && (
                <div className="chat-figs">
                  {leftover.map((figure, index) => (
                    <FigCard
                      key={index}
                      figure={figure}
                      onEnlarge={onEnlarge}
                      onInteractive={onInteractive}
                    />
                  ))}
                </div>
              )}
              <AnswerVisuals visuals={message.visuals} />
              {message.skylabOffer && onContinueInSkylab && !working && !revealing && (
                <button
                  type="button"
                  className="chat-skylab-offer"
                  onClick={(event) => {
                    event.stopPropagation()
                    onContinueInSkylab()
                  }}
                  title={
                    message.skylabOffer.existing
                      ? `Open ${message.skylabOffer.notebook} in Skylab with this chat beside it; Nova starts on it there`
                      : `Make ${message.skylabOffer.notebook} in Skylab and open it with this chat beside it; Nova starts on it there`
                  }
                >
                  <SkylabIcon size={16} />
                  Continue in Skylab:{' '}
                  <span className="chat-skylab-offer-name">
                    {offerName(message.skylabOffer.notebook)}
                  </span>
                </button>
              )}
            </>
          )
        })()
      )}
      {onEdit && !editing && (
        <button
          type="button"
          className="chat-edit-open"
          onClick={(event) => {
            event.stopPropagation()
            setAskHere(false)
            setDraft(body)
          }}
          title="Edit this question and send it again (replaces its answer)"
          aria-label="Edit question"
        >
          ✎
        </button>
      )}
      {(() => {
        // Under the finished answer, not beneath one still coming out.
        if (revealing) return null
        // The grounding line replaces the old cited-papers footer: same job,
        // but it counts what the answer actually cited (sources included) and
        // is honest when nothing grounded it. Old saves have no provenance —
        // fall back to the footer they were rendered with.
        // A lecture has no `provenance` — the backend's record counts tool
        // calls, and a lecture makes none. Its own grounding line comes from
        // the scope it narrated, which is the honest equivalent: an answer
        // says what it cited, a lecture says what it covered. The two use the
        // same class so they read alike.
        if (beats.length > 0) {
          return message.graph ? (
            <div className="chat-cited">narrated {message.graph.nodes} papers ✦</div>
          ) : null
        }
        if (!message.provenance) {
          return message.cited && message.cited.length > 0 ? (
            <div className="chat-cited">grounded in {message.cited.length} paper(s) ✦</div>
          ) : null
        }
        const line = provenanceLine(message.provenance)
        if (!line) return null
        // What the line counts, when the turn carries it (v9.33.0): the line
        // becomes the toggle, and the list folds open under it.
        const { papers = [], sources = [], pages = [], lessons = [] } = message.provenance
        if (papers.length + sources.length + pages.length + lessons.length === 0)
          return <div className="chat-cited">{line} ✦</div>
        return (
          <div className="chat-cited">
            <FoundToggle open={groundingOpen} onToggle={() => setGroundingOpen((prev) => !prev)}>
              {line} ✦
            </FoundToggle>
            <FoundList
              open={groundingOpen}
              papers={papers}
              sources={withCitedPassages(sources, sourcePassages)}
              pages={pages}
              lessons={lessons}
              actions={found}
            />
          </div>
        )
      })()}
    </div>
  )
}
