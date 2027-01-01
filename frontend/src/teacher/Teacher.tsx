import { newDockChat, openChat, openTag, selectScope } from '../store/workspace'
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The unified assistant — a slim shell around one conversation, rendered in
 * two shapes and at two capability levels. The shapes:
 *   • `landing` — no graph yet, so the chat owns the whole body as a centred
 *     column. This is the app's front door, and needs neither a graph nor an
 *     uploaded library to be useful.
 *   • docked — a graph is open, so it collapses to a resizable side panel
 *     beside the map.
 * The capability, independently:
 *   • No graph → the researcher, seedless: the literature plus whatever
 *     sources the reader has uploaded.
 *   • A graph is open → the streaming lecture + agentic Q&A over it.
 *
 * **The two shapes are one component instance, deliberately.** The shell keeps
 * it at a single position in the tree and only swaps the `landing` flag, so
 * entering graph mode collapses the chat into the panel without remounting —
 * the conversation, its scroll position and its run state all survive. That
 * is the whole point of clicking a cited paper: the answer you were reading is
 * still there when its graph arrives. (`epoch`, which the parent keys on, no
 * longer bumps on a graph load for the same reason — only Home and a session
 * restore remount.)
 *
 * **Docked, the panel is a stack of folding sections** (v7.10.0): *Lectures*
 * — the four mode buttons and whichever lecture is shown — and *Chat*, the
 * conversation, whose caret row also carries every control that binds the ask:
 * the 🎓/📚 scope pickers and the 🔍/▽ search controls, because those scope
 * the researcher answering there rather than the lecturer above.
 * Before this the two shared one scroll and took turns: playing a lecture hid
 * the chat, asking a question hid the lecture. Sections let a reader keep a
 * lecture open and ask about it. With no graph there is nothing to divide, so
 * the conversation simply is the panel.
 *
 * **The ask bar itself holds nothing but the question** (v7.11.0). Those four
 * controls all used to sit inside the pill, which made the one thing you came
 * here to use — a box to type in — read as a toolbar with a text field wedged
 * in it. Without a graph they moved out to a chip row directly beneath the
 * bar; with one, up to the Chat row above it. Either way they stay adjacent to
 * the ask they modify, and the bar goes back to looking like a bar.
 *
 * The conversation itself lives in the store (transcript slice) and the
 * stream orchestration in useConversation; this component owns only what it
 * alone renders — the input box, the section folds, the scope picker's data,
 * the lightbox. A restored session's transcript arrives via the store, no
 * seeding props needed.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AnimationEvent, CSSProperties, FormEvent, KeyboardEvent, PointerEvent } from 'react'
import {
  DEFAULT_SEARCH_OPTIONS,
  type AnswerFigure,
  type Beat,
  type BorrowedThread,
  type ChatMsg,
  type MentionPaper,
  type Provider,
  type SearchOptions,
  type TurnTag,
  routeMessage,
  routePlace,
  routeReaderMessage,
} from '../api'
import { askAt } from '../assistant/askAt'
import { stopChat } from '../assistant/inFlight'
import { askOnArrival, takeArrival, type Arrival } from '../assistant/pendingAsk'
import { tagPlace } from '../assistant/tagPlace'
import { requestSourceReader } from '../library/sourceRequest'
import { requestSkylabHandoff } from '../skylab/handoff'
import { keepChatInView } from '../assistant/keepChatInView'
import { launcherBox, sendLauncherHome, sendLauncherTo } from '../assistant/launcherBox'
import { besideLauncher, clampSpot, launcherInWindow, spotStyle, type FloatSpot } from './floatSpot'
import { useAppDispatch, useAppSelector } from '../store'
import {
  failedTurnDropped,
  selectChatKey,
  selectConversation,
  turnsDroppedFrom,
} from '../store/transcript'
import { passageMessage, quotedMessage, type PassageQuote } from '../assistant/askAssistant'
import SelectionMenu from '../selection/SelectionMenu'
import { selectionText } from '../selection/formulas'
import { useTextSelection } from '../selection/useTextSelection'
import DockChatPicker from '../assistant/DockChatPicker'
import type { DockExplorations } from '../assistant/DockExplorationPicker'
import { anchorTurn, takeTurnAnchor, useTurnTags } from '../assistant/useTurnTags'
import TagFilter, {
  chatFilter,
  chatFilterSet,
  tagKey,
  type TagChoice,
} from '../assistant/TagFilter'
import { conceptsLit, highlightSet, passagesLit } from '../store/highlight'
import { answerLight, beatLight } from '../reader/askReader'
import { questionPassage } from '../reader/passages'
import { placePhrase, placeToolName, shownPlace, tagLabel, tagThread } from '../store/chats'
import { acrossTag, explorationChats, paperTag, sameTag } from '../store/chats'
import {
  chatChoices,
  chatChoicesSet,
  knowledgeOpened,
  threadSourceId,
  threadTool,
  type ThreadRecord,
} from '../store/explorations'
import { useCourseView } from '../knowledge/assistant/useCourseView'
import { useReaderView } from '../reader/useReaderView'
import { useSkylabView } from '../skylab/useSkylabView'
import { PaperRefContext } from './transcript/paperRefContext'
import { CodeActions, CodeActionsContext } from '../skylab/notebook/CodeActions'
import { conversationHistory } from './history'
import ChatBelow from './ChatBelow'
import HopDots from './HopDots'
import ComposerNotes from './ComposerNotes'
import SourcePicker from './SourcePicker'
import { useSourceScope } from './useSourceScope'
import SearchControls from '../search/SearchControls'
import { useDirectSearch } from '../search/useDirectSearch'
import { ID_RE } from '../graph/model'
import MentionSuggestions from '../mentions/MentionSuggestions'
import AttachedChips from '../mentions/AttachedChips'
import {
  attachedMessage,
  attachmentKey,
  splitAttached,
  withAttachment,
  withBody,
  withoutMention,
} from '../mentions/attachments'
import { mentionText, readMessage, threadLabel } from '../mentions/parse'
import { requestChatOpen, useOtherSpaceChats } from '../mentions/spaceChats'
import type { MentionChoice } from '../mentions/parse'
import { useMentionSuggestions } from '../mentions/useMentionSuggestions'
import { DRAFT_EVENT, draftWaiting, takeDraft } from './composerDraft'
import ModelPicker from './ModelPicker'
import { useFeatureReady } from '../setup/readiness'
import Lightbox from '../figures/Lightbox'
import { chosenFigure, interactiveMessage } from '../figures/interactive'
import { openPaperAt } from '../figures/openFigure'
import ChatMessage from './transcript/ChatMessage'
import { useConversation } from './useConversation'
import { useResizablePanel } from '../ui/useResizablePanel'
import { useTheme } from '../ui/theme'
import { usePresence } from '../ui/usePresence'
import SendGlyph from '../ui/SendGlyph'
import { trackOpening } from '../ui/opening'
import './teacher.css'

/**
 * Whether the reader has asked the OS for less motion.
 *
 * The CSS entrances answer this with a `prefers-reduced-motion` block; the
 * composer's FLIP is scripted, so it has to ask directly. Read at call time,
 * never at module scope — this module is imported by tests running in the
 * node environment, where there is no `window` at all.
 *
 * @returns True when motion should be skipped.
 */
function prefersStill(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

/** Each chat's lecture folds the reader chose, by turn (see `toggleFold`),
 *  for the sitting: kept here because the panel remounts on every view. */
const lectureFolds = new Map<string, Record<number, boolean>>()
/** A stable empty fold record, for a chat with none chosen. */
const NO_FOLDS: Record<number, boolean> = {}

/** Where a passage highlighted in the chat is from, as its message says. */
const ANSWER_FROM = 'Nova’s answer'

/**
 * The chat's own highlight menu (v9.35.0): the Reader's three, over a
 * passage of one of Nova's answers.
 */
const ANSWER_MENU = [
  {
    action: 'explain',
    label: 'Explain',
    title: 'Ask Nova to explain this passage',
    verb: 'Explain',
  },
  {
    action: 'simplify',
    label: 'Simplify',
    title: 'Ask Nova to say this in plain words',
    verb: 'Simplify, in plain words,',
  },
  {
    action: 'chat',
    label: 'Chat',
    title: 'Ask Nova your own question about this passage',
    verb: '',
  },
] as const

/**
 * What a selection in the chat says, when it lies within one of Nova's
 * answers (formulas as LaTeX, as everywhere); nothing otherwise, which
 * `useTextSelection` reads as no selection. Your own turns are what you
 * wrote, so they get no menu (Patrick, 2026-12-09).
 *
 * @param range The selection's range.
 * @returns Its text, or '' outside an answer.
 */
function answerSelectionText(range: Range): string {
  const answerOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest('.chat.assistant')
  const answer = answerOf(range.startContainer)
  return answer && answer === answerOf(range.endContainer) ? selectionText(range) : ''
}

/** Where the docked assistant sits (v9.0.0): beside the view, or under it. */
export type AssistantDock = 'right' | 'bottom'

/** How long the panel takes to morph from one edge to the other, ms. */
const DOCK_MORPH_MS = 420

/** When a glide to the transcript's bottom is taken as landed if the
 *  browser never says (`scrollend` is missing in Safari): past any smooth
 *  scroll's length. */
const GLIDE_FALLBACK_MS = 900

/** Below this width the docked panel covers the view rather than squeezing
 *  it (teacher.css holds the same breakpoint). */
export const NARROW_QUERY = '(max-width: 900px)'

/**
 * The dock glyph: a window with its panel where the button would put it,
 * along an edge or floating clear of them (v9.15.0), so the button shows
 * where the assistant goes.
 *
 * @param props Component props.
 * @param props.to Where it moves the panel to.
 * @returns The inline glyph.
 */
function DockGlyph({ to }: { to: AssistantDock | 'float' }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" fill="none" stroke="currentColor" />
      {to === 'bottom' ? (
        <rect x="2.5" y="9" width="11" height="4" fill="currentColor" opacity="0.6" />
      ) : to === 'float' ? (
        <rect x="7.5" y="5" width="4.5" height="6" rx="1" fill="currentColor" opacity="0.6" />
      ) : (
        <rect x="9.5" y="3" width="4" height="10" fill="currentColor" opacity="0.6" />
      )}
    </svg>
  )
}

/**
 * How the floating window (v9.15.0) is drawn when it is still inside the
 * astronaut: shrunk to his width and centred on him. The pop-out keyframes
 * (`float-in` / `float-out`, teacher.css) read these.
 *
 * @param panel The floating panel.
 * @param from The astronaut's box on screen, or null when he's never been seen.
 */
function aimAtLauncher(panel: HTMLElement, from: ReturnType<typeof launcherBox>) {
  const body = panel.offsetParent
  if (!from || !body || !panel.offsetWidth) {
    // Nowhere to come from: the plain pop the stylesheet defaults to.
    for (const name of ['--float-dx', '--float-dy', '--float-scale'])
      panel.style.removeProperty(name)
    return
  }
  // Offsets, not the panel's own box: that is mid-animation, transformed.
  const bounds = body.getBoundingClientRect()
  const centreX = bounds.left + panel.offsetLeft + panel.offsetWidth / 2
  const centreY = bounds.top + panel.offsetTop + panel.offsetHeight / 2
  panel.style.setProperty('--float-dx', `${from.left + from.width / 2 - centreX}px`)
  panel.style.setProperty('--float-dy', `${from.top + from.height / 2 - centreY}px`)
  panel.style.setProperty('--float-scale', `${from.width / panel.offsetWidth}`)
}

/**
 * Render the assistant panel: the conversation and the ask form.
 *
 * @returns The docked, resizable assistant panel.
 */
export default function Teacher({
  collapsed = false,
  landing = false,
  onClose,
  dock = 'right',
  onDockChange,
  floating = false,
  onFloatChange,
  quote = null,
  onQuoteClear,
  skylab = false,
  sourceThread = null,
  explorations,
}: {
  /** The thread of the library source whose home is open in front of the
   *  shell (2026-12-22; the library's viewer before it, v9.31.0): its view
   *  wins over the paper's behind it, as Skylab's does. */
  sourceThread?: ThreadRecord | null
  /** Hidden (but kept mounted, so the conversation survives) when collapsed. */
  collapsed?: boolean
  /**
   * This is the landing surface, not a docked side panel: no graph is open, so
   * the conversation gets the whole body as a centred column. Deliberately the
   * *same component instance* as the docked panel — the shell keeps it at one
   * position in the tree and only swaps this flag, so entering graph mode
   * collapses the chat into the side panel without remounting it, and the
   * answer you were reading keeps its scroll position.
   */
  landing?: boolean
  /** Collapse the panel (the header ✕). */
  onClose?: () => void
  /** Which edge it docks against beside a view (v9.0.0). */
  dock?: AssistantDock
  /** Move it to the other edge (the header's dock button). */
  onDockChange?: (dock: AssistantDock) => void
  /** A window over the view instead (v9.15.0), popping out of the
   *  astronaut; `dock` is the edge it goes back to. */
  floating?: boolean
  /** Pop it out, or dock it again (the header's other button). */
  onFloatChange?: (floating: boolean) => void
  /** A passage a highlight's Chat attached to the bar (the course's or the
   *  Reader's), with a `seq` that changes each time one is attached. */
  quote?: (PassageQuote & { seq: number }) | null
  /** Let go of the attached passage (its ✕, or sent). */
  onQuoteClear?: () => void
  /** Skylab is on screen (v9.21.0): Nova docks beside it, asking about the
   *  note or notebook open there, ahead of the paper's view behind it. */
  skylab?: boolean
  /** The shell's explorations, for the docked header's breadcrumb
   *  (`Exploration ▾ › Chat ▾`, v9.24.0). */
  explorations?: DockExplorations
}) {
  const chat = useAppSelector((state) => selectConversation(state).chat)
  // The graph on screen, so a turn answered over a different one can say which.
  const subject = useAppSelector((state) =>
    state.explorations.byId[state.explorations.activeId]?.threads.find(
      (thread) => thread.id === state.transcript.activeKey,
    ),
  )
  // The view it is docked beside, and what that view lends it (v9.0.0, one
  // assistant): the course's and the Reader's asking, words and passages
  // (`assistant/views`). The Citation Graph's and a chat's asking are this
  // panel's own (`useConversation`), so their view is null here.
  // Skylab (v9.21.0) is in front of whatever paper is open: its view wins,
  // and the paper's views stand down meanwhile.
  const tool = landing || skylab || sourceThread ? null : threadTool(subject)
  // An open source's tool, when it's in front: its Knowledge Graph lends the
  // course's view, its home and Reader the Reader's.
  const sourceTool = skylab || !sourceThread ? null : sourceThread.tool
  const course = useCourseView(
    tool === 'knowledge' ? subject : sourceTool === 'knowledge' ? sourceThread! : undefined,
  )
  const reader = useReaderView(tool === 'reader' ? subject : undefined)
  const shellProvider = useAppSelector((state) => state.workspace.provider)
  const skylabView = useSkylabView(skylab, shellProvider)
  // A source's home and its Reader lend Nova the source alike: the Reader's
  // view, on the source's thread (`reader/useReaderView`).
  const sourceView = useReaderView(
    sourceTool && sourceTool !== 'knowledge' ? sourceThread! : undefined,
  )
  const view = skylabView ?? sourceView ?? course ?? reader
  const passages = view?.passages
  // The default scope's size — the selection, else what passes the filters
  // (`scope/resolve.ts`'s last two rungs; the message's rung is per turn).
  const scopeCount = useAppSelector((state) => selectScope(state).nodes.length)
  // How many nodes the user has hand-picked on the graph (alt-drag / shift-click)
  // to scope the teacher; 0 means it grounds in every paper passing the filters.
  const pickedCount = useAppSelector((state) => state.workspace.selectedNodeIds.length)
  const {
    hasGraph,
    asking: conversing,
    error,
    activeChat,
    activeChatBeat,
    onChatBeatClick,
    onChatBeatStep,
    onChatClick,
    onRefClick,
    onPaperSeed: seedPaper,
    provider,
    send,
    reroute,
    retryAnswer,
    quickAnswer,
    stopAsk,
  } = useConversation()
  // Asking the router where a message is about (stage 4b) is part of
  // answering it: the bar is busy, as it is while the router picks a
  // lecture or an answer.
  const [placing, setPlacing] = useState(false)
  const asking = conversing || placing
  // **Seen at once** (Patrick, 2026-10-30): a question's turns appear only
  // once it is routed (where it is about, then lecture or answer, or guide
  // or answer in the Reader), a server round trip each, and until then the
  // chat showed nothing on Enter. So the question and a thinking answer
  // stand in from the moment it is sent, until the chat grows (its turns
  // arrived) or the ask settles (it failed, or went to another view).
  const [pending, setPending] = useState<{ question: string; at: number; id: number } | null>(null)
  const pendingId = useRef(0)
  const awaiting = (question: string, work: unknown) => {
    const id = ++pendingId.current
    setPending({ question, at: chat.length, id })
    void Promise.resolve(work).finally(() =>
      setPending((current) => (current?.id === id ? null : current)),
    )
  }
  const waiting = pending !== null && chat.length === pending.at
  // The turn being answered: the last, and still unfinished. Being last is
  // not enough, because the bar is busy before the new turns exist (while
  // the router places the question, or picks a lecture): the previous
  // answer was last then, and its finished steps unfolded as "Working" and
  // folded again as the new turns arrived (Patrick, 2026-10-30).
  const isLive = (message: ChatMsg, index: number) =>
    index === chat.length - 1 && !!message.unfinished && !message.failed
  /**
   * Whether a question's answer is the one still being written.
   *
   * @param index The question's turn.
   * @returns True while the turn after it is live.
   */
  const answering = (index: number) => {
    const answer = chat[index + 1]
    return !!answer && isLive(answer, index + 1)
  }

  // The other chats in this exploration (`store/chats`), offered as `@` rows
  // above the paper results so a question can carry one along. The chat on
  // screen is the active one, or beside a graph the dock's (v9.0.0).
  const explorationRecord = useAppSelector(
    (state) => state.explorations.byId[state.explorations.activeId],
  )
  const activeKey = useAppSelector(selectChatKey)
  // Docked with no chat to talk in: the exploration's only chat found a
  // paper and went (`chats.searchOnly`). The panel offers Start chatting.
  const noChat = !landing && !activeKey
  // A question sent with no chat, waiting for the chat it started.
  const queuedAsk = useRef<string | null>(null)
  // A passage of one of Nova's own answers, attached to the bar by the
  // chat's highlight menu (v9.35.0): the shell holds a tool's passage
  // (`quote`), and this one is the chat's own, so it lives here. Either
  // shows over the bar; the chat's wins, being the more recent pick.
  const [chatQuote, setChatQuote] = useState<(PassageQuote & { seq: number }) | null>(null)
  const attachedQuote = chatQuote ?? quote
  const clearQuote = () => {
    setChatQuote(null)
    onQuoteClear?.()
  }
  // It belongs to the chat it came from: switching chats lets go of it.
  useEffect(() => setChatQuote(null), [activeKey])
  const siblingThreads = useMemo(
    () =>
      explorationRecord
        ? explorationChats(explorationRecord)
            .filter((entry) => entry.key !== activeKey)
            .map((entry) => ({ id: entry.key, title: entry.label }))
        : [],
    [explorationRecord, activeKey],
  )
  // Leaving a full-screen chat for a paper's view, from the chat itself (a
  // tag, an answer's link, a placed lecture, a paper opened): the dock opens
  // there, so the conversation stays in view (`assistant/keepChatInView`).
  const leaving = () => {
    if (landing) keepChatInView()
  }
  const onPaperSeed = (...args: Parameters<typeof seedPaper>) => {
    // Except a chat only used to find the paper: it goes once the paper
    // opens (`chats.searchOnly`), and there's no conversation to keep.
    if (!chat.every((turn) => turn.role !== 'user' || turn.searched)) leaving()
    seedPaper(...args)
  }
  // A read chip (v9.91.0): "full text" opens the paper's Reader, "summary"
  // its cards, the abstract, in its thread here (the one on screen too) or
  // one of its own; a paper that can't be had opens its page.
  const onPaperRead = (
    nodeId: string,
    surface: 'reader' | 'cards',
    refProvider?: Provider,
    url?: string,
    title?: string,
  ) => {
    leaving()
    // "Opening …" in the corner meanwhile (v10.21.0), in Nova's blue.
    trackOpening(
      title ? `“${title}”` : 'the paper',
      'var(--accent)',
      dispatch(openPaperAt(nodeId, refProvider ?? provider, surface)),
    ).catch(() => {
      if (url) window.open(url, '_blank', 'noreferrer')
    })
  }
  const tags = useTurnTags(activeKey, landing, leaving)
  // Where a question asked here is tagged (v9.0.0): the view's paper and tool,
  // the Citation Graph's, or General. An answer is this view's to retry,
  // re-ask or light when its question was asked here: the chat also holds
  // turns asked beside other views, which need their own context.
  // Without a view of its own (the graph, the cards, Criticisms), a paper
  // whose graph is loaded asks over that graph, as `useConversation` stamps it.
  const screenTag: TurnTag | undefined = view
    ? view.tag
    : hasGraph && subject?.identity
      ? paperTag(subject, 'graph')
      : undefined
  const owns = (index: number) => sameTag(chat[index - 1]?.tag, screenTag)
  // A view's own provider, for the papers its searches find.
  const viewProvider = view?.provider ?? 's2'
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const dispatch = useAppDispatch()
  // No AI model set up (v9.45.0): the landing bar is a search box — every
  // message searches the provider (`/api/search`'s keyless path) — and the
  // pickers that steer Nova's answers stand aside. Docked, the panel is
  // folded away for good (App.tsx), so only the landing shape needs this.
  const nova = useFeatureReady('nova')
  // Which uploaded sources the assistant may search (the 📚 picker), shared
  // with the Knowledge Graph's assistant since v8.25.0: `useSourceScope`.
  const sources = useSourceScope(activeKey)
  const libraryItems = sources.items
  // The papers picked from the `@` dropdown in the message being composed,
  // keyed by the text inserted for each. A ref rather than state because
  // nothing renders from it — it is read once, at send — and re-rendering the
  // composer on every pick would fight the textarea's own caret handling.
  const resolvedMentions = useRef<Map<string, MentionPaper>>(new Map())
  // What the `@` picks attached, as chips over the bar (v8.29.0) rather than
  // titles spliced into the question — the reader couldn't tell where an
  // inline `@Title` ended and their own words began. Sent as the message's
  // leading `Attached:` line (`mentions/attachments.ts`).
  const [attached, setAttached] = useState<MentionChoice[]>([])
  // Docked over a graph, `@` looks nothing up (v8.28.0): no provider
  // lookups, so no quick search on a bare `@words` either — finding papers is
  // the General chat's job. Since v8.29.0 it does offer the papers already on
  // the graph, matched locally, below the chats: naming one of those isn't a
  // search, it's pointing, and the question then grounds in it first.
  const graphNodes = useAppSelector((state) => state.workspace.graph?.nodes)
  const foundNodes = useAppSelector((state) => state.workspace.discoveredNodes)
  const graphPapers = useMemo(
    (): MentionPaper[] =>
      [...(graphNodes ?? []), ...foundNodes].map((node) => ({
        id: node.id,
        arxiv_id: node.arxiv_id ?? null,
        title: node.title,
        authors: node.authors ?? null,
        venue: node.venue ?? null,
        year: node.year ?? null,
        citation_count: node.citation_count ?? null,
        url: node.url ?? null,
      })),
    [graphNodes, foundNodes],
  )
  // Beside the course or the Reader, `@` offers chats only (as their own
  // panels did): that assistant has no numbered papers to attach one to.
  /**
   * Follow a chat a question carried: here, open it; in another space
   * (v9.32.0), go there (Patrick), its exploration or its source's viewer.
   *
   * @param thread The chat.
   */
  const openBorrowed = (thread: BorrowedThread) => {
    if (thread.space) requestChatOpen(thread.space, thread.id)
    else void dispatch(openChat(thread.id))
  }
  // Chats in other spaces (v9.32.0): the other explorations' and the
  // library sources', after this one's, both ways.
  const otherSpaces = useOtherSpaceChats(explorationRecord?.id ?? '')
  const mentionThreads = useMemo(
    () => [...siblingThreads, ...otherSpaces.threads],
    [siblingThreads, otherSpaces.threads],
  )
  const mentions = useMentionSuggestions(
    provider,
    mentionThreads,
    landing,
    landing || view ? undefined : graphPapers,
  )
  // The `@` list fades out rather than vanishing (ui/usePresence). Closing
  // usually clears the hook's results in the same render, so the exit plays
  // over the last list that was actually on screen, not an emptied one.
  const mentionsPanel = usePresence(mentions.open)
  // Fetched afresh each time the `@` list opens, so a chat saved a moment
  // ago elsewhere is offered.
  const mentionTyping = mentions.active !== null
  const refreshOtherSpaces = otherSpaces.refresh
  useEffect(() => {
    if (mentionTyping) refreshOtherSpaces()
  }, [mentionTyping, refreshOtherSpaces])
  const lastMentions = useRef(mentions)
  if (mentions.open) lastMentions.current = mentions
  const shownMentions = mentions.open ? mentions : lastMentions.current
  // Which scope picker's popover is open — one shared slot, so opening either
  // picker closes the other (their popovers overlap when both are open).
  const [openScope, setOpenScope] = useState<
    'lectures' | 'sources' | 'filters' | 'model' | 'view' | null
  >(null)
  // The bar's filters. They bind every paper search — the reader's `@`
  // lookups excepted (see routes/search.py's api_mentions) and the
  // assistant's own included — which is why they sit beside the input rather
  // than inside any one search control. The "Find papers" toggle they used to
  // sit outside is gone in v7.18.0: a search is now something you say, with
  // `@`, not a mode you arm. Each chat's own, saved with it (2026-12-24,
  // `ChatChoices`): in this view's state they reset on every remount, and
  // carried over to whichever chat the panel showed next.
  const searchOptions = useAppSelector(
    (state) => chatChoices(state.explorations, activeKey).paperFilters ?? DEFAULT_SEARCH_OPTIONS,
  )
  const setSearchOptions = (options: SearchOptions) => {
    const unset = options.yearFrom === null && options.yearTo === null && !options.fields.length
    dispatch(chatChoicesSet({ id: activeKey, choices: { paperFilters: unset ? null : options } }))
  }
  // The answer figure opened full-screen (null = closed).
  const [lightbox, setLightbox] = useState<AnswerFigure | null>(null)
  // The paper scout's own failure slot. Separate from the conversation's
  // `error` because only a transport failure lands here — the scout
  // degrades internally, so a rate-limited provider arrives as a normal
  // result whose summary says so.
  const [searchError, setSearchError] = useState<string | null>(null)
  // Sized along whichever edge it docks against (v9.0.0): its width beside
  // the view, its height under it. Each is remembered on its own.
  const besideSize = useResizablePanel('atlas.teacherWidth', 340)
  const underSize = useResizablePanel('ca.assistantHeight', 320, {
    side: 'bottom',
    min: 180,
    max: 900,
    maxFraction: 0.7,
  })
  // Floating, its width is the one it has beside the view.
  const alongBottom = dock === 'bottom' && !floating
  const { width: size, onHandlePointerDown, dragging } = alongBottom ? underSize : besideSize
  // Closing and reopening slide the docked panel (panel-out / panel-in,
  // index.css). It must stay mounted — that is what keeps the conversation —
  // so `display: none` (.collapsed) only lands once the slide-out has
  // played, and the slide-in is tied to the *reopen*, not to the class: a
  // panel arriving with its graph is the graph's entrance, not this one.
  const panel = usePresence(!collapsed)
  const [wasCollapsed, setWasCollapsed] = useState(collapsed)
  const [reopening, setReopening] = useState(false)
  if (collapsed !== wasCollapsed) {
    setWasCollapsed(collapsed)
    setReopening(!collapsed)
  }
  const onDockAnimationEnd = (event: AnimationEvent) => {
    panel.onAnimationEnd(event)
    if (
      reopening &&
      event.target === event.currentTarget &&
      (event.animationName === 'panel-in' ||
        event.animationName === 'panel-in-bottom' ||
        event.animationName === 'float-in')
    )
      setReopening(false)
  }
  // **Moving it to the other edge morphs** (Patrick): the panel slides and
  // reshapes from where it was into where it lands, a FLIP. Its box is
  // measured at the click (never per render: this re-renders per streamed
  // token), the move lays it out on the other edge, and before that paints
  // it is drawn back in the old box and animated into the new one. Its
  // contents fade through the middle, so the stretch of a scaled box never
  // reads as squashed text.
  const sectionRef = useRef<HTMLElement>(null)
  const dockedFrom = useRef<DOMRect | null>(null)
  const moveDock = (next: AssistantDock) => {
    dockedFrom.current = sectionRef.current?.getBoundingClientRect() ?? null
    onDockChange?.(next)
  }
  // Popping out and docking again morph the same way (v9.15.0).
  const moveFloat = (next: boolean) => {
    dockedFrom.current = sectionRef.current?.getBoundingClientRect() ?? null
    onFloatChange?.(next)
  }
  // **Floating, it opens beside the astronaut** (v9.15.0, Patrick): each time
  // it opens or pops out, it takes his place (`floatSpot`), and a drag by its
  // title row moves it from there until it closes. Placed before the morph
  // and the pop-out below measure it, so both see where it lands: written
  // straight onto the element for them, and into state for React to keep.
  const [floatSpot, setFloatSpot] = useState<FloatSpot | null>(null)
  // Whether it was dragged since it opened: then closing sends the
  // astronaut to where it was left (`closeNova`).
  const movedWindow = useRef(false)
  const wasFloating = useRef(floating)
  const wasReopening = useRef(reopening)
  useLayoutEffect(() => {
    const rose = (floating && !wasFloating.current) || (reopening && !wasReopening.current)
    wasFloating.current = floating
    wasReopening.current = reopening
    const panelBox = sectionRef.current
    const body = panelBox?.offsetParent
    // Only a floating window has a spot: reopened docked, the edge places it,
    // and a stray top/right would pull it off that edge.
    if (!rose || !floating || !panelBox || !body || landing || collapsed) return
    const nova = launcherBox()
    const bounds = body.getBoundingClientRect()
    const spot = nova
      ? besideLauncher(
          { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
          { width: panelBox.offsetWidth, height: panelBox.offsetHeight },
          nova,
        )
      : null
    panelBox.style.removeProperty('top')
    panelBox.style.removeProperty('right')
    Object.assign(panelBox.style, spotStyle(spot))
    setFloatSpot(spot)
    movedWindow.current = false
  }, [floating, reopening, landing, collapsed])
  // Dragged by its title row, not its buttons; the press keeps the text from
  // selecting (what sank dragging the docked panel's title, Patrick).
  const windowDrag = useRef<{ startX: number; startY: number; from: FloatSpot } | null>(null)
  const onWindowPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const panelBox = sectionRef.current
    const body = panelBox?.offsetParent
    if (!floating || event.button !== 0 || !panelBox || !body) return
    if (event.target instanceof Element && event.target.closest('button, a, input, select')) return
    event.preventDefault()
    windowDrag.current = {
      startX: event.clientX,
      startY: event.clientY,
      from: {
        top: panelBox.offsetTop,
        right: body.clientWidth - panelBox.offsetLeft - panelBox.offsetWidth,
      },
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onWindowPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pressed = windowDrag.current
    const panelBox = sectionRef.current
    const body = panelBox?.offsetParent
    if (!pressed || !panelBox || !body) return
    movedWindow.current = true
    setFloatSpot(
      clampSpot(
        {
          top: pressed.from.top + event.clientY - pressed.startY,
          right: pressed.from.right - (event.clientX - pressed.startX),
        },
        { width: body.clientWidth, height: body.clientHeight },
        { width: panelBox.offsetWidth, height: panelBox.offsetHeight },
      ),
    )
  }
  const onWindowPointerUp = () => {
    windowDrag.current = null
  }
  useLayoutEffect(() => {
    const panelBox = sectionRef.current
    const from = dockedFrom.current
    dockedFrom.current = null
    if (!panelBox || !from || prefersStill()) return
    const to = panelBox.getBoundingClientRect()
    if (!to.width || !to.height) return
    const easing = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
    // `animate` is optional-called: jsdom has no Web Animations API.
    panelBox.animate?.(
      [
        {
          transformOrigin: 'top left',
          transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        },
        { transformOrigin: 'top left', transform: 'none' },
      ],
      { duration: DOCK_MORPH_MS, easing },
    )
    for (const part of panelBox.children)
      part.animate?.([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], {
        duration: DOCK_MORPH_MS,
        easing,
      })
  }, [dock, floating])
  // **Floating, it pops out of the astronaut and shrinks back into him**
  // (v9.15.0, Patrick): opened, the window grows from wherever he stood;
  // closed, it shrinks into where he reappears. Before the frame paints, the
  // keyframes are told where he is (`aimAtLauncher`).
  useLayoutEffect(() => {
    const panelBox = sectionRef.current
    if (panelBox && floating && !landing && (reopening || panel.closing))
      aimAtLauncher(panelBox, launcherBox())
  }, [floating, landing, reopening, panel.closing])
  // Closed from a dock, the astronaut comes back in his corner (v9.15.0,
  // Patrick): a docked chat sits nowhere near where he was dragged, so he
  // goes home. Closed floating, he reappears where he was, which the window
  // shrinks back into.
  // Closed after a drag, he lands where the window was left instead (Patrick),
  // so the next open puts it back there.
  const closeNova = () => {
    const panelBox = sectionRef.current
    const body = panelBox?.offsetParent
    if (!floating) sendLauncherHome()
    else if (movedWindow.current && panelBox && body) {
      const bounds = body.getBoundingClientRect()
      sendLauncherTo(
        launcherInWindow(
          { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
          {
            left: bounds.left + panelBox.offsetLeft,
            top: bounds.top + panelBox.offsetTop,
            width: panelBox.offsetWidth,
            height: panelBox.offsetHeight,
          },
          launcherBox()?.width ?? 96,
        ),
      )
    }
    onClose?.()
  }
  // Over a narrow window the docked panel covers the view (v9.0.0,
  // teacher.css), so Esc from inside it puts it away again, back to the view.
  const onPanelKeyDown = (event: KeyboardEvent) => {
    if (
      event.key === 'Escape' &&
      !landing &&
      onClose &&
      !event.defaultPrevented &&
      window.matchMedia?.(NARROW_QUERY).matches
    )
      closeNova()
  }
  // A scout run shares the bar's busy state with the researcher: one bar, one
  // spinner, and neither can be fired while the other is running.
  // **Paper filters live on the General chat alone** (v8.28.0). Docked over a
  // graph nothing searches papers — not the assistant, not a bare `@words` —
  // so the defaults go out there, and filters set on the landing chat can't
  // ride along out of sight.
  const activeOptions = landing ? searchOptions : DEFAULT_SEARCH_OPTIONS
  const { searching, runSearch } = useDirectSearch(provider, activeOptions, setSearchError)

  // Always an explicit id list since v10.7.0: the exploration's checked
  // sources, empty to search nothing (`useSourceScope`).
  const scopeIds = sources.checkedIds
  const scopeArg = sources.scope

  // One bar, four destinations. The first three are decided HERE on plain
  // facts — a pasted id is exact, a picked mention is a paper they already
  // chose, an unresolved `@phrase` is a search — so they cost nothing and
  // cannot be wrong. Only the fourth asks a model, because "teach me these
  // papers" and "which of these used dropout" differ in their words and
  // nowhere else; `send` owns that, and the turn it produces says which
  // assistant it picked so the reader can take the other in one click.
  //
  // There was a fifth until v7.23.0: a `/lecture` command, the deterministic
  // way to name the lecturer (and its framing) without a classify. It went
  // because the router already reads all of that off the words — and, since
  // the same version, reads *which papers* too ("lecture me on the
  // references"), which a two-value command could never say. What survives
  // of it is the router's own no-model fast path for "lecture me on these".
  const submitQuestion = (text: string = input) => {
    const typed = text.trim()
    // **Chips alone send nothing** (Patrick, v8.29.0): a chip is context for
    // a question, so Send waits for the words. Searching has its own row in
    // the `@` list, and a chip used to double as one when sent alone — which
    // made Enter mean two things depending on whether anything was typed.
    if (!typed || asking || searching || waiting) return
    // No chat to talk in (2026-12-18): start one, and ask there once the
    // panel has it (the effect below), so the question goes through the
    // same path as any other.
    if (noChat) {
      queuedAsk.current = text
      void dispatch(newDockChat())
      return
    }
    // Beside the course or the Reader, the view asks (v9.0.0): with any
    // passage a highlight's Chat attached, and the passage's place and
    // labels for the Reader to light.
    if (view) {
      if (!view.available) return
      const question = attachedMessage(
        attached,
        attachedQuote ? quotedMessage(typed, attachedQuote) : typed,
      )
      // A passage attached is about the paper it came from: never placed.
      const placeable =
        view?.placeable !== false &&
        !attachedQuote &&
        !attached.some((choice) => choice.kind === 'paper')
      const passage = attachedQuote
      setAttached([])
      setInput('')
      mentions.reset()
      clearQuote()
      followOrStay()
      const askHere = () =>
        dispatch(
          view.ask({
            threadId: view.thread?.id ?? '',
            question,
            provider: viewProvider,
            sourceIds: scopeArg,
            places: passage?.places,
            figures: passage?.figures,
            labels: passage?.labels,
            // Typed, unless a highlight's passage came with it: a quoted
            // question isn't only the reader's typing.
            typed: !passage,
          }),
        )
      awaiting(question, placeable ? placeOrHere(question, askHere) : askHere())
      return
    }
    // A passage of an answer attached (the chat's own highlight, v9.35.0):
    // asked here, about the passage, never placed or read as a command.
    if (attachedQuote) {
      const quoted = attachedMessage(attached, quotedMessage(typed, attachedQuote))
      setAttached([])
      setInput('')
      mentions.reset()
      clearQuote()
      followOrStay()
      awaiting(quoted, send(quoted, scopeArg, activeOptions, [], false))
      return
    }
    const question = attachedMessage(attached, typed)
    setAttached([])
    setInput('')
    mentions.reset()
    followOrStay()
    // A pasted arXiv id/URL is a statement of intent, not a question: land on
    // that exact paper. First in the tree because it needs no lookup at all —
    // the id IS the answer, where every branch below has to resolve something.
    if (ID_RE.test(question)) {
      onPaperSeed(question)
      return
    }
    // What the words turn out to be. `readMessage` is a substring check and a
    // startsWith — the three branches below stay free and exact. What changed
    // in v7.18.0 is that the reader says which of them they meant, with `@`,
    // instead of arming a mode beforehand. A `@thread[…]` mention always
    // reads as `ask`; `send` finds the named threads and attaches them.
    const intent = readMessage(question, resolvedMentions.current)
    resolvedMentions.current = new Map()
    if (intent.kind === 'seed' && !landing) {
      // Docked, `@Title` alone points at a paper on the graph rather than
      // opening it in a thread of its own: it is a question about that paper.
      void send(question, scopeArg, activeOptions, [intent.paper], true)
      return
    }
    if (intent.kind === 'seed') {
      // A resolved mention alone: we already hold the exact paper, so seed on
      // its id rather than re-resolving the title we just looked up.
      onPaperSeed(intent.paper.arxiv_id || intent.paper.id)
      return
    }
    if (intent.kind === 'find' && landing) {
      // `@words` that resolved to nothing, alone on the line — the dropdown's
      // fallback. This is what the "Find papers" toggle used to do, now said
      // rather than switched to.
      void runSearch(intent.query)
      return
    }
    if (!nova && landing) {
      // Keyless, there is no one to ask: the words are a search.
      void runSearch(typed)
      return
    }
    // Anything else: a message whose destination is genuinely unknown. `send`
    // classifies it and streams from the lecturer or the researcher. First,
    // where it is about (v9.0.0, stage 4b): a message naming a paper on the
    // graph points at it, here; anything else may be about another paper.
    const mentioned = intent.kind === 'ask' ? intent.mentioned : []
    const askHere = () => send(question, scopeArg, activeOptions, mentioned, true)
    const direct = mentioned.length || attached.some((choice) => choice.kind === 'paper')
    awaiting(question, direct ? askHere() : placeOrHere(question, askHere))
  }

  /**
   * **Where a message is about** (v9.0.0, stage 4b): the view it was typed
   * in, no view (General), or another of the exploration's papers and one
   * of its tools. Asked of the router only when the exploration holds a
   * paper the message could mean besides the one on screen (Patrick: no
   * model call on every message). Placed elsewhere, it is asked there
   * (`assistant/askAt`), with that place's context, and the reader is not
   * moved: its tag is the way there, and its bubble offers to ask it where
   * it was typed instead.
   *
   * @param question The message, as it will be sent.
   * @param askHere Ask it where it was typed.
   */
  const placeOrHere = async (question: string, askHere: () => Promise<unknown>) => {
    // A source's thread isn't a paper to place a question in (2026-12-22).
    const papers =
      explorationRecord?.threads.filter((thread) => thread.identity && !threadSourceId(thread)) ??
      []
    if (!papers.some((paper) => paper.id !== screenTag?.threadId)) {
      await askHere()
      return
    }
    const screenPaper = screenTag
      ? papers.findIndex((paper) => paper.id === screenTag.threadId) + 1
      : 0
    setPlacing(true)
    const placed = await routePlace(
      question,
      papers.map((paper) => paper.title),
      { paper: screenPaper || null, tool: screenTag?.tool ?? null },
    )
    // A bridge question (stage 4c) is about several papers at once, the
    // router having checked their numbers.
    const bridged = (placed.papers ?? []).flatMap((number) => papers[number - 1] ?? [])
    const elsewhere =
      placed.place === 'general'
        ? undefined
        : placed.place === 'papers' && bridged.length >= 2
          ? acrossTag(bridged)
          : placed.place === 'paper' && placed.paper && papers[placed.paper - 1]
            ? paperTag(papers[placed.paper - 1], placed.tool ?? 'reader')
            : screenTag
    if (sameTag(elsewhere, screenTag)) {
      setPlacing(false)
      await askHere()
      return
    }
    // **To be taught, it goes there** (Patrick, 2026-10-27): a lecture or a
    // guided read lights its graph or its paper as it goes, so it is given
    // where it is about. The panel moves, and the one that arrives asks it
    // through the ordinary path (`assistant/pendingAsk`).
    if (elsewhere && (elsewhere.tool === 'graph' || elsewhere.tool === 'reader')) {
      const taught =
        elsewhere.tool === 'graph'
          ? (await routeMessage(question)).target === 'lecture'
          : (await routeReaderMessage(question)).target === 'guide'
      if (taught) {
        setPlacing(false)
        leaving()
        askOnArrival(activeKey, elsewhere, { question, placedFrom: screenTag ?? 'general' })
        void dispatch(openTag({ tag: elsewhere, chatId: activeKey }))
        return
      }
    }
    setPlacing(false)
    await dispatch(
      askAt(elsewhere, {
        threadId: '',
        question,
        provider,
        sourceIds: scopeArg,
        placedFrom: screenTag ?? 'general',
        // Only the bar's typed messages are placed (a quoted passage never
        // is).
        typed: true,
      }),
    )
  }

  // Where a question sent from here comes from, for its "Ask from …
  // instead". A view with nothing to ask over yet (a course not built,
  // Skylab with no file open) is no place to ask from: General is.
  const asksHere = !view || view.available
  const sentFrom: TurnTag | 'general' = (asksHere && screenTag) || 'general'

  /**
   * Cut the chat at a question: it and everything after it go, an answer
   * still working stopped first, so its run ends as superseded.
   *
   * @param index The question's turn.
   */
  const cutAt = (index: number) => {
    stopAsk()
    stopChat(activeKey)
    dispatch(turnsDroppedFrom(index, activeKey))
    // A lecture's fold, chosen on a turn that is gone, would land on
    // whichever turn takes its index next.
    lectureFolds.set(
      activeKey,
      Object.fromEntries(Object.entries(openByReader).filter(([turn]) => Number(turn) < index)),
    )
  }

  /**
   * **Go to a place and ask there** (2026-12-29, Patrick): the reader's own
   * choice of place, by editing a question asked elsewhere or by "Ask from …
   * instead". Its view opens, and the panel that arrives asks it, as a
   * placed lecture is (`assistant/pendingAsk`), so Skylab has its file and a
   * lecture its graph. General, and a question across papers (which reads
   * as General), need no view: asked at once, the chat opening full screen.
   * A place that has gone (`tagPlace`) leaves it to be asked here, wearing
   * this view's tag, or General where this view can't be asked.
   *
   * @param target Where: a tag, or undefined for General.
   * @param arrival The question, and what goes with it.
   */
  const goAndAsk = async (target: TurnTag | undefined, arrival: Arrival) => {
    setPlacing(true)
    const place = await tagPlace(explorationRecord, target).finally(() => setPlacing(false))
    if (place?.tag && place.tag.tool !== 'across' && !sameTag(place.tag, screenTag)) {
      const { tag } = place
      leaving()
      askOnArrival(activeKey, tag, arrival)
      // A source opens where it was left; left on its Knowledge Graph, that
      // isn't where a question from its pages was asked.
      if (
        tag.tool === 'library' &&
        tag.sourceId &&
        !tag.sourceTool &&
        tagThread(explorationRecord, tag)?.tool === 'knowledge'
      )
        requestSourceReader(tag.sourceId)
      else void dispatch(openTag({ tag, chatId: activeKey }))
      return
    }
    if (arrival.cut) cutAt(arrival.cut.index)
    followNextTurn()
    if (asksHere && (!place || sameTag(place.tag, screenTag))) {
      askOnScreen(arrival.question, place ? { passage: arrival.passage } : {})
      return
    }
    void dispatch(
      askAt(place?.tag, {
        threadId: '',
        question: arrival.question,
        provider,
        sourceIds: scopeArg,
        ...(place && arrival.passage),
        typed: true,
        placedFrom: place ? arrival.placedFrom : undefined,
      }),
    )
    if (place) void dispatch(openTag({ chatId: activeKey }))
  }

  /**
   * Ask a question again where it was sent from (the bubble's correction,
   * v9.0.0, stage 4b): the reader's own choice, so it isn't placed again,
   * and it goes there when that isn't the view on screen (2026-12-29). The
   * original exchange stays, as a re-routed lecture's does.
   *
   * @param index The question's turn.
   */
  const askInstead = (index: number) => {
    const question = chat[index]
    const typedAt = question?.placedFrom
    if (!question || !typedAt) return
    const target = typedAt === 'general' ? undefined : typedAt
    // Its answer still coming (v9.72.0): stopped, and the exchange goes, as
    // an edited question's does, so it is asked again rather than twice.
    const live = answering(index)
    if (!sameTag(target, screenTag)) {
      void goAndAsk(target, {
        question: question.text,
        cut: live ? { index, turns: chat.length } : undefined,
      })
      return
    }
    if (live) cutAt(index)
    followNextTurn()
    askOnScreen(question.text, { typed: question.typed })
  }

  /**
   * Ask a question where the panel is, through the ordinary path: the view's
   * own asking, or the Citation Graph's and a chat's (`useConversation`).
   *
   * @param question The question.
   * @param extra What goes with it.
   * @param extra.typed Whether the reader typed it (they did, by default).
   * @param extra.placedFrom Where it was sent from, when that was elsewhere.
   * @param extra.passage A highlight it quotes, for a view to light.
   */
  const askOnScreen = (
    question: string,
    {
      typed = true,
      placedFrom,
      passage,
    }: { typed?: boolean } & Pick<Arrival, 'placedFrom' | 'passage'> = {},
  ) => {
    if (view) {
      void dispatch(
        view.ask({
          threadId: view.thread?.id ?? '',
          question,
          provider: viewProvider,
          sourceIds: scopeArg,
          ...passage,
          typed,
          placedFrom,
        }),
      )
      return
    }
    // The papers its chips attached: docked, those are the graph's own, so
    // they are found again by title (the bar's picks are gone by now).
    const titles = new Set(
      splitAttached(question)
        .attached.filter((item) => item.kind === 'paper')
        .map((item) => item.title),
    )
    const mentioned = graphPapers.filter((paper) => titles.has(paper.title))
    void send(question, scopeArg, activeOptions, mentioned, typed, undefined, placedFrom)
  }

  /**
   * **Edit a question and send it again** (Patrick): any question in the
   * chat, not only the latest (2026-10-30, as ChatGPT does). The chat is cut
   * at it (`cutAt`): it and everything after it go, since the later
   * exchanges answered a question that no longer stands, and the edited
   * question is asked in its place. An answer still working is stopped
   * first, so a typo caught just after Enter costs nothing.
   *
   * **Every question** (Patrick, 2026-12-15): what the reader typed, and
   * what a button wrote for them too (a lecture's request, Explain,
   * Simplify, a quoted passage, Fix with Nova). Until v9.59.0 only `typed`
   * ones were, on the thought that a button's words were Nova's
   * boilerplate; editing them is creative freedom, and the chat reads the
   * same everywhere. An edit is the reader's own words, so it is sent
   * stamped `typed`, the way the bar would send it: a lecture's request
   * edited into a question is answered as one, and the other way round.
   * A highlight's passage keeps its places in the paper (what its answer
   * lights) while the quoted words are unchanged, and drops them once the
   * quote itself is edited. Its `@` attachments ride along, and a direct
   * search searches again.
   *
   * **Asked where it was asked, and the reader goes there** (2026-12-29,
   * Patrick; `goAndAsk`). Until then it was answered there unseen, and a
   * Skylab or library question couldn't be edited from elsewhere at all,
   * having no file to ask over. Its bubble offers "Ask from … instead" for
   * the view it was edited from. Its place gone, it is asked here.
   *
   * **Chat from current page** (v9.59.0, Patrick): edited away from where it was
   * asked, the box offers to ask it beside the view on screen; it then goes
   * the way the bar would send it here and takes this view's tag, without
   * a quoted passage's places (they point into the other paper).
   *
   * @param index The question's turn.
   * @param body The edited words, without the attachments' line.
   * @param askHere Ask it where the reader is, not where it was asked.
   */
  const editQuestion = (index: number, body: string, askHere = false) => {
    const question = chat[index]
    if (question?.role !== 'user') return
    const text = withBody(question.text, body)
    const own = owns(index + 1)
    // The highlight it quotes, still as quoted: its places, boxes and labels
    // still say where in the paper it is.
    const quoted = questionPassage(question.text)
    const passage =
      (own || !askHere) && quoted !== null && quoted === questionPassage(text)
        ? { places: question.places, figures: question.boxedFigures, labels: question.labels }
        : undefined
    const elsewhere = !own && !askHere && !question.searched && !ID_RE.test(text)
    if (elsewhere) {
      void goAndAsk(question.tag, {
        question: text,
        passage,
        placedFrom: sentFrom,
        cut: { index, turns: chat.length },
      })
      return
    }
    cutAt(index)
    followNextTurn()
    if (question.searched) void runSearch(text)
    else if (ID_RE.test(text)) onPaperSeed(text)
    else askOnScreen(text, { passage })
  }
  // Every question is editable (v9.59.0: a button's too, not only what was
  // typed), wherever it was asked (a Skylab or library one too since
  // 2026-12-29); not while a search runs or a message is being placed, when
  // the latest exchange is not yet the one on screen.
  const editable = (message: ChatMsg, index: number) =>
    message.role === 'user' && !searching && !placing
      ? (body: string, askHere: boolean) => editQuestion(index, body, askHere)
      : undefined
  // Where the reader is, for a question asked somewhere else: its edit box
  // offers to ask it here instead (v9.59.0). Not where nothing can be asked
  // yet (a view still loading, Skylab with no file open).
  const editHere = (index: number) => chat[index]?.role === 'user' && !owns(index + 1) && asksHere

  // A lecture placed on this view from another (`placeOrHere`) is asked once
  // the view is ready to be taught over: its graph built, its paper loaded.
  // So is Skylab's hand-off (2026-12-27), once its notebook is on screen,
  // and a question gone back to its place (`goAndAsk`). A Skylab tag names a
  // file and a library one a source, so each is part of the key.
  const ready = view ? view.available : hasGraph
  const arrivalTag = screenTag
    ? `${screenTag.threadId}:${screenTag.tool}:${screenTag.path ?? ''}:${screenTag.sourceId ?? ''}:${screenTag.sourceTool ?? ''}`
    : ''
  useEffect(() => {
    if (!ready || !arrivalTag) return
    const arrival = takeArrival(activeKey, screenTag)
    if (arrival === null) return
    // The chat has moved on since the edit was sent: leave it be.
    if (arrival.cut && arrival.cut.turns !== chat.length) return
    if (arrival.cut) cutAt(arrival.cut.index)
    followNextTurn()
    askOnScreen(arrival.question, arrival)
    // Keyed on what is on screen and whether it's ready; the rest is read
    // as it stands when the question goes out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, arrivalTag, activeKey])

  const onAsk = (event: FormEvent) => {
    event.preventDefault()
    submitQuestion()
  }
  // The chat a question sent with none started is here: ask it there.
  useEffect(() => {
    const queued = queuedAsk.current
    if (noChat || queued === null) return
    queuedAsk.current = null
    submitQuestion(queued)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the chat arrives
  }, [noChat])

  /**
   * Ask a view's failed question again, with the history up to it — or, for
   * ⚡ Quick response, a question still being answered, with no tools.
   *
   * @param index The failed (or working) assistant turn.
   * @param quick Stop the working answer and ask for a quick response.
   */
  const retryInView = (index: number, quick = false) => {
    const question = chat[index - 1]
    if (!view || !question || question.role !== 'user') return
    const history = conversationHistory(chat.slice(0, index - 1))
    // A quick response stops the answer still working first, so nothing
    // more of it lands once its turn is gone.
    if (quick) stopAsk()
    dispatch(failedTurnDropped(index, activeKey))
    void dispatch(
      view.ask({
        threadId: view.thread?.id ?? '',
        question: question.text,
        provider: viewProvider,
        history,
        sourceIds: scopeArg,
        quick,
        startedAt: quick ? chat[index]?.startedAt : undefined,
        places: question.places,
        figures: question.boxedFigures,
        labels: question.labels,
        placedFrom: question.placedFrom,
        typed: question.typed,
        figure: question.chosenFigure,
      }),
    )
  }

  // The ask box is a textarea so long questions wrap and stay readable. Keep
  // the chat convention: Enter sends, Shift+Enter drops a newline (letting a
  // question run multiple lines without hitting the Ask button).
  /**
   * Accept a suggestion: attach it as a chip (v8.29.0) and cut the `@query`
   * out of the draft. A paper's resolution is remembered so `readMessage`
   * finds it again in the sent `Attached:` line. A thread needs no such
   * record — its `@thread[Title]` token is the whole reference, and `send`
   * resolves it against the exploration's threads.
   *
   * @param choice The picked paper or thread.
   */
  const pickMention = (choice: MentionChoice) => {
    const field = inputRef.current
    if (!field || !mentions.active) return
    const { text: next, caret } = withoutMention(input, mentions.active)
    if (choice.kind === 'paper') resolvedMentions.current.set(mentionText(choice), choice.paper)
    setAttached((current) => withAttachment(current, choice))
    setInput(next)
    mentions.reset()
    // The caret has to be restored after React paints the new value, or the
    // browser parks it at the end of the message and the reader's sentence
    // continues in the wrong place.
    requestAnimationFrame(() => {
      field.focus()
      field.setSelectionRange(caret, caret)
    })
  }

  /**
   * Open a paper from the `@` list in a thread of its own: a click on its
   * row, or Enter on it (v9.29.0; its Chat about attaches instead). Only in
   * the General chat's quick search, a whole-message `@words`: docked, `@`
   * points at papers on the graph, and inside a sentence a paper is part of
   * the question. The `@query` leaves the bar; chips stay.
   *
   * @param paper The paper to open.
   */
  const openMention = (paper: MentionPaper) => {
    if (mentions.active) setInput(withoutMention(input, mentions.active).text)
    mentions.reset()
    resolvedMentions.current = new Map()
    onPaperSeed(paper.arxiv_id || paper.id)
  }

  /**
   * Run the `@` list's search row: the full paper search on what was typed
   * after `@`, its results listed in the transcript. The `@query` leaves the
   * bar; any chips stay attached for the question that follows.
   *
   * @param query What to search for.
   */
  const searchMention = (query: string) => {
    if (!mentions.active || asking || searching) return
    setInput(withoutMention(input, mentions.active).text)
    mentions.reset()
    resolvedMentions.current = new Map()
    followOrStay()
    void runSearch(query)
  }

  /**
   * Re-read the composer after any change that could move the caret, so the
   * `@` dropdown follows it. The draft's resolved mentions go along so a
   * picked title ends its mention instead of the question typed after it
   * becoming an ever-longer query.
   *
   * @param field The textarea, read for both its value and its caret.
   */
  const syncComposer = (field: HTMLTextAreaElement) => {
    mentions.onInput(
      field.value,
      field.selectionStart ?? field.value.length,
      resolvedMentions.current.keys(),
    )
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // While the dropdown is open it owns the arrows and Escape, and Enter/Tab
    // whenever a row is selected: the search row by default on the General
    // chat's whole-message `@words`, a paper or chat only once arrowed onto.
    // With nothing selected, Enter falls through and the message goes out as
    // typed. Everything else still reaches the textarea, so typing never
    // stops.
    if (mentions.open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        mentions.move(event.key === 'ArrowDown' ? 1 : -1)
        return
      }
      // The quick search (v9.29.0) is the General chat with `@words` as the
      // whole message, the case that has a search row. There Enter on a paper
      // opens it, and Shift+Enter chats about it (attaches it).
      if (
        landing &&
        !!mentions.search &&
        event.key === 'Enter' &&
        !event.shiftKey &&
        mentions.choice?.kind === 'paper'
      ) {
        event.preventDefault()
        openMention(mentions.choice.paper)
        return
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && mentions.choice) {
        event.preventDefault()
        // Everything else picked attaches: a chat, Shift+Enter or Tab on a
        // quick-search paper, and any paper inside a sentence or docked.
        pickMention(mentions.choice)
        return
      }
      if (event.key === 'Enter' && !event.shiftKey && mentions.searchChosen && mentions.search) {
        event.preventDefault()
        searchMention(mentions.search)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        mentions.dismiss()
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submitQuestion()
    }
    // Shift+Tab switches the view's mode, as in Claude Code (Patrick,
    // Skylab stage 5: Accept edits ⇄ Autonomous). Only where a view
    // has a mode; elsewhere it moves focus back, as it always has.
    if (event.key === 'Tab' && event.shiftKey && view?.onShiftTab) {
      event.preventDefault()
      view.onShiftTab()
      return
    }
    // Backspace in an empty bar lets go of the last chip, as in most
    // composers, and then of an attached passage.
    if (event.key === 'Backspace' && !input) {
      if (attached.length) setAttached((current) => current.slice(0, -1))
      else if (attachedQuote) clearQuote()
    }
  }

  // A passage just attached (a highlight's Chat): the bar takes focus, ready
  // for the question.
  const quoteSeq = attachedQuote?.seq
  useEffect(() => {
    if (quoteSeq) inputRef.current?.focus()
  }, [quoteSeq])

  // A draft handed over from the rail (v8.31.0): the Papers ＋ opens a chat
  // with `@` typed, ready to search (`composerDraft`). Taken on mount — the
  // composer remounts with each thread — or when one arrives while already
  // here, and only on the General chat, the one whose `@` searches. Only
  // the draft addressed to this chat: the one being left hears it too.
  const onMentionInput = mentions.onInput
  const chatId = activeKey
  // A chat opened with its `@` typed arrives with the bar already in place
  // (`drafted`, teacher.css, v8.32.1): the list opens inside the bar's
  // block, and that block's entrance fade left the list see-through, the
  // picture showing through it, for most of the rise. Asked on the first
  // render so the entrance never starts; set again on taking, for a draft
  // that comes after.
  const [drafted, setDrafted] = useState(() => draftWaiting(chatId))
  useEffect(() => {
    if (!landing) return
    const take = () => {
      const draft = takeDraft(chatId)
      const field = inputRef.current
      if (draft === null || !field) return
      setDrafted(true)
      setInput(draft)
      requestAnimationFrame(() => {
        field.focus()
        field.setSelectionRange(draft.length, draft.length)
        onMentionInput(draft, draft.length)
      })
    }
    take()
    window.addEventListener(DRAFT_EVENT, take)
    return () => window.removeEventListener(DRAFT_EVENT, take)
  }, [landing, chatId, onMentionInput])

  // Grow the textarea to fit its content (up to the CSS max-height, past which
  // it scrolls): reset to auto so it can shrink back, then match scrollHeight.
  // Runs on every input change, including the reset to '' after a submit.
  //
  // **An empty composer is one line by construction, never by measurement.**
  // The inline height is cleared and the effect returns, leaving the CSS
  // `min-height` to floor it at exactly one line. Everything that can make
  // `scrollHeight` lie about an empty field — measuring inside a
  // `display:none` panel (it reports 0), measuring mid-layout, a stale inline
  // height from a longer draft — then cannot make the bar open several lines
  // tall with nothing in it, which is the one state a reader is guaranteed to
  // see and the one where being wrong looks like a broken control.
  useEffect(() => {
    const field = inputRef.current
    if (!field) return
    if (!input) {
      field.style.height = ''
      return
    }
    field.style.height = 'auto'
    if (field.scrollHeight > 0) field.style.height = `${field.scrollHeight}px`
  }, [input])

  // Follow the bottom while an answer builds. Trace chips, tokens and beats all
  // arrive at the end of the transcript, and without this they simply grow past
  // the fold — the reader watches the agent work right up until the moment the
  // work scrolls out of sight.
  //
  // Conditional on purpose: it follows only while the reader is already AT the
  // bottom. Scroll up mid-answer to re-read something and the transcript stops
  // chasing, because yanking someone back down is worse than the problem this
  // solves; scroll back down and it resumes. The threshold is generous — a few
  // pixels of rounding, or a half-line of overshoot, still counts as "at the
  // bottom", and `.chat`'s entrance transform means the last element is briefly
  // 16px lower than its resting place while it animates in.
  const scrollRef = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  // A glide to the bottom in flight (below): the follow holds off, and the
  // scroll events it fires on the way down don't count as the reader
  // scrolling up.
  const gliding = useRef(false)
  // Which glide is the latest: an earlier one's landing mustn't cut a later
  // one short.
  const glideId = useRef(0)
  // A question sent from the bar while reading further up (Patrick,
  // 2026-12-31): the chat it went to, and how many questions that held. The
  // transcript stays where it is, until the reader gets to the bottom.
  const stayed = useRef<{ key: string; count: number } | null>(null)
  // Up from the bottom, for whatever reason: the bubble over the bar leads
  // back down (`ChatBelow`).
  const [away, setAway] = useState(false)
  const atBottom = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight < 40
  const onTranscriptScroll = () => {
    const box = scrollRef.current
    if (!box || gliding.current) return
    following.current = atBottom(box)
    setAway(!following.current)
    if (following.current) stayed.current = null
  }
  /**
   * Glide the transcript to its bottom, then follow from there: a button
   * that asks is a request to watch the answer (Patrick, 2026-12-18: from
   * halfway up the history, Fix with Nova's landed below the fold or
   * snapped there), and so is the bubble over the bar. Smooth once, to
   * where the bottom is now; whatever streamed in meanwhile is caught up
   * with a snap at the end, as the follow does.
   *
   * @param box The transcript.
   */
  const glideToBottom = (box: HTMLElement) => {
    following.current = true
    stayed.current = null
    setAway(false)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof box.scrollTo !== 'function') {
      box.scrollTop = box.scrollHeight
      return
    }
    gliding.current = true
    const glide = ++glideId.current
    const land = () => {
      box.removeEventListener('scrollend', land)
      if (glide !== glideId.current) return
      glideId.current++
      gliding.current = false
      if (following.current) box.scrollTop = box.scrollHeight
    }
    box.addEventListener('scrollend', land)
    // `scrollend` isn't everywhere (Safari), and a box already at the
    // bottom never scrolls at all.
    window.setTimeout(land, GLIDE_FALLBACK_MS)
    box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
  }
  // The questions in the chat on screen, so a new one shows whoever sent it.
  const questionCount = chat.reduce((count, turn) => count + (turn.role === 'user' ? 1 : 0), 0)
  const seenQuestions = useRef({ key: activeKey, count: questionCount, waiting })
  // A glide asked for before its turn rendered (`followNextTurn`).
  const glideNext = useRef(false)
  useEffect(() => {
    const box = scrollRef.current
    const seen = seenQuestions.current
    // Another chat isn't a new question; nor is the panel first showing.
    const asked =
      seen.key === activeKey && (questionCount > seen.count || (waiting && !seen.waiting))
    seenQuestions.current = { key: activeKey, count: questionCount, waiting }
    if (!box) return
    // The bar's own question, sent from further up: its waiting, then its
    // turn, leave the transcript be. The next one after it is another's.
    const held = stayed.current?.key === activeKey && questionCount <= stayed.current.count + 1
    if (glideNext.current || (asked && !held)) {
      glideNext.current = false
      glideToBottom(box)
      return
    }
    if (gliding.current) return
    if (!following.current) {
      // Another chat, or a turn taken out, can leave nothing below.
      setAway(!atBottom(box))
      return
    }
    // Instant, never smooth: a smooth scroll can't keep up with SSE frames, and
    // several in flight at once fight each other into a visible judder.
    box.scrollTop = box.scrollHeight
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `glideToBottom` reads refs only
  }, [chat, waiting, activeKey, questionCount])
  // An answer is paced on screen (`useReveal`), so it grows after the store
  // has settled: the same follow, as each piece comes out.
  const followReveal = useCallback(() => {
    const box = scrollRef.current
    if (box && following.current && !gliding.current) box.scrollTop = box.scrollHeight
  }, [])
  // The one exception to "only while already at the bottom": starting a turn
  // from a button is a request to watch it. A reroute is clicked on an older
  // turn, by definition from further up, and the new turn opened below the
  // fold, with the agent thinking out of sight. Re-arming here lets the
  // effect above glide to the bottom as soon as the turn renders.
  // A question sent from elsewhere (Fix with Nova, Explain) is caught by its
  // count instead.
  const followNextTurn = () => {
    following.current = true
    glideNext.current = true
  }
  /** A question from the bar: followed from the bottom, left alone from further up. */
  const followOrStay = () => {
    const box = scrollRef.current
    if (box && !following.current && !atBottom(box))
      stayed.current = { key: activeKey, count: questionCount }
    else followNextTurn()
  }

  // **The highlight menu over Nova's answers** (v9.35.0): Explain and
  // Simplify ask about the passage here, where the bar would; Chat attaches
  // it to the bar for the reader's own question.
  const { selection: answerSelection, clear: clearAnswerSelection } = useTextSelection(
    scrollRef,
    !collapsed,
    answerSelectionText,
  )
  const busy = asking || searching || waiting
  const pickAnswerPassage = (action: (typeof ANSWER_MENU)[number], passage: string) => {
    clearAnswerSelection()
    window.getSelection()?.removeAllRanges()
    if (action.action === 'chat') {
      setChatQuote({ text: passage, from: ANSWER_FROM, seq: Date.now() })
      return
    }
    if (busy) return
    const question = passageMessage(action.verb, passage, ANSWER_FROM)
    followNextTurn()
    if (view) {
      if (!view.available) return
      awaiting(
        question,
        dispatch(
          view.ask({
            threadId: view.thread?.id ?? '',
            question,
            provider: viewProvider,
            sourceIds: scopeArg,
          }),
        ),
      )
      return
    }
    awaiting(question, send(question, scopeArg, activeOptions, [], false))
  }
  /**
   * ✦ on a figure card in one of Nova's answers (v10.12.0): ask Nova, here,
   * to have the visualizer rebuild it, with the figure's picture sent along.
   * Offered only while nothing is being answered.
   *
   * @param figure The card's figure.
   */
  /**
   * Continue in Skylab (the hand-off, 2026-12-27): an answer's offer opens
   * its notebook, with this chat docked beside it, and Nova starts there.
   * Not offered in Skylab itself, where the notebook is already open.
   *
   * @param message The answer.
   * @returns The click, or undefined when the answer offers nothing here.
   */
  const continueInSkylab = (message: ChatMsg) => {
    const offer = message.skylabOffer
    if (!offer || view?.tool === 'skylab') return undefined
    return () => requestSkylabHandoff({ offer, chatKey: activeKey })
  }

  const makeInteractive = (figure: AnswerFigure) => {
    if (busy) return
    const question = interactiveMessage(figure)
    const chosen = chosenFigure(figure)
    followNextTurn()
    if (view) {
      if (!view.available) return
      awaiting(
        question,
        dispatch(
          view.ask({
            threadId: view.thread?.id ?? '',
            question,
            provider: viewProvider,
            sourceIds: scopeArg,
            figure: chosen,
          }),
        ),
      )
      return
    }
    awaiting(question, send(question, scopeArg, activeOptions, [], false, chosen))
  }
  // A tag clicked keeps its place (Patrick): going where it was asked
  // remounts this panel, which would otherwise follow the bottom, so the
  // question it was on is brought back into view, and following stops until
  // the reader scrolls down again (`assistant/useTurnTags`). Before paint,
  // and before the follow effect above reads `following`.
  useLayoutEffect(() => {
    if (collapsed) return
    const index = takeTurnAnchor(activeKey)
    const box = scrollRef.current
    const turn = index === null ? null : box?.querySelector(`[data-turn="${index}"]`)
    if (!box || !turn) return
    following.current = false
    // Just under the "Showing" line when there is one: it sticks over the
    // top of the transcript, and a question scrolled to the very top sat
    // half hidden behind it (Patrick).
    const covered = box.querySelector<HTMLElement>('.tag-filter')?.offsetHeight ?? 0
    box.scrollTop +=
      turn.getBoundingClientRect().top - box.getBoundingClientRect().top - covered - 8
  }, [activeKey, collapsed, landing])

  // The composer's drop, on the first question of a landing session. Empty, it
  // sits optically centred with the greeting; the moment a conversation starts
  // it belongs at the bottom with the transcript filling in above. That move is
  // a flex-layout change, which CSS cannot transition — so this is a FLIP:
  // remember where the bar *was* on the last commit, and once the browser has
  // put it in its new place, animate it from the old position to the new one.
  // Nothing in the layout is faked; only a transform is played over the top.
  //
  // Keyed on `empty` alone, and deliberately not on every render: reading
  // getBoundingClientRect forces layout, and this component re-renders on every
  // streamed token.
  const askRef = useRef<HTMLDivElement>(null)
  const askTop = useRef<number | null>(null)
  const wasEmpty = useRef(false)
  const empty = landing && chat.length === 0
  // The sent question stands in (`awaiting`) only in a chat with turns
  // already. An empty full-screen chat keeps its centred bar, the send
  // button's dots saying it was heard, until the real turns arrive and the
  // bar moves down as it always has (Patrick: the stand-in flashed in the
  // middle of the screen, then jumped as the layout changed under it).
  const standIn = waiting && !empty
  useLayoutEffect(() => {
    const bar = askRef.current
    if (!bar) return
    const from = askTop.current
    if (wasEmpty.current && !empty && from !== null && !prefersStill()) {
      const travelled = from - bar.getBoundingClientRect().top
      // `animate` is optional-called: jsdom has no Web Animations API, so a
      // component test would otherwise die on a purely decorative flourish.
      if (travelled) {
        bar.animate?.(
          [{ transform: `translateY(${travelled}px)` }, { transform: 'translateY(0)' }],
          // Paced with the CSS entrances (`rise-in`, teacher.css) and eased
          // the same way — this travels much further than any of them, so it
          // gets the longer end of the range. Retune the two together.
          { duration: 560, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' },
        )
      }
    }
    wasEmpty.current = empty
    askTop.current = bar.getBoundingClientRect().top
  }, [empty])

  // A theme switch on the empty landing replays its entrance — the picture,
  // the greeting and the bar rise in together again, so the page reads as
  // re-lit rather than recoloured underneath you. The CSS animations are
  // restarted in place through the Web Animations API (cancel, then play)
  // instead of by remounting: a remount would throw away a half-typed
  // question. Reduced motion needs no check here — teacher.css sets those
  // animations to `none`, so there is nothing to replay. Optional-called for
  // jsdom, which has no getAnimations.
  const theme = useTheme()
  const lastTheme = useRef(theme)
  useEffect(() => {
    if (lastTheme.current === theme) return
    lastTheme.current = theme
    if (!empty) return
    const landingParts = [
      ...(scrollRef.current?.querySelectorAll('.landing-hero, .landing-greeting') ?? []),
      askRef.current,
    ]
    for (const part of landingParts)
      for (const animation of part?.getAnimations?.() ?? []) {
        animation.cancel()
        animation.play()
      }
  }, [theme, empty])

  // What the ask bar invites, which is not always the same offer. The old copy
  // promised books and PDFs whenever there was no graph — fine back when a
  // library was the price of admission, and a lie now that the assistant is
  // the landing surface for everyone. Only name the library when there is one.
  // The placeholder is where `@` is taught, because it is the only help
  // surface a reader is already looking at when they would need it. Every
  // variant names it: the gesture is the same with a graph, without one, and
  // with a library. The graph variant also teaches the lecture, and only that
  // one does — a lecture needs papers on screen to be about, so offering it
  // with no graph would advertise something the bar cannot do.
  //
  // **`@` is named again** (v8.25.0, Patrick). All three used to end "…or @
  // a paper", and for a while the graph variant taught `/` too; a verb and
  // two prefixes in one line read as a legend, so the prefix went, leaving
  // the tour to teach it. With chats per tool, `@` reaches more (a paper, or
  // another chat), and Patrick wanted it in view again. One prefix, no `/`
  // (a lecture is asked for in words); a narrow panel cuts the line with an
  // ellipsis, and the ⓘ over the bar (`ComposerNotes`) keeps the full tip.
  // With chips waiting, the bar asks for the question they wait on: chips
  // alone send nothing (v8.29.0), and a greyed Send shouldn't be the only
  // sign of why.
  const askPlaceholder =
    !nova && landing
      ? 'Search for a paper by title, author or topic, or paste an arXiv link…'
      : attachedQuote
        ? 'Ask Nova anything about this passage…'
        : attached.length
          ? 'Now ask Nova about what you attached…'
          : view
            ? view.copy.placeholder
            : hasGraph
              ? 'Ask Nova about these papers or for a lecture; @ a paper or chat…'
              : libraryItems.length > 0
                ? 'Ask Nova about your books, PDFs or the literature; @ a paper or chat…'
                : 'Ask Nova a research question, or @ a paper or chat…'

  // The one-line "Answers also draw on …" note above the ask bar, naming the
  // 📚 picker's state. It had a second half until v7.21.0 — "the lecture
  // (🎓)" — which went with that picker: a lecture is a turn now, so the
  // conversation itself says what the answer can draw on.
  //
  // Every panel shape since v8.28.0. It was graph mode only while the landing
  // chip wore its own count ("2 sources") a centimetre below; now the chip is
  // just its name, "Sources", and this line is where the state is
  // spelled out everywhere (docked, the picker is a bare icon in the bar).
  const askContextParts: string[] = []
  if (scopeIds.length > 0) {
    askContextParts.push(`${scopeIds.length} source${scopeIds.length > 1 ? 's' : ''} (📚)`)
  }

  // Which sources the researcher may search: 📚 Library. ONE picker, rendered
  // in one of two places depending on the shape the panel is in (v8.28.0):
  //   • landing — a labelled chip in the tool row directly under the bar,
  //     beside the paper filters, with the room to wear its label;
  //   • docked — a round icon inside the bar beside 🗑, never lit; narrowed,
  //     it wears the same corner count badge as the chip, because a row of icon-only
  //     chips under a ~340px bar read as clutter.
  // It left the bar in v7.11.0, when the pill held three controls and a
  // textarea; one quiet icon is a different thing.
  // At ONE source too, not two. The gate used to be `> 1` on the reading that
  // a lone source leaves no choice to make — but "use it / don't" is a choice,
  // and it's the one a reader with a single uploaded book most wants: without
  // the picker there was no way to ask a question *without* their textbook in
  // play. The empty scope (`scopeArg = []`) was already plumbed end to end.
  const sourcePicker = (
    <SourcePicker
      scope={sources}
      dataTour="source-scope"
      open={openScope === 'sources'}
      onOpenChange={(nowOpen) => setOpenScope(nowOpen ? 'sources' : null)}
    />
  )

  // Model (v8.33.0): the researcher's model for this conversation, first of
  // the bar's pickers wherever they are (Patrick), to 📚's left — a chip
  // leading the landing row, an icon in the docked bar.
  const modelPicker = (
    <ModelPicker
      conversationKey={activeKey}
      dataTour="model-picker"
      open={openScope === 'model'}
      onOpenChange={(nowOpen) => setOpenScope(nowOpen ? 'model' : null)}
    />
  )

  // The view's own control (Skylab's run mode switch, stage 5), last of the
  // bar's pickers: after Model and 📚, before send.
  const viewControl = view?.barControl?.({
    open: openScope === 'view',
    onOpenChange: (nowOpen) => setOpenScope(nowOpen ? 'view' : null),
  })

  // The paper filters, beside the library picker in the landing chat's tool
  // row — and only there (v8.28.0; see `activeOptions`). Its popover anchors
  // to that row (`.ask-tools` is positioned), so it spans the panel rather
  // than the button that opened it. It was two controls until v7.18.0, when
  // the "Find papers" toggle beside it was replaced by typing `@`.
  const searchControls = (
    <SearchControls
      options={searchOptions}
      onOptions={setSearchOptions}
      provider={provider}
      open={openScope === 'filters'}
      onOpenChange={(nowOpen) => setOpenScope(nowOpen ? 'filters' : null)}
    />
  )

  // Which lecture turn is expanded. **Derived, with an override** rather than
  // stored per turn: the rule is "the newest lecture is open, the ones behind
  // it are folded", which is a fact about the whole conversation and would
  // need an effect per arriving lecture to maintain as state. So the default
  // is computed here and `openByReader` holds only the turns whose state the
  // reader has actually changed — nothing to keep in sync, and a lecture that
  // arrives while they are reading an older one folds that older one without
  // touching their choice about it.
  //
  // Keyed by turn index, like `activeChatBeat`. Indices move when a failed
  // turn is dropped; overrides are not tracked through every mutation. A stale
  // entry would fold the wrong lecture, and the cost of being wrong here is a
  // caret the reader clicks once.
  //
  // **Kept per chat, outside the panel** (v9.0.0, Patrick): going to another
  // view remounts the panel (it is keyed on the workspace epoch), and the
  // choices lived in its state, so a lecture folded away opened again on
  // every switch. `lectureFolds` holds them for the sitting.
  const [, refold] = useState(0)
  const openByReader = lectureFolds.get(activeKey) ?? NO_FOLDS
  const newestLecture = chat.reduce(
    (latest, message, index) => (message.beats?.length ? index : latest),
    -1,
  )
  /**
   * Fold a lecture turn the reader has, or open it, and remember that.
   *
   * @param index The lecture's turn.
   */
  const toggleFold = (index: number) => {
    lectureFolds.set(activeKey, {
      ...openByReader,
      [index]: !(openByReader[index] ?? index === newestLecture),
    })
    refold((count) => count + 1)
  }

  // The conversation's turns, rendered identically wherever they land — in
  // the Q&A section beside a graph, or as the whole panel without one.
  // **A turn asked beside another view links there** (v9.0.0, stage 4a). What
  // it would light (its graph's papers, its passages in the Reader, since
  // v9.71.0 its course's concepts) is in that view, so clicking the answer, a `[n]`, a quote or a beat goes there
  // first, keeping the turn in view (`anchorTurn`), then lights it. The
  // navigation's own resets have happened by then: the highlight clears on
  // a thread switch and a graph load (`store/highlight`).
  const goLight = (index: number, tag: TurnTag, light: () => void) => {
    leaving()
    anchorTurn(activeKey, index)
    void dispatch(openTag({ tag, chatId: activeKey })).then(light)
  }
  const elsewhere = (message: ChatMsg, index: number) => {
    const stamped = chat[index - 1]?.tag
    // No one view holds a bridge question's papers, and no graph: its `[n]`s
    // are gold paper refs, each opening its paper (`askAt`). Answers saved
    // before that also carry graph refs, which with a click handler render
    // as the blue spotlight chip; without one they fall through to gold.
    // Checked first, so it holds wherever the question was asked.
    if (message.role === 'assistant' && stamped?.tool === 'across') return { onRefClick: undefined }
    if (message.role !== 'assistant' || message.failed || !stamped || owns(index)) return {}
    // The thread it was asked beside, found again by its paper once its own
    // has gone (v10.12.0, `tagThread`): what it lights goes there.
    const found = tagThread(explorationRecord, stamped)
    if (!found) return {}
    const tag = { ...stamped, threadId: found.id }
    const beats = message.beats ?? []
    if (tag.tool === 'graph') {
      const grounded = message.cited?.length
        ? message.cited
        : [...new Set(beats.flatMap((beat) => beat.node_ids))]
      const glow = (ids: string[]) => () => dispatch(highlightSet(ids))
      return {
        active: false,
        activeBeat: null,
        onActivate: grounded.length ? () => goLight(index, tag, glow(grounded)) : undefined,
        onRefClick: (nodeId: string) => goLight(index, tag, glow([nodeId])),
        onBeatClick: beats.length
          ? (_beatIndex: number, beat: Beat) => goLight(index, tag, glow(beat.node_ids))
          : undefined,
        onBeatStep: undefined,
      }
    }
    if (tag.tool === 'reader') {
      const show = (lit: Omit<Parameters<typeof passagesLit>[0], 'threadId' | 'scroll'>) => () =>
        dispatch(passagesLit({ threadId: tag.threadId, scroll: true, ...lit }))
      return {
        active: false,
        activeBeat: null,
        onActivate: beats.length
          ? undefined
          : () => goLight(index, tag, show({ answer: index, ...answerLight(chat, index) })),
        onQuote: (quote: string) =>
          goLight(
            index,
            tag,
            show({ answer: null, passage: null, places: [], labels: [], quotes: [quote] }),
          ),
        onBeatClick: beats.length
          ? (beatIndex: number) =>
              goLight(
                index,
                tag,
                show({
                  answer: index,
                  beat: beatIndex,
                  ...beatLight(beats[beatIndex]),
                  places: [],
                  quotes: [],
                }),
              )
          : undefined,
        onBeatStep: undefined,
      }
    }
    if (tag.tool === 'knowledge') {
      // A course answer (v9.71.0): its concepts light in gold there, and a
      // lesson it read (its step, its grounding line) opens there.
      const concepts = message.concepts ?? []
      return {
        active: false,
        activeBeat: null,
        onActivate: concepts.length
          ? () =>
              goLight(index, tag, () =>
                dispatch(conceptsLit({ threadId: tag.threadId, answer: index, ids: concepts })),
              )
          : undefined,
        onConcept: (nodeId: string) =>
          goLight(index, tag, () => dispatch(knowledgeOpened({ threadId: tag.threadId, nodeId }))),
        onBeatClick: undefined,
        onBeatStep: undefined,
      }
    }
    return {}
  }

  // A question the router placed elsewhere, or edited from elsewhere
  // (2026-12-29), offers to be asked where it was typed (stage 4b), while nothing else is being asked. Not when the two
  // read as one place: a bridge question typed in General shows as General
  // (`shownPlace`), and "Ask from General instead" under a General tag
  // offers nothing the reader can see (Patrick).
  const placedInstead = (message: ChatMsg, index: number) => {
    // Offered at once (Patrick, 2026-12-17), its answer still coming or not:
    // only another question's answer in flight holds it back.
    if (message.role !== 'user' || !message.placedFrom || (asking && !answering(index)))
      return undefined
    const typedAt = message.placedFrom === 'general' ? undefined : message.placedFrom
    if (tagKey(typedAt) === tagKey(message.tag)) return undefined
    // Said in words, both ends: what it was asked as, and what a click asks
    // instead (Patrick, 2026-10-30). Not "Nova took this as", since
    // an edit goes back to its place by the reader's own doing.
    const placed = placePhrase(explorationRecord, message.tag)
    const typed = placePhrase(explorationRecord, typedAt)
    const tookAs = placed ? `a question about ${placed}` : 'a general question'
    const instead = typed ? `about ${typed}` : 'as a general question'
    return {
      label: tagLabel(explorationRecord, typedAt),
      hint: `Asked as ${tookAs}. Click to ask it ${instead} instead.`,
      onAsk: () => askInstead(index),
    }
  }

  // **Filtered by where it was asked** (v9.0.0, stage 4a): once a chat
  // crosses views, a menu over it picks one place, and only the exchanges
  // asked there show. Per chat, and kept across views and explorations
  // for the sitting (`chatFilter`; Patrick, 2026-12-24): it was forgotten
  // on leaving the chat, and on every view switch that remounted this.
  const [, filterChanged] = useState(0)
  const filtered = chatFilter(activeKey)
  const tagChoices = useMemo(() => {
    const seen = new Map<string, TagChoice>()
    for (const message of chat) {
      const key = tagKey(message.tag)
      if (message.role !== 'user' || seen.has(key)) continue
      // A bridge question is General here, as on its bubble (`shownPlace`).
      const place = shownPlace(message.tag)
      const label = tagLabel(explorationRecord, place)
      seen.set(key, {
        key,
        label,
        paper: place ? label.slice(0, label.lastIndexOf(' › ')) : null,
        tool: place ? placeToolName(place.tool) : null,
      })
    }
    return [...seen.values()]
  }, [chat, explorationRecord])
  // A place no question here is from any more shows everything.
  const shownTag =
    filtered !== null && tagChoices.some((choice) => choice.key === filtered) ? filtered : null
  const shown = (index: number) => {
    if (shownTag === null || tagChoices.length < 2) return true
    const question = chat[chat[index]?.role === 'user' ? index : index - 1]
    return tagKey(question?.tag) === shownTag
  }

  const chatTurns = chat.map((message, index) => {
    if (!shown(index)) return null
    // Beside the course or the Reader, a turn is that view's: its answers
    // light passages there when they are its own (`owns`), and its own are
    // the ones it can retry or answer quickly (v9.0.0).
    if (view) {
      const lights = !!passages && owns(index)
      // In Skylab (v9.21.0), the changes in an answer to a question asked
      // here are proposals: waiting in the file to accept or reject, or
      // offered as Insert / Replace (Add to note / Replace note) to propose.
      const codeActions =
        view.tool === 'skylab' && message.role === 'assistant' && !message.failed && owns(index)
          ? (code: string, meta?: string, language?: string) => (
              <CodeActions
                writing={asking && isLive(message, index)}
                path={chat[index - 1]?.tag?.path ?? ''}
                code={code}
                meta={meta}
                language={language}
                cellId={chat[index - 1]?.tag?.cellId}
              />
            )
          : null
      return (
        <CodeActionsContext.Provider key={`c${index}`} value={codeActions}>
          <PaperRefContext.Provider value={codeActions ? (view.openPlace ?? null) : null}>
            <ChatMessage
              key={`c${index}`}
              message={message}
              onReveal={followReveal}
              {...tags(message, index)}
              onThreadOpen={openBorrowed}
              // A lecture's turn is its beats (v8.50.0): nothing of its own to
              // light, so it is neither clicked nor shown lit as a whole.
              active={!message.beats?.length && lights && passages?.active === index}
              onActivate={
                passages &&
                lights &&
                message.role === 'assistant' &&
                !message.failed &&
                !message.beats?.length
                  ? () => passages.onActivate(index)
                  : undefined
              }
              onQuote={lights ? passages?.onQuote : undefined}
              onConcept={lights ? view.openConcept : undefined}
              activeBeat={
                lights && passages?.activeBeat?.answer === index ? passages.activeBeat.beat : null
              }
              beatsOpen={openByReader[index] ?? index === newestLecture}
              onToggleBeats={message.beats?.length ? () => toggleFold(index) : undefined}
              onBeatClick={
                lights && passages?.onBeat
                  ? (beatIndex) => passages.onBeat?.(index, beatIndex)
                  : undefined
              }
              onBeatStep={
                lights && passages?.onBeat
                  ? (beatIndex, step) => passages.onBeat?.(index, beatIndex + step)
                  : undefined
              }
              streaming={asking}
              working={asking && isLive(message, index)}
              onRetry={message.failed && owns(index) ? () => retryInView(index) : undefined}
              onQuick={
                asking && index === chat.length - 1 && owns(index) && !message.beats?.length
                  ? () => retryInView(index, true)
                  : undefined
              }
              onPaperSeed={onPaperSeed}
              onPaperRead={onPaperRead}
              provider={viewProvider}
              onEnlarge={setLightbox}
              onInteractive={busy ? undefined : makeInteractive}
              onContinueInSkylab={continueInSkylab(message)}
              askInstead={placedInstead(message, index)}
              onEdit={editable(message, index)}
              editHere={editHere(index)}
              turn={index}
              {...elsewhere(message, index)}
            />
          </PaperRefContext.Provider>
        </CodeActionsContext.Provider>
      )
    }
    // Clicking the bubble re-lights the answer's whole grounding set — so it's
    // only a control while at least one of those papers is actually on the
    // graph. Since the conversation now outlives the graph it was written
    // against, an older answer can cite nothing that's still loaded, and a
    // clickable bubble that highlights nothing is the same dead pointer its
    // `[n]` chips grey out for. Partial overlap still counts: lighting the
    // papers that *are* here is useful.
    //
    // A lecture turn has no `cited` — its papers live on its beats — so the
    // whole-turn set is every beat's papers, deduped. Clicking the bubble
    // lights the lecture's full scope; clicking a beat lights that beat's.
    const grounded =
      message.cited && message.cited.length > 0
        ? message.cited
        : [...new Set((message.beats ?? []).flatMap((beat) => beat.node_ids))]
    const clickable = message.role === 'assistant' && grounded.length > 0
    return (
      <ChatMessage
        key={`c${index}`}
        message={message}
        onReveal={followReveal}
        {...tags(message, index)}
        onThreadOpen={openBorrowed}
        active={activeChat === index}
        streaming={asking || searching}
        // Only the turn being generated gets the live trace treatment (`isLive`);
        // every other turn's trace stays folded.
        working={(asking || searching) && isLive(message, index)}
        onActivate={clickable ? () => onChatClick(index, grounded) : undefined}
        // Retried and re-asked only where it was asked (v9.0.0): a turn from
        // another view needs that view's context.
        onRetry={message.failed && owns(index) ? () => retryAnswer(index) : undefined}
        // ⚡ Quick response, on the answer still searching (v8.30.0). A
        // lecture has no tools to skip, and a direct search is not an answer.
        onQuick={
          asking && index === chat.length - 1 && owns(index) && !message.beats?.length
            ? () => quickAnswer(index)
            : undefined
        }
        onRefClick={onRefClick}
        onPaperSeed={onPaperSeed}
        onPaperRead={onPaperRead}
        provider={provider}
        onEnlarge={setLightbox}
        onInteractive={busy ? undefined : makeInteractive}
        onContinueInSkylab={continueInSkylab(message)}
        // A lecture answered in the chat: this turn's beats, lit one at a
        // time. `activeChatBeat` addresses a beat by turn as well as index,
        // since a conversation can hold more than one lecture.
        activeBeat={activeChatBeat?.turn === index ? activeChatBeat.beat : null}
        beatsOpen={openByReader[index] ?? index === newestLecture}
        onToggleBeats={message.beats?.length ? () => toggleFold(index) : undefined}
        onBeatClick={
          message.beats?.length
            ? (beatIndex, beat) => onChatBeatClick(index, beatIndex, beat)
            : undefined
        }
        // Back / Next on the lit beat, as the Reader's guided read has.
        onBeatStep={
          message.beats?.length
            ? (beatIndex, step) => {
                const target = message.beats?.[beatIndex + step]
                if (target) onChatBeatStep(index, beatIndex + step, target)
              }
            : undefined
        }
        // Only offered on a turn a *model* routed, and while nothing else is
        // running — or on the very turn that is running (Patrick,
        // 2026-12-17: offered the moment the route is known), which a click
        // stops and replaces (`reroute`). Another turn's answer in flight
        // still holds it back: a reroute sends a new message, and two at
        // once would abort each other.
        onReroute={
          message.routedTo && owns(index) && !searching && (!asking || isLive(message, index))
            ? () => {
                if (isLive(message, index)) stopChat(activeKey)
                followNextTurn()
                reroute(index)
              }
            : undefined
        }
        askInstead={placedInstead(message, index)}
        onEdit={editable(message, index)}
        editHere={editHere(index)}
        turn={index}
        {...elsewhere(message, index)}
      />
    )
  })

  // Docked, its size goes on whichever axis it docks along, and the slide
  // keyframes read it (`--panel-width` / `--panel-height`, index.css).
  const dockStyle = landing
    ? undefined
    : alongBottom
      ? ({ height: size, '--panel-height': `${size}px` } as CSSProperties)
      : ({ width: size, '--panel-width': `${size}px` } as CSSProperties)
  // One name in every view (v9.0.0, Patrick): the astronaut, Nova.
  const title = 'Nova — your AI research assistant'
  return (
    <section
      ref={sectionRef}
      className={`teacher${landing ? ' landing' : ` dock-${floating ? 'float' : dock}`}${view ? ` ${view.copy.className}` : ''}${landing && chat.length === 0 ? ' empty' : ''}${drafted ? ' drafted' : ''}${collapsed && !panel.present ? ' collapsed' : ''}${panel.closing ? ' closing' : ''}${reopening ? ' reopening' : ''}`}
      data-tour="assistant-panel"
      style={floating && !landing ? { ...dockStyle, ...spotStyle(floatSpot) } : dockStyle}
      onAnimationEnd={onDockAnimationEnd}
      onKeyDown={onPanelKeyDown}
    >
      {/* Nothing to resize against on the landing surface — it owns the body. */}
      {!landing && (
        <div
          className={`panel-resize-handle${alongBottom ? ' horizontal' : ''}${dragging ? ' dragging' : ''}`}
          onPointerDown={onHandlePointerDown}
          role="separator"
          aria-orientation={alongBottom ? 'horizontal' : 'vertical'}
          aria-label="Resize panel"
        />
      )}
      {/* Nova waving from the right margin of a full-screen chat, once the
          painting over the greeting has gone (v9.7.0, Patrick). Decorative,
          and never shrunk: teacher.css hides it when the margin is too
          narrow to hold it whole (v9.15.1). */}
      {landing && chat.length > 0 && (
        <img className="nova-margin" src="/nova-wave.webp" alt="" aria-hidden="true" />
      )}
      {/* And blasting off from the top of the left margin, opposite the
          wave (Patrick). Same rules: decorative, fixed size, hidden rather
          than squeezed when the margin is narrow. */}
      {landing && chat.length > 0 && (
        <img
          className="nova-margin nova-blastoff"
          src="/nova-blastoff.webp"
          alt=""
          aria-hidden="true"
        />
      )}
      <div className="teacher-head">
        {/* The landing surface has no panel title and nothing to close — the
            row would be an empty strip of chrome. */}
        {!landing && (
          <div
            className="teacher-head-top"
            onPointerDown={onWindowPointerDown}
            onPointerMove={onWindowPointerMove}
            onPointerUp={onWindowPointerUp}
            onPointerCancel={onWindowPointerUp}
            title={floating ? 'Drag to move Nova' : undefined}
          >
            <span className="teacher-title">{title}</span>
            {/* The dock buttons and the ✕: the tour's "Dock it, or pop it
                out" stop outlines them together (v9.81.0). */}
            <div className="teacher-head-right" data-tour="nova-dock">
              {onDockChange && !floating && (
                <button
                  type="button"
                  className="link-btn dock-flip"
                  onClick={() => moveDock(dock === 'right' ? 'bottom' : 'right')}
                  title={dock === 'right' ? 'Dock Nova along the bottom' : 'Dock Nova on the right'}
                  aria-label={
                    dock === 'right' ? 'Dock Nova along the bottom' : 'Dock Nova on the right'
                  }
                >
                  <DockGlyph to={dock === 'right' ? 'bottom' : 'right'} />
                </button>
              )}
              {/* Pop out over the view, or back to the edge it left (v9.15.0). */}
              {onFloatChange && (
                <button
                  type="button"
                  className="link-btn dock-flip"
                  onClick={() => moveFloat(!floating)}
                  title={
                    floating
                      ? dock === 'right'
                        ? 'Dock Nova on the right'
                        : 'Dock Nova along the bottom'
                      : 'Pop Nova out over the view'
                  }
                  aria-label={
                    floating
                      ? dock === 'right'
                        ? 'Dock Nova on the right'
                        : 'Dock Nova along the bottom'
                      : 'Pop Nova out over the view'
                  }
                >
                  <DockGlyph to={floating ? dock : 'float'} />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={closeNova}
                  aria-label="Close Nova"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
        {!landing && <DockChatPicker chatId={activeKey} explorations={explorations} />}
      </div>

      {/* One scroller, holding the conversation and nothing else.
          It held **sections** from v7.10.0 to v7.21.0 — a Lecture section
          above a Chat one, each behind its own caret — because the panel had
          two things in it that had to be able to coexist. Deleting the lecture
          half left one section, and a caret whose only job was folding away
          the whole point of the panel: a "CHAT" header over the chat, in a
          panel already titled "AI Teacher & Discovery" (since v8.25.0 "Citation
          Graph Assistant"), with a ✕ next to it
          that does the same job more honestly. So the sections are gone and
          the two shapes are now the same shape. The follow-the-bottom effect
          above watches this box, so a streaming answer keeps itself in view. */}
      {/* What the view points at, under the header (Skylab: a file's chats
          in another exploration, v9.21.0). */}
      {view?.notice}
      {/* No chat to talk in (2026-12-18): the one it had only found a paper,
          and went when the paper opened (`chats.searchOnly`). */}
      {noChat && (
        <div className="teacher-start">
          <p className="teacher-hint">
            No chats in this exploration yet. Start one, or just ask below.
          </p>
          <button
            type="button"
            className="teacher-start-btn glow-btn"
            onClick={() => void dispatch(newDockChat())}
            title="Start a new chat with Nova beside this view"
          >
            Start chatting
          </button>
        </div>
      )}
      {!noChat && (
        <div
          className="teacher-scroll"
          ref={scrollRef}
          onScroll={onTranscriptScroll}
          data-tour="assistant-turns"
        >
          {tagChoices.length > 1 && (
            <TagFilter
              tags={tagChoices}
              value={shownTag}
              onChange={(tag) => {
                chatFilterSet(activeKey, tag)
                filterChanged((count) => count + 1)
              }}
            />
          )}
          {chatTurns}
          {/* The question just sent, and Nova thinking, until its turns arrive
            (`awaiting`): the same bubble and the same hopping dots the real
            ones open with, so the swap doesn't show. Not in an empty chat
            (`standIn`). */}
          {standIn && (
            <>
              <ChatMessage
                message={{ role: 'user', text: pending.question }}
                active={false}
                streaming
                onEnlarge={setLightbox}
              />
              <ChatMessage
                message={{ role: 'assistant', text: '', unfinished: true }}
                active={false}
                streaming
                onEnlarge={setLightbox}
              />
            </>
          )}
          {/* Under the last message, what the view adds there (Skylab's
            Accept all / Reject all, v9.21.0). */}
          {chat.length > 0 && view?.footer}
          {chat.length === 0 &&
            !standIn &&
            (view ? (
              <div className="teacher-hint">{view.copy.hint}</div>
            ) : landing ? (
              <>
                {/* Decorative — the greeting below is the content, so the
                  picture stays out of the accessibility tree. Two cuts of the
                  same painting, one per theme (teacher.css picks). */}
                <img
                  className="landing-hero landing-hero-dark"
                  src="/curious-astronaut-dark.webp"
                  alt=""
                />
                <img
                  className="landing-hero landing-hero-light"
                  src="/curious-astronaut-light.webp"
                  alt=""
                />
                {/* Nova introduces itself where people meet it first (v9.0.0, Patrick). */}
                <h1 className="landing-greeting">
                  {nova
                    ? 'Hi, I’m Nova! What do you want to explore?'
                    : 'What paper do you want to explore?'}
                </h1>
              </>
            ) : hasGraph ? (
              <div className="teacher-hint">
                Ask Nova about the papers on the graph — or ask for a lecture on them, on the
                references, or on a paper by name.
              </div>
            ) : (
              <div className="teacher-hint">
                Ask Nova a question, answered straight from your uploaded sources — books, PDFs, and
                pages — and cited by page. No graph needed.
              </div>
            ))}
          {(error || searchError) && <div className="teacher-error">{error ?? searchError}</div>}
        </div>
      )}

      <ChatBelow
        open={away && !noChat}
        working={busy}
        onDown={() => {
          if (scrollRef.current) glideToBottom(scrollRef.current)
        }}
      />
      {/* Bar and tool row move as one thing — which is why the FLIP below
          measures this wrapper rather than the form: on the landing surface
          the whole group drops from the optical centre to the bottom on the
          first question, and a row that snapped down while the bar above it
          slid would read as two separate controls. */}
      {/* With no chat, the bar stays: a question sent starts one (below). */}
      <div className="ask-dock" ref={askRef}>
        {/* One line each, cut short with an ⓘ for the whole when the panel
            is narrow (v8.25.0, `ComposerNotes`). */}
        <ComposerNotes
          notes={[
            ...(!view && hasGraph && pickedCount > 0
              ? [
                  `Scoped to ${pickedCount} hand-picked paper${pickedCount > 1 ? 's' : ''} — lectures and answers focus on your selection, whatever the filters show (clear it on the graph to widen), unless a message names its own papers.`,
                ]
              : []),
            ...(askContextParts.length > 0
              ? [`Answers also draw on ${askContextParts.join(' · ')}.`]
              : []),
            view
              ? view.copy.context
              : hasGraph && subject?.identity
                ? `Asking about ${subject.title} · ${scopeCount} papers`
                : subject?.identity
                  ? `Asking from ${subject.title} · Search and discuss across your exploration`
                  : // A chat names itself (v8.31.0: Chats in the rail, each
                    // titled from its first question), not a fixed "General".
                    `${subject?.title ?? 'Chat'} · Search and discuss across your exploration`,
          ]}
          tip={
            view
              ? view.copy.tip
              : landing
                ? 'Type @ and press Enter to search for papers, or arrow down to a paper and press Enter to open it in a thread of its own. A paper’s Chat about (or Shift+Enter) attaches it to your question instead, as Enter does for another chat from this exploration.'
                : 'Type @ to name a paper on this graph (the answer starts from it) or to bring another chat from this exploration into your question. To find or open papers not on the graph, use a chat (Chats in the rail). The chat’s name under the title switches which chat you talk in.'
          }
        />
        {/* The passage a highlight's Chat attached (v8.26.0), over the bar. */}
        {attachedQuote && (
          <div className="course-quote" role="group" aria-label="Attached passage">
            <div className="course-quote-body">
              <p className="course-quote-text">“{attachedQuote.text.trim()}”</p>
              <p className="course-quote-from">From {attachedQuote.from}</p>
            </div>
            <button
              type="button"
              className="link-btn course-quote-clear"
              onClick={() => {
                clearQuote()
                inputRef.current?.focus()
              }}
              aria-label="Remove the attached passage"
              title="Remove the attached passage"
            >
              ✕
            </button>
          </div>
        )}
        <AttachedChips
          chips={attached.map((choice) => ({
            key: attachmentKey(choice),
            kind: choice.kind,
            title: choice.kind === 'paper' ? choice.paper.title : threadLabel(choice.thread),
          }))}
          onRemove={(key) => {
            setAttached((current) => current.filter((choice) => attachmentKey(choice) !== key))
            inputRef.current?.focus()
          }}
        />
        <form
          className={`teacher-ask${asking || searching || waiting ? ' is-working' : ''}`}
          data-tour="ask"
          onSubmit={onAsk}
        >
          {/* The `@` dropdown, anchored to the bar (which is positioned) and
              opening upward — the composer sits at the bottom of the panel, so
              a list below it would open off-screen. */}
          {mentionsPanel.present && (
            <MentionSuggestions
              threads={shownMentions.threads}
              ownHeading="Discussions in this exploration"
              papers={shownMentions.papers}
              search={shownMentions.search}
              highlighted={shownMentions.highlighted}
              loading={shownMentions.loading}
              step={shownMentions.step}
              onPick={pickMention}
              onSearch={searchMention}
              onOpen={landing && shownMentions.search ? openMention : undefined}
              closing={mentionsPanel.closing}
              onAnimationEnd={mentionsPanel.onAnimationEnd}
            />
          )}
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => {
              setInput(event.target.value)
              syncComposer(event.target)
            }}
            // Clicking and arrowing move the caret without changing the text,
            // and a mention is defined relative to the caret — so the dropdown
            // has to re-read on both, or it goes on offering candidates for a
            // mention the reader has navigated out of.
            onKeyUp={(event) => syncComposer(event.currentTarget)}
            onClick={(event) => syncComposer(event.currentTarget)}
            onBlur={() => mentions.reset()}
            onKeyDown={onInputKeyDown}
            rows={1}
            // Typos are underlined as they are typed (the browser's own
            // spellcheck, every chat bar), and corrected where the browser
            // does that itself; nothing is rewritten behind the reader's back,
            // so `@` mentions, ids, titles and math stay as typed.
            spellCheck
            autoCorrect="on"
            placeholder={askPlaceholder}
            aria-label="Ask Nova a question"
          />
          {/* Docked, 📚 Library rides inside the bar as one round icon beside
              🗑 (v8.28.0): the 340px panel has no room for a labelled row
              under the bar, and a row of icon-only chips there read as
              clutter. Paper filters don't come along — they belong to the
              General chat, the one that searches papers. */}
          {/* Model first, then 📚 (Patrick, v8.33.0), as in the landing row. */}
          {!landing && modelPicker}
          {!landing && sourcePicker}
          {!landing && viewControl}
          {/* One button, two jobs. While an answer streams it shows the same
              hopping dots the lecture buttons wear — and hovering turns it into a
              stop, so the control that says "working" is also the one that ends
              it. Deliberately not disabled mid-flight: that was the old ellipsis,
              which looked inert and offered no way out of a long run. */}
          <button
            type={asking || searching || waiting ? 'button' : 'submit'}
            className={asking ? 'is-stop' : undefined}
            disabled={
              (!asking && (!input.trim() || (!!view && !view.available))) || searching || waiting
            }
            onClick={asking ? stopAsk : undefined}
            title={asking ? 'Stop generating' : undefined}
            aria-label={asking ? 'Stop generating' : 'Ask'}
          >
            {asking ? (
              <>
                <HopDots />
                <span className="stop-glyph" aria-hidden="true" />
              </>
            ) : searching || waiting ? (
              // A direct search is short and has no partial result worth
              // keeping, so it shows progress without offering a stop; so
              // does a question the Reader is still routing (`awaiting`),
              // which has nothing yet to stop.
              <HopDots />
            ) : (
              <SendGlyph />
            )}
          </button>
        </form>
        {/* The landing chat's tool row: 📚 Library and ▽ Paper filters as
            labelled chips directly beneath the bar, near what they modify and
            out of the pill. There is room for the words here, and it's where
            a first-time reader meets them. Docked there is no row at all
            (v8.28.0) — 📚 moves into the bar and the filters stay behind.
            The funnel spent v7.21.0 → v8.27.0 inside the pill (Patrick,
            2026-09-14). The library picker renders nothing without a library,
            so the filters are often the row's only chip. */}
        {landing && (
          <div className="ask-tools">
            {nova && modelPicker}
            {nova && sourcePicker}
            {viewControl}
            {searchControls}
          </div>
        )}
      </div>

      {/* On <body>, not in the panel: the full-screen chat sizes every
          child to its reading column, and as a size container it would
          also be the fixed pill's frame (Patrick saw a 720px-wide pill). */}
      {answerSelection &&
        createPortal(
          <SelectionMenu
            selection={answerSelection}
            label="Highlighted answer text"
            // While Nova is answering, only Chat: the others would ask now.
            actions={ANSWER_MENU.filter((item) => !busy || item.action === 'chat').map((item) => ({
              label: item.label,
              title: item.title,
              onPick: (passage) => pickAnswerPassage(item, passage),
            }))}
          />,
          document.body,
        )}
      <Lightbox figure={lightbox} onClose={() => setLightbox(null)} />
    </section>
  )
}
