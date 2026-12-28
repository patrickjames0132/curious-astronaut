/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Curious Astronaut — the shell. Composes the header, the drawers, and the body; owns only
 * what it alone renders: drawer visibility, the seed-search instance (its
 * three render sites — the header form, the hit-list overlay, the submit
 * routing — all live here), and the loading/error overlays.
 *
 * **The body has three states, and the seams matter.** In General (no seed)
 * the assistant is the landing surface (a centred chat, the app's front door)
 * and the overlays get their own layer over the body. A paper thread shows
 * either its **card home** (`tools/ToolCards`) or the tool a card opened.
 * Since v9.0.0 (the OnePager's "One assistant", stage 3) **one assistant**
 * docks beside every view, against the right edge or the bottom, floats
 * over it as a window (v9.15.0), or waits behind a floating astronaut when
 * closed; each view lends it its words and how it
 * asks (`assistant/views`). The `Teacher` element stays at one position in
 * the tree across all of it.
 * Thread navigation remounts the graph and chat with distinct keys; their
 * durable state lives in the store.
 *
 * Everything cross-cutting lives in the store (see `store/README.md`):
 * the workspace (graph + discoveries + layout), the transcript, and the
 * highlight ids. The old shell's transcript-duplicating refs and remount
 * plumbing died with that move — Save reads the store, not a hoisted copy.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  getSettings,
  handoffSkylabNotebook,
  locateSkylabFolder,
  locateSourceFolder,
  needsServer,
  type Source,
} from './api'
import { documentRef } from './reader/askReader'
import { getBuildShape, sameBuild, useBuildShape } from './graph/buildShape'
import { applyConfiguredDefault, setTheme, useTheme } from './ui/theme'
import { useAppDispatch, useAppSelector, useAppStore } from './store'
import {
  activateThread,
  errorSet,
  loadGraph,
  openChat,
  openPaper,
  openThread,
  openTool,
  cancelGraphBuild,
  providerSet,
  switchProvider,
} from './store/workspace'
import {
  dockChatSet,
  explorationSourceIds,
  sourcesAdded,
  sourceThreadOf,
  threadSourceId,
  threadTool,
  threadToolSetFor,
  type ThreadRecord,
  viewInFrontSet,
  type ThreadTool,
} from './store/explorations'
import { dockChatId, isChat, skylabTag } from './store/chats'
import SideBar from './shell/SideBar'
import { useExplorations } from './shell/useExplorations'
import './shell/shell.css'

/** localStorage key remembering whether the left rail is expanded. */
const RAIL_KEY = 'ca.railOpen'
/** localStorage key remembering whether the docked assistant is open. */
const ASSISTANT_KEY = 'ca.assistantOpen'
/** Which edge the assistant docks against (v9.0.0), remembered. */
const DOCK_KEY = 'ca.assistantDock'
/** Whether it floats over the view instead (v9.15.0), remembered apart from
 *  the edge, so docking it again goes back to the edge it left. */
const FLOAT_KEY = 'ca.assistantFloat'
import GraphExplorer from './graph/GraphExplorer'
import ToolBack from './tools/ToolBack'
import Teacher, { type AssistantDock } from './teacher/Teacher'
import AssistantLauncher from './assistant/AssistantLauncher'
import { KEEP_CHAT_EVENT } from './assistant/keepChatInView'
import {
  LIBRARY_OPEN_EVENT,
  SOURCE_OPEN_EVENT,
  SOURCE_CLOSE_EVENT,
  type LibraryOpen,
  type SourceOpen,
} from './library/sourceRequest'
import LibraryModal from './library/LibraryModal'
import { ToolNavContext } from './tools/toolNav'
import { passagesLit } from './store/highlight'
import { CHAT_OPEN_EVENT, type ChatOpen } from './mentions/spaceChats'
import { loadLibrary } from './store/library'
import SettingsModal from './settings/SettingsModal'
import SkillsModal from './skills/SkillsModal'
import Skylab from './skylab/Skylab'
import {
  SKYLAB_CLOSE_EVENT,
  SKYLAB_FOLLOW_EVENT,
  SKYLAB_OPEN_EVENT,
  SKYLAB_RETURN_EVENT,
  requestSkylabOpen,
  type SkylabFollow,
} from './skylab/openRequest'
import {
  isInboxShown,
  onInboxShown,
  requestInboxOpen,
  WATCH_OPEN_EVENT,
  type FindingAsked,
} from './watch/openFinding'
import WelcomeModal from './watch/WelcomeModal'
import { recordSeen, type Welcome, type WelcomeAction } from './api'
import { lendExplorationOpener, setSkylabStatus, type SkylabTrip } from './skylab/readerTrip'
import { SKYLAB_HANDOFF_EVENT, offerName, type SkylabHandoff } from './skylab/handoff'
import { askOnArrival } from './assistant/pendingAsk'
import { keepChatInView } from './assistant/keepChatInView'
import Tour from './tour/Tour'
import {
  CARDS_TOUR,
  GRAPH_TOUR,
  HOME_TOUR,
  KNOWLEDGE_TOUR,
  READER_TOUR,
  CRITICISMS_TOUR,
  FRONTIER_TOUR,
  SKYLAB_TOUR,
  TOUR_KEYS,
  forNova,
} from './tour/steps'
import SetupModal from './setup/SetupModal'
import { SETUP_KEY, refreshReadiness, useFeatureReady } from './setup/readiness'
import ToolCards from './tools/ToolCards'
import Reader from './reader/Reader'
import Criticisms from './criticisms/Criticisms'
import Frontier from './frontier/Frontier'
import KnowledgeNetwork from './knowledge/KnowledgeNetwork'
import { FigureLayerContext } from './figures/figureLayer'
import type { PassageQuote } from './assistant/askAssistant'
import { lessonSource } from './knowledge/assistant/askCourse'
import { useWorkingVisuals } from './visuals/jobs'
import { trackOpening } from './ui/opening'
import './app.css'

/**
 * Whether a key came while typing (a field, or Nova's bar): Esc there is the
 * field's, not the page's.
 *
 * @param target The key's target.
 * @returns True in an editable element.
 */
function typingIn(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  )
}

/**
 * Render the app shell: header, drawers, and the graph area with its overlays.
 *
 * @returns The whole application tree.
 */
export default function App() {
  const dispatch = useAppDispatch()
  // Which conversation is on screen, and which explorations still have a
  // stream running (the rail marks those as working).
  const { graph, epoch, loading, buildProgress, error, provider, seedRef, openRequestId } =
    useAppSelector((state) => state.workspace)
  // The thread on screen, and which of its surfaces is up: null in General
  // (no seed, so no cards), else its card home or the tool a card opened.
  const activeThread = useAppSelector((state) => {
    const record = state.explorations.byId[state.explorations.activeId]
    return record?.threads.find((thread) => thread.id === record.activeThreadId)
  })
  const tool = threadTool(activeThread)
  const paperThread = tool !== null
  const showGraph = !!graph && tool === 'graph'
  // A build's card and scrim cover only the view that's waiting on it, the
  // Citation Graph. The other tools never needed the build, so a reader who
  // backed out of one mid-build and opened the Reader or Knowledge Graph used
  // to find the "Building graph…" card back over a view it had nothing to do
  // with; the build stays on the Citation Graph card's ring instead.
  const buildCovering = loading && tool === 'graph'

  // Moving between a paper's cards and one of its tools reads as a scroll:
  // the cards come down from above, a tool comes up from below. Only within
  // one thread — arriving at a thread from the rail keeps its plain fade.
  // Derived during render (the previous surface held in state), so the class
  // is on the very first frame of the new surface.
  const [lastSurface, setLastSurface] = useState({ threadId: activeThread?.id, tool })
  const [scroll, setScroll] = useState<'up' | 'down' | null>(null)
  if (lastSurface.threadId !== activeThread?.id || lastSurface.tool !== tool) {
    const sameThread = lastSurface.threadId === activeThread?.id
    setLastSurface({ threadId: activeThread?.id, tool })
    setScroll(sameThread && lastSurface.tool && tool ? (tool === 'cards' ? 'up' : 'down') : null)
  }

  // Modal visibility + the assistant toggle — shell-local UI. Both modals sit
  // over a workspace that stays MOUNTED — the graph and the conversation are
  // expensive, live state, and a visit to either is a detour, not a teardown
  // (the same reasoning that keeps Teacher at one tree position).
  const [showSkills, setShowSkills] = useState(false)
  // The rail's expanded/collapsed state, remembered — it's a workspace
  // preference, not a per-visit one.
  const [railOpen, setRailOpen] = useState(() => localStorage.getItem(RAIL_KEY) !== '0')
  const [showSettings, setShowSettings] = useState(false)
  // The section Settings opens at (v10.0.0: the Library's re-embed link).
  const [settingsAt, setSettingsAt] = useState<'sources' | 'skylab' | undefined>(undefined)
  // The first-run setup (v9.45.0): opens once, before the home tour. An
  // install that already took the home tour predates it, and is not a first
  // run, so it isn't sprung on existing users at upgrade.
  const [setupOpen, setSetupOpen] = useState(
    () => !localStorage.getItem(SETUP_KEY) && !localStorage.getItem(TOUR_KEYS.home),
  )
  // Whether Nova can run: without an AI model her astronaut and panel stand
  // aside beside a paper, and the landing chat searches instead (v9.45.0).
  const nova = useFeatureReady('nova')
  useEffect(() => {
    void refreshReadiness()
  }, [])
  // Skylab (v9.17.0): a full-page view over the workspace, which stays
  // mounted (hidden) underneath, so closing it lands where the reader was.
  // `at` is the folder it opens at ("" the top); `seq` makes a second click
  // on the same card go there again.
  const [skylab, setSkylab] = useState<{ at: string; seq: number } | null>(null)
  const theme = useTheme()
  // Whether the assistant docks open beside a paper's view: one for every
  // view since v9.0.0, where each tool kept its own (the Citation Graph's,
  // v8.25.0's course, v8.38.0's Reader).
  // **Closed by default, and remembered** like the rail (Patrick, 2026-10-09:
  // it should stay hidden until asked for — a docked chat beside a canvas is
  // clutter until it is wanted). Closed, the floating astronaut opens it, and so do
  // the highlight menus' Explain and Chat, and the full-screen chat taking
  // the reader to a paper (`assistant/keepChatInView`). A chat is unaffected: there the
  // assistant is the landing surface and never collapses.
  const [assistantOpen, setAssistantOpen] = useState(
    () => localStorage.getItem(ASSISTANT_KEY) === '1',
  )
  // Which edge it docks against (v9.0.0): right, or the bottom, which the
  // graph, the course and the paper (all wider than tall) give up less to.
  const [dock, setDock] = useState<AssistantDock>(() =>
    localStorage.getItem(DOCK_KEY) === 'bottom' ? 'bottom' : 'right',
  )
  // Or a window over the view (v9.15.0, Patrick), popping out of the
  // astronaut. The edge above is kept while it floats.
  const [floating, setFloating] = useState(() => localStorage.getItem(FLOAT_KEY) === '1')
  // A passage a highlight's Chat attached to the bar (v8.26.0: a lesson's;
  // v8.38.0: the Reader's), for the thread it came from; `seq` tells a repeat
  // of the same passage from nothing new, so the bar takes focus again.
  const [quote, setQuote] = useState<(PassageQuote & { threadId: string; seq: number }) | null>(
    null,
  )
  // Where enlarged figures go: the middle of the shell, never the side panels
  // (v8.38.0, figures/figureLayer). The element is set by the layer's ref.
  const [figureLayer, setFigureLayer] = useState<HTMLElement | null>(null)
  // Latest graph, readable from the mount-only effect below without making it
  // a dependency (that would re-fire the settings fetch on every graph load).
  const graphRef = useRef(graph)
  graphRef.current = graph

  // The build shape as it was when the settings modal opened. The modal's shape
  // rows write through immediately (they're browser state, not config draft), so
  // this snapshot is the only way to tell on close whether the graph on screen
  // was built the way the user now wants it built.
  const shapeOnOpen = useRef(getBuildShape())
  useEffect(() => {
    if (showSettings) shapeOnOpen.current = getBuildShape()
  }, [showSettings])

  /**
   * Rebuild the current graph when the settings modal changed how it'd be built.
   *
   * Runs on *close*, which is right for the band-shape number inputs: they
   * write on every character, and rebuilding per keystroke would hammer the
   * provider. The `adaptive` switch is handled separately below — one click is
   * a complete intent, so it shouldn't wait for the modal to close.
   *
   * No `refresh` flag either way: a changed shape is part of the cache key, so
   * it misses the old snapshot on its own, and switching back is a cache hit.
   */
  const rebuildIfShapeChanged = useCallback(() => {
    // Only a graph on screen is rebuilt; a thread on its cards builds fresh,
    // with the new shape, whenever its graph card is opened.
    if (!graph || !seedRef || sameBuild(shapeOnOpen.current, getBuildShape())) return
    dispatch(loadGraph({ seed: seedRef }))
    shapeOnOpen.current = getBuildShape()
  }, [dispatch, graph, seedRef])

  // The adaptive switch rebuilds immediately. Watched here rather than wired
  // through the modal so the modal stays a settings editor that knows nothing
  // about the graph — it just writes the store, and this notices.
  const { adaptive } = useBuildShape()
  const previousAdaptive = useRef(adaptive)
  useEffect(() => {
    if (previousAdaptive.current === adaptive) return // mount, or an unrelated edit
    previousAdaptive.current = adaptive
    // Keep the close-time comparison honest: this rebuild already applied the
    // switch, so closing the modal mustn't rebuild a second time for it.
    shapeOnOpen.current = getBuildShape()
    if (seedRef && graphRef.current) dispatch(loadGraph({ seed: seedRef }))
  }, [adaptive, seedRef, dispatch])

  // Seed browser-level defaults from config: the header's data-source
  // selector and (for a browser with no saved choice) the colour theme. The
  // store's initial value is a placeholder — the honest default lives in
  // config (`providers.default_provider`, editable in the settings modal),
  // and without this the setting would be inert: the dropdown always started
  // on 's2' and the frontend names a provider on every request, so the
  // backend's own fallback never fired either. Only applied before anything
  // is loaded, so it can't yank a restored session onto another provider.
  useEffect(() => {
    let cancelled = false
    void getSettings()
      .then((settings) => {
        if (cancelled) return
        const configured = settings.config.providers.default_provider
        if (!graphRef.current && configured) dispatch(providerSet(configured))
        // Only fills a browser that has never chosen a theme — see the store.
        applyConfiguredDefault(settings.config.ui.default_theme)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, [])

  // The assistant stays as the reader left it across thread and exploration
  // switches. Until v8.14.0 every switch (each bumps the epoch) re-opened a
  // collapsed panel, so clicking a thread in the rail kept popping it back
  // open (Patrick, 2026-10-09). It opens only on its own button or a tour stop.

  // The guided tour, in six phases keyed by what's on screen: the HOME
  // tour (the search surface) auto-runs once on first launch, the CARDS tour
  // on the first card home, the GRAPH tour (the graph tools) on the first
  // graph, the KNOWLEDGE tour on the first course, the READER tour on the
  // first paper read, the CRITICISMS tour on the first Criticisms card, the
  // FRONTIER tour on the first Frontier card. Each phase auto-runs once ever (its own localStorage flag); the
  // header's "?" re-runs the current phase any time.
  const hasGraph = showGraph && graph.nodes.length > 0
  const tourPhase = skylab
    ? 'skylab'
    : hasGraph
      ? 'graph'
      : tool === 'cards'
        ? 'cards'
        : tool === 'knowledge'
          ? 'knowledge'
          : tool === 'reader'
            ? 'reader'
            : tool === 'reviews'
              ? 'reviews'
              : tool === 'frontier'
                ? 'frontier'
                : 'home'
  // Memoized, and it matters: Tour restarts on any new steps array (a new
  // list is a new phase), and forNova filters into a fresh one. Unmemoized,
  // every App render restarted the walk, and the first staged stop (the
  // home tour's rail, which re-renders App by opening it) bounced it back
  // to the start, so the tour never got past its 4th card.
  const tourSteps = useMemo(
    () =>
      forNova(
        {
          graph: GRAPH_TOUR,
          cards: CARDS_TOUR,
          knowledge: KNOWLEDGE_TOUR,
          reader: READER_TOUR,
          reviews: CRITICISMS_TOUR,
          frontier: FRONTIER_TOUR,
          skylab: SKYLAB_TOUR,
          home: HOME_TOUR,
        }[tourPhase],
        nova,
      ),
    [tourPhase, nova],
  )
  const [tourOpen, setTourOpen] = useState(false)
  // Welcome back (v10.16.0): opening the app after three days away. Held
  // below until no other modal is up; the tour waits for it in turn
  // (Patrick: never over the setup modals).
  const [welcome, setWelcome] = useState<Welcome | null>(null)
  const [tourStage, setTourStage] = useState<string | undefined>(undefined)
  // Whether the tour opened Nova's panel (so it closes it again on the way
  // out), and the panel's live state for that check inside a stable callback.
  const tourOpenedAssistant = useRef(false)
  const assistantOpenNow = useRef(assistantOpen)
  assistantOpenNow.current = assistantOpen
  // The same for the rail: the home tour's rail stops unfold a folded rail
  // and fold it again once the walk moves past them.
  const tourOpenedRail = useRef(false)
  const railOpenNow = useRef(railOpen)
  railOpenNow.current = railOpen
  useEffect(() => {
    // Held while the first-run setup is up: it leads, then the tour starts.
    if (!setupOpen && !welcome && !localStorage.getItem(TOUR_KEYS[tourPhase])) setTourOpen(true)
  }, [tourPhase, setupOpen, welcome])
  const closeTour = useCallback(() => {
    // Done, Skip, ✕, and Esc all count as "seen" — the auto-run never nags
    // twice; a re-run is a deliberate "?" click. Whatever a step staged open
    // is put away, Nova's panel included when the tour was what opened it.
    localStorage.setItem(TOUR_KEYS[tourPhase], '1')
    if (tourOpenedAssistant.current) {
      tourOpenedAssistant.current = false
      setAssistantOpen(false)
    }
    if (tourOpenedRail.current) {
      tourOpenedRail.current = false
      setRailOpen(false)
    }
    setTourStage(undefined)
    setTourOpen(false)
  }, [tourPhase])
  /** Stage what a tour step asks for: open the named drawer/panel; a step
   *  wanting nothing (undefined) puts the drawers away as the walk moves on.
   *  Everything the tour opens it closes again once the walk leaves it, but
   *  only what IT opened (Patrick, 2026-11-29): Nova's panel here, the
   *  controls and the detail panel in GraphExplorer, the lesson in
   *  KnowledgeNetwork. 'details' and 'controls' pass through to
   *  GraphExplorer (via tourStage), which selects the seed when nothing is /
   *  expands a collapsed controls panel; 'lesson' passes through to
   *  KnowledgeNetwork, which opens an item for the lesson panel's stops.
   *  'assistant' used to reach Teacher
   *  too, through a `stagedOpen` prop that unfolded its folded Lecture
   *  section; the panel has no sections left to unfold (v7.21.0), so opening
   *  it is the whole job. */
  const onTourStage = useCallback((stage?: string) => {
    setTourStage(stage)
    if (stage === 'assistant' || stage === 'course-assistant') {
      if (!assistantOpenNow.current) tourOpenedAssistant.current = true
      setAssistantOpen(true)
    } else if (tourOpenedAssistant.current) {
      // The walk has left Nova's stops: put the panel back away if the tour
      // was what opened it (Patrick, 2026-11-29: a tour leaves the screen as
      // it found it). A panel the reader had open stays open.
      tourOpenedAssistant.current = false
      setAssistantOpen(false)
    }
    if (stage === 'rail') {
      if (!railOpenNow.current) tourOpenedRail.current = true
      setRailOpen(true)
    } else if (tourOpenedRail.current) {
      tourOpenedRail.current = false
      setRailOpen(false)
    }
  }, [])

  useEffect(() => {
    localStorage.setItem(RAIL_KEY, railOpen ? '1' : '0')
  }, [railOpen])
  useEffect(() => {
    localStorage.setItem(ASSISTANT_KEY, assistantOpen ? '1' : '0')
  }, [assistantOpen])
  useEffect(() => {
    localStorage.setItem(DOCK_KEY, dock)
  }, [dock])
  useEffect(() => {
    localStorage.setItem(FLOAT_KEY, floating ? '1' : '0')
  }, [floating])
  // The full-screen chat taking the reader to a paper opens the dock there,
  // so the conversation stays in view (`assistant/keepChatInView`).
  useEffect(() => {
    const open = () => setAssistantOpen(true)
    window.addEventListener(KEEP_CHAT_EVENT, open)
    return () => window.removeEventListener(KEEP_CHAT_EVENT, open)
  }, [])

  // The saved-graph list in the rail, and which of them is on screen. The id
  // is tracked here rather than in the store because it is a fact about this
  // *session of use* — which row to mark, and which one a re-save overwrites
  // — not about the graph itself.
  const {
    sessions,
    activeId: openSessionId,
    open: openExploration,
    create: goHome,
    rename: renameSessionRow,
    resummarize: resummarizeSessionRow,
    remove: removeSessionRow,
    working: workingSessionIds,
    dropSource,
  } = useExplorations()
  // Welcome back (v10.16.0) is about the app, not one exploration (Patrick,
  // 2026-12-24): every page load, and every return to the tab, tells the
  // server the app is open, and after three days away it answers with the
  // recap. It shows once nothing else is up (the gate on WelcomeModal below).
  useEffect(() => {
    let current = true
    const tell = () => {
      void recordSeen().then((found) => {
        if (current && found) setWelcome(found)
      })
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') tell()
    }
    tell()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  const inboxShown = useSyncExternalStore(onInboxShown, isInboxShown)
  const welcomeStore = useAppStore()
  const openSessionRef = useRef(openSessionId)
  openSessionRef.current = openSessionId
  // Where a Welcome back step points: an exploration, a thread in one (on a
  // card), a notebook, or the inbox. The exploration opens first when it
  // isn't the one on screen; the thread on screen stays put rather than
  // going up to its cards, as a second rail click would.
  const goWelcome = useCallback(
    async (action: WelcomeAction) => {
      if (action.kind === 'inbox') return requestInboxOpen()
      if (action.kind === 'notebook') return requestSkylabOpen(action.path)
      if (action.exploration_id !== openSessionRef.current)
        await openExploration(action.exploration_id)
      if (action.kind === 'exploration') return
      const { explorations } = welcomeStore.getState()
      if (explorations.byId[explorations.activeId]?.activeThreadId !== action.thread_id)
        await dispatch(openThread(action.thread_id))
      if (action.tool && action.tool !== 'cards')
        await dispatch(openTool(action.tool as ThreadTool))
    },
    [dispatch, welcomeStore, openExploration],
  )
  // Nova still answering anywhere, which the launcher shows while the chat
  // is closed (Patrick, 2026-12-17): a chat drawing one of an answer's
  // visuals too, which carries on after the answer's words are done
  // (v10.21.0, Patrick: the visualizer didn't make him think).
  const chatVisuals = useWorkingVisuals('chat-visual:')
  const novaThinking = workingSessionIds.length > 0 || chatVisuals.length > 0

  /**
   * Open Skylab at a folder ("" for the top).
   *
   * @param at The folder's workspace-relative path.
   */
  const openSkylab = (at: string) => {
    setSkylab((prev) => ({ at, seq: (prev?.seq ?? 0) + 1 }))
  }

  /**
   * The paper card's way in: the folder this exploration's paper owns, made
   * the first time. An exploration not saved yet has no id to own a folder
   * by, so Skylab opens at the top instead.
   *
   * @returns Once Skylab is opening.
   */
  const openSkylabForPaper = async () => {
    const exploration = sessions.find((session) => session.id === openSessionId)
    const paperId = activeThread?.paper?.id ?? activeThread?.data.graph_ref?.seed.id
    if (!openSessionId || !paperId) {
      openSkylab('')
      return
    }
    const paperTitle =
      activeThread?.paper?.title ?? activeThread?.data.graph_ref?.seed.title ?? activeThread?.title
    try {
      const { path } = await locateSkylabFolder(
        { id: openSessionId, name: exploration?.name ?? '' },
        // ref: how Nova reads the paper beside its notes (v9.21.0), the
        // arXiv id the Reader reads it by when there is one.
        {
          id: paperId,
          title: paperTitle ?? '',
          ref: (activeThread && documentRef(activeThread)) || paperId,
        },
      )
      openSkylab(path)
    } catch {
      openSkylab('')
    }
  }

  // Skylab at a library source's folder (2026-12-22): `Library/<source>`,
  // made the first time; in front of the source, which closing Skylab
  // comes back to, as a paper's card home is.
  const openSkylabForSource = async (thread: ThreadRecord) => {
    const sourceId = threadSourceId(thread)
    if (!sourceId) return
    try {
      const { path } = await locateSourceFolder({ id: sourceId, title: thread.title })
      openSkylab(path)
    } catch {
      openSkylab('')
    }
  }

  // A library source on screen (v9.31.0 as the library's viewer; since
  // 2026-12-22 its card home and its Reader). Since v10.7.0 a source is in
  // an exploration the way a paper is, by its thread there, so the source on
  // screen is always on the thread the exploration Nova is in holds for it.
  // Its row under the exploration's Sources opens it on its home, a
  // question's tag where it was left (or on its Knowledge Graph, asked
  // there), a citation in its Reader at the page. A citation or a Skylab
  // place link naming a source this exploration doesn't hold adds it
  // first. The source is looked up fresh, so one deleted since opens
  // nothing. It stands in front of the shell as Skylab does (its own state
  // since v9.63.0), Nova beside it talking in the dock's chat.
  const store = useAppStore()
  const [sourceOnScreenId, setSourceOnScreenId] = useState<string | null>(null)
  const librarySources = useAppSelector((state) => state.library.sources)
  const sourceOnScreen: Source | null = sourceOnScreenId
    ? (librarySources.find((each) => each.id === sourceOnScreenId && each.kind === 'pdf') ?? null)
    : null
  const sourceThread = useAppSelector((state) =>
    sourceOnScreenId
      ? sourceThreadOf(state.explorations.byId[state.explorations.activeId], sourceOnScreenId)
      : undefined,
  )
  const sourceThreadKey = sourceThread?.id
  // Taken out of the exploration while on screen (its row's Remove from
  // this exploration, or Remove in the Library): it closes.
  useEffect(() => {
    if (sourceOnScreenId && !sourceThreadKey) {
      setSourceOnScreenId(null)
      setSourceJump(null)
    }
  }, [sourceOnScreenId, sourceThreadKey])
  /**
   * Move the source on screen to one of its tools (its home's cards, the
   * ↑, Esc): its thread isn't the active one, so by its id.
   *
   * @param next The tool.
   */
  const openSourceTool = useCallback(
    (next: ThreadTool) => {
      if (sourceThreadKey) dispatch(threadToolSetFor({ id: sourceThreadKey, tool: next }))
    },
    [dispatch, sourceThreadKey],
  )
  /**
   * Put a source on screen, on a given tool: added to the exploration Nova
   * is in first when it doesn't hold it yet (v10.7.0), so the tool lands on
   * its thread there.
   *
   * @param source The source.
   * @param next Its home (`'cards'`), its Reader, its Knowledge Graph, or
   *        where it was left.
   * @returns Its thread's id.
   */
  const showSource = (source: Source, next?: ThreadTool): string | undefined => {
    const inActive = () => {
      const state = store.getState()
      return sourceThreadOf(state.explorations.byId[state.explorations.activeId], source.id)
    }
    if (!inActive()) dispatch(sourcesAdded({ sources: [source] }))
    const thread = inActive()
    if (next && thread) dispatch(threadToolSetFor({ id: thread.id, tool: next }))
    setSourceOnScreenId(source.id)
    return thread?.id
  }
  /** Close the source: Nova stays where it is. */
  const closeSource = () => {
    setSourceOnScreenId(null)
    setSourceJump(null)
  }
  // Esc on a source's home closes it, as it closed the viewer; in its Reader
  // it goes up to the home first (`sourceUp`, the Reader's `onEscape`).
  // Not while typing (Nova's bar), nor behind Skylab.
  const sourceUp = useCallback(() => openSourceTool('cards'), [openSourceTool])
  const sourceOnHome = !!sourceThread && threadTool(sourceThread) === 'cards' && !skylab
  const closeSourceNow = useRef(closeSource)
  closeSourceNow.current = closeSource
  useEffect(() => {
    if (!sourceOnHome) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || typingIn(event.target)) return
      closeSourceNow.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sourceOnHome])
  // A citation's page to go to, in the source's Reader: smoothly when it
  // already shows the source, else once the PDF has opened.
  const [sourceJump, setSourceJump] = useState<{ page: number; seq: number } | null>(null)
  const showSourceNow = useRef(showSource)
  showSourceNow.current = showSource
  useEffect(() => {
    const onOpen = (event: Event) => {
      const { sourceId, page, passages, box, home, knowledge, reader, title } = (
        event as CustomEvent<SourceOpen>
      ).detail
      // "Opening …" in the corner until it shows (v10.21.0), in Nova's blue:
      // its links are an answer's citations.
      const opening = dispatch(loadLibrary())
        .unwrap()
        .then(({ sources }) => {
          const source = sources.find((each) => each.id === sourceId && each.kind === 'pdf')
          if (!source) return
          setSkylab(null)
          // Nova stays in the chat it was in (v9.63.0, Patrick). Its row
          // lands on the source's home, a citation's page in its Reader
          // (2026-12-22), a tag where it was left or on its Knowledge Graph.
          const threadId = showSourceNow.current(
            source,
            page || reader ? 'reader' : knowledge ? 'knowledge' : home ? 'cards' : undefined,
          )
          // No page: none to replay when the Reader mounts again later.
          setSourceJump((prev) => (page ? { page, seq: (prev?.seq ?? 0) + 1 } : null))
          if (!threadId) return
          // A search's passages, lit as an answer's quotes are (v9.61.0).
          // The page jump lands first; the light glides on to the passage
          // once it's found.
          // A figure's box (v9.67.0), lit as a box drawn and asked about is.
          if (page && box?.length === 4)
            dispatch(
              passagesLit({
                threadId,
                answer: null,
                passage: null,
                places: [{ page, rects: [box] }],
                labels: [],
                quotes: [],
                scroll: true,
              }),
            )
          else if (passages?.length)
            dispatch(
              passagesLit({
                threadId,
                answer: null,
                passage: null,
                places: [],
                labels: [],
                quotes: passages,
                scroll: true,
              }),
            )
        })
      void trackOpening(title ? `“${title}”` : 'the source', 'var(--accent)', opening).catch(
        () => {},
      )
    }
    window.addEventListener(SOURCE_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(SOURCE_OPEN_EVENT, onOpen)
  }, [dispatch])
  // A link going somewhere behind an open source closes it (v9.63.0): a
  // question's tag, a figure's or a place's paper. Nova stays where it is.
  useEffect(() => {
    const onClose = () => {
      setSourceOnScreenId(null)
      setSourceJump(null)
    }
    window.addEventListener(SOURCE_CLOSE_EVENT, onClose)
    return () => window.removeEventListener(SOURCE_CLOSE_EVENT, onClose)
  }, [])

  // The Library modal (v10.7.0; the rail's section in v10.0–v10.6, the
  // modal before): the rail's 📚, or picking for the exploration Nova is in
  // from its Sources ＋ or the composer's ＋ Sources chip
  // (`library/sourceRequest`'s `requestLibrary`).
  const [libraryShown, setLibraryShown] = useState<LibraryOpen | null>(null)
  const pickingFor = useAppSelector((state) =>
    libraryShown?.pick ? state.explorations.byId[state.explorations.activeId] : undefined,
  )
  useEffect(() => {
    const onOpen = (event: Event) => setLibraryShown((event as CustomEvent<LibraryOpen>).detail)
    window.addEventListener(LIBRARY_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(LIBRARY_OPEN_EVENT, onOpen)
  }, [])

  // A chat a question carried from another exploration (v9.32.0): go
  // there, its chat full screen.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const { space, chatId } = (event as CustomEvent<ChatOpen>).detail
      setSkylab(null)
      void openExploration(space.id).then(() => dispatch(openChat(chatId)))
    }
    window.addEventListener(CHAT_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(CHAT_OPEN_EVENT, onOpen)
  }, [dispatch, openExploration])

  // A question's tag in Nova's chat opens Skylab at its file (v9.21.0).
  useEffect(() => {
    const onOpen = (event: Event) => {
      const path = (event as CustomEvent<string>).detail
      if (path) setSkylab((prev) => ({ at: path, seq: (prev?.seq ?? 0) + 1 }))
    }
    // A place link showing its paper's Reader closes Skylab (v9.21.0).
    const onClose = () => setSkylab(null)
    window.addEventListener(SKYLAB_OPEN_EVENT, onOpen)
    window.addEventListener(SKYLAB_CLOSE_EVENT, onClose)
    return () => {
      window.removeEventListener(SKYLAB_OPEN_EVENT, onOpen)
      window.removeEventListener(SKYLAB_CLOSE_EVENT, onClose)
    }
  }, [])

  // A finding in Sentinel's inbox opens its paper in its exploration (Nova
  // keeps watch, v10.10.0): that exploration first, then the paper's card
  // home there, as a Frontier row opens one; Skylab steps aside for it.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const asked = (event as CustomEvent<FindingAsked>).detail
      if (!asked) return
      setSkylab(null)
      void openExploration(asked.exploration).then(() =>
        dispatch(openPaper({ seed: asked.seed, provider: asked.provider })),
      )
    }
    window.addEventListener(WATCH_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(WATCH_OPEN_EVENT, onOpen)
  }, [dispatch, openExploration])

  // Nova's panel in front of a chat shown full screen (Skylab stage 5's
  // review, Patrick: "locked out of switching to the other chat"). Skylab
  // doesn't change the thread underneath, so the panel follows the dock's
  // chat while it's open (`viewInFront`), starting from the chat underneath.
  // Closing Skylab back onto that same chat shows the one picked meanwhile;
  // a thread or rail change that closed it keeps its own choice.
  // An open library source does the same since v9.63.0: it changes no thread
  // either, now that it is no longer its own exploration.
  const skylabShown = skylab !== null
  const inFront = skylabShown || sourceOnScreenId !== null
  const underSkylab = useRef<string | null>(null)
  useEffect(() => {
    const record = store.getState().explorations
    const exploration = record.byId[record.activeId]
    const active = exploration?.threads.find((thread) => thread.id === exploration.activeThreadId)
    if (inFront) {
      underSkylab.current = active?.id ?? null
      if (active && isChat(active)) dispatch(dockChatSet(active.id))
      dispatch(viewInFrontSet(true))
      return
    }
    dispatch(viewInFrontSet(false))
    const picked = exploration ? dockChatId(exploration) : ''
    if (active && isChat(active) && active.id === underSkylab.current && picked !== active.id)
      void dispatch(activateThread(picked))
    underSkylab.current = null
  }, [inFront, dispatch, store])

  // Going to another exploration or thread from the rail leaves Skylab:
  // the reader asked to see that, not the notes.
  // The tool too (v9.21.0): a place Nova names opens the Reader of the paper
  // whose card home Skylab may have been opened from, the same thread.
  const skylabLeftFor = `${openSessionId}:${activeThread?.id}:${activeThread ? threadTool(activeThread) : ''}`
  const [skylabBase, setSkylabBase] = useState(skylabLeftFor)
  // Except when Nova's panel followed a file's earlier chats into another
  // exploration (v9.21.0): Skylab stays, at that file.
  // Set while Back to Skylab puts things back (below): its own thread and
  // tool changes mustn't close the Skylab it's reopening.
  const returning = useRef(false)
  // The change that arrives in the followed exploration is consumed; any
  // other (a failed follow, the next switch) closes Skylab as usual.
  const [following, setFollowing] = useState<SkylabFollow | null>(null)
  if (skylabBase !== skylabLeftFor) {
    setSkylabBase(skylabLeftFor)
    const arrived = following !== null && following.exploration === openSessionId
    if (following) setFollowing(null)
    if (skylab && !arrived && !returning.current) setSkylab(null)
  }

  // Going to another exploration or thread leaves an open source too (v9.63.0),
  // as it leaves Skylab: from the rail, or a paper an answer opens. Its
  // thread is the exploration's (v10.7.0), so any move between explorations
  // closes it. An exploration opened with no paper in it opens on its first
  // source's home (Patrick, 2026-12-23), as one with a graph opens on its
  // seed paper.
  const sourceExploration = useAppSelector((state) => state.explorations.activeId)
  const underSourceKey = `${activeThread?.id}:${activeThread ? threadTool(activeThread) : ''}`
  const [sourceBase, setSourceBase] = useState({
    exploration: sourceExploration,
    thread: underSourceKey,
  })
  if (sourceBase.exploration !== sourceExploration || sourceBase.thread !== underSourceKey) {
    const moved = sourceBase.exploration !== sourceExploration
    setSourceBase({ exploration: sourceExploration, thread: underSourceKey })
    const record = store.getState().explorations.byId[sourceExploration]
    const firstSource =
      moved &&
      !skylab &&
      !record?.threads.some((thread) => thread.identity && !threadSourceId(thread))
        ? explorationSourceIds(record).find((sourceId) =>
            librarySources.some((source) => source.id === sourceId && source.kind === 'pdf'),
          )
        : undefined
    if (firstSource) {
      setSourceOnScreenId(firstSource)
      setSourceJump(null)
    } else if (sourceOnScreenId !== null) {
      setSourceOnScreenId(null)
      setSourceJump(null)
    }
  }

  // A place link in a file of another exploration's folder opens that
  // exploration's thread for its paper (v9.21.0, `skylab/readerTrip`): the
  // switch is ours to lend, refused for one deleted since.
  useEffect(() => {
    lendExplorationOpener(async (id) => {
      if (!sessions.some((session) => session.id === id)) return false
      await openExploration(id)
      return true
    })
    return () => lendExplorationOpener(null)
  }, [sessions, openExploration])

  // Back to Skylab from a Reader a place link opened (v9.21.0): the
  // exploration, then the thread and tool that were under Skylab when the
  // link was clicked (a card home, say), then Skylab at the file, so closing
  // it lands back there, not on the Reader (Patrick).
  const activeId = useAppSelector((state) => state.explorations.activeId)
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  useEffect(() => {
    const onReturn = (event: Event) => {
      const trip = (event as CustomEvent<SkylabTrip>).detail
      returning.current = true
      void (async () => {
        try {
          if (trip.exploration && trip.exploration !== activeIdRef.current)
            await openExploration(trip.exploration)
          if (trip.returnThreadId) await dispatch(activateThread(trip.returnThreadId))
          if (trip.returnTool) await dispatch(openTool(trip.returnTool))
          // A library source's Reader the link opened (2026-12-22): the
          // source goes back to the tool it showed under Skylab (its home).
          if (trip.returnSourceTool)
            dispatch(threadToolSetFor({ id: trip.threadId, tool: trip.returnSourceTool }))
          setSkylab((prev) => ({ at: trip.path, seq: (prev?.seq ?? 0) + 1 }))
          // Past the renders those changes cause.
          await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
          await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
        } finally {
          returning.current = false
        }
      })()
    }
    window.addEventListener(SKYLAB_RETURN_EVENT, onReturn)
    return () => window.removeEventListener(SKYLAB_RETURN_EVENT, onReturn)
  }, [openExploration, dispatch])

  // Following a file's earlier chats: open their exploration, Skylab kept
  // at the file.
  useEffect(() => {
    // Not a quiet switch behind Skylab (Patrick: it looked like a dead
    // link): Skylab's header says it's opening, then where you are; Nova's
    // panel opens on the chat that asked about the file.
    const onFollow = (event: Event) => {
      const follow = (event as CustomEvent<SkylabFollow>).detail
      const name = follow.name ?? 'that exploration'
      const file =
        follow.path
          .split('/')
          .pop()
          ?.replace(/\.(md|ipynb)$/i, '') ?? follow.path
      setFollowing(follow)
      setSkylabStatus({ text: `Opening ${name}…`, busy: true })
      void openExploration(follow.exploration)
        .then(() => {
          if (follow.chat) dispatch(dockChatSet(follow.chat))
          keepChatInView()
          setSkylab((prev) => ({ at: follow.path, seq: (prev?.seq ?? 0) + 1 }))
          setSkylabStatus({
            text: `Now in ${name}`,
            detail: `Now in ${name}: its chats about ${file} are in Nova’s panel.`,
            busy: false,
          })
        })
        .catch(() => setSkylabStatus(null))
    }
    window.addEventListener(SKYLAB_FOLLOW_EVENT, onFollow)
    return () => window.removeEventListener(SKYLAB_FOLLOW_EVENT, onFollow)
  }, [openExploration, dispatch])

  // Continue in Skylab (the hand-off, 2026-12-27): Nova's offer under an
  // answer opens Skylab at the notebook it named, found or made in the
  // folder the question was about, with the chat it was offered in docked
  // beside it, and leaves the task for the panel there to ask the moment
  // the notebook is on screen (`assistant/pendingAsk`). Skylab opens first,
  // saying so, since finding the folder can take a moment; with no Jupyter
  // server set it stays at its connect prompt.
  useEffect(() => {
    const onHandoff = (event: Event) => {
      const { offer, chatKey } = (event as CustomEvent<SkylabHandoff>).detail
      const name = offerName(offer.notebook)
      dispatch(dockChatSet(chatKey))
      keepChatInView()
      setSkylab((prev) => prev ?? { at: '', seq: 1 })
      setSkylabStatus({ text: `Opening ${name}…`, busy: true })
      void handoffSkylabNotebook(offer.home ?? {}, offer.notebook)
        .then(({ path }) => {
          askOnArrival(chatKey, skylabTag(path), offer.task)
          setSkylab((prev) => ({ at: path, seq: (prev?.seq ?? 0) + 1 }))
          setSkylabStatus(null)
        })
        .catch((error: unknown) => {
          if (needsServer(error)) {
            setSkylabStatus(null)
            return
          }
          setSkylabStatus({
            text: `Couldn’t open ${name}`,
            detail: error instanceof Error ? error.message : String(error),
            busy: false,
          })
        })
    }
    window.addEventListener(SKYLAB_HANDOFF_EVENT, onHandoff)
    return () => window.removeEventListener(SKYLAB_HANDOFF_EVENT, onHandoff)
  }, [dispatch])

  // The floating layer over whichever surface is up — search hits, the build
  // progress, the error. Built once here rather than inline so the graph and
  // landing branches below can't drift apart. (The old "Search for a paper…"
  // hint is gone: the landing chat says what to do by being a chat.)
  // Nova's astronaut over a source's home or Reader, as over the viewer.
  const sourceLauncher = nova && !assistantOpen && (
    <AssistantLauncher onOpen={() => setAssistantOpen(true)} thinking={novaThinking} />
  )
  const overlays = (
    <>
      {/* The astronaut that opens the assistant while it is closed (v9.0.0): one
          for every view, in the view's own layer, top-right of its canvas.
          Not over the body: the graphs' detail panels are siblings of their
          canvas, and a body-anchored 🎓 sat on their ✕ and options
          (Patrick, as it did once before). */}
      {paperThread && nova && !assistantOpen && (
        <AssistantLauncher onOpen={() => setAssistantOpen(true)} thinking={novaThinking} />
      )}
      {/* Dim whatever is behind — a graph mid-re-seed, or the chat you were
          reading. The card alone was only ever legible against an empty canvas;
          over live content it has to push that content back to read at all. */}
      {/* The way back from a tool to its paper's cards. Rendered for the tool
          rather than the graph, so a build that failed still has an exit. */}
      {/* Not over the Reader, Criticisms or Frontier: their pages scroll, so they
          draw their own (`tools/ScrollNav`), the ↑ at the top and Back to
          top below it (Patrick: a lone ↑ floating over a scrolled page read
          as "back to the top"). */}
      {paperThread &&
        activeThread &&
        tool !== 'cards' &&
        tool !== 'reader' &&
        tool !== 'reviews' &&
        tool !== 'frontier' && (
          // Over the build's scrim while one runs: going back up mid-build is
          // the point now that the card shows it working (it sat under the
          // scrim until then, and looked disabled).
          <ToolBack thread={activeThread} overScrim={buildCovering} />
        )}
      {/* A build left running in the background (the reader went back up to
          the cards) shows as its card's spinner, not over the cards, nor
          over another tool opened from them (see `buildCovering`). */}
      {(buildCovering || openRequestId || error) && <div className="canvas-scrim" />}
      {openRequestId && !loading && (
        <div className="overlay overlay-card">
          <div className="overlay-loading">
            <span className="spin" /> Opening paper…
          </div>
        </div>
      )}
      {buildCovering && (
        <div className="overlay overlay-card overlay-stoppable">
          <div className="overlay-loading">
            <span className="spin" /> {buildProgress?.label ?? 'Building graph…'}
          </div>
          {/* Stop the build (2026-12-28, Patrick): a graph on screen stays;
              with none yet, back to the paper's cards. */}
          <button
            type="button"
            className="overlay-close"
            onClick={() => {
              dispatch(cancelGraphBuild())
              if (!activeThread?.workspace?.graph) void dispatch(openTool('cards'))
            }}
            aria-label="Stop"
            title="Stop building the graph"
          >
            ✕
          </button>
          {buildProgress && (
            <div
              className="build-progress"
              role="progressbar"
              aria-valuenow={buildProgress.done}
              aria-valuemin={0}
              aria-valuemax={buildProgress.total}
            >
              <div
                className="build-progress-fill"
                style={{
                  width: `${Math.round((buildProgress.done / buildProgress.total) * 100)}%`,
                }}
              />
            </div>
          )}
        </div>
      )}
      {error && (
        <div className="overlay error overlay-card">
          {error}
          {/* A build failure used to be a dead end: the card and its scrim sat
              over the page with nothing to dismiss them, so the only way back
              was to start another build. */}
          <button
            type="button"
            className="overlay-close"
            onClick={() => dispatch(errorSet(null))}
            aria-label="Dismiss"
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </>
  )

  return (
    <div className="shell-root">
      <SideBar
        open={railOpen}
        onToggle={() => setRailOpen((prev) => !prev)}
        onOpenSkills={() => setShowSkills(true)}
        onToggleSkylab={() => (skylab ? setSkylab(null) : openSkylab(''))}
        skylabOpen={!!skylab}
        onNewGraph={() => {
          setSkylab(null)
          goHome()
        }}
        sessions={sessions}
        openSessionId={openSessionId}
        workingSessionIds={workingSessionIds}
        onOpenLibrary={() => setLibraryShown({})}
        sourceOnScreenId={sourceOnScreenId}
        onOpenSession={(id) => {
          void openExploration(id)
        }}
        onRenameSession={(id, name) => void renameSessionRow(id, name)}
        onResummarizeSession={(id) => void resummarizeSessionRow(id).catch(() => {})}
        onDeleteSession={(id) => void removeSessionRow(id)}
        onOpenSettings={(section) => {
          setSettingsAt(section)
          setShowSettings(true)
        }}
        onStartTour={() => setTourOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        provider={provider}
        onProviderChange={(next) => dispatch(switchProvider(next))}
        loadingGraph={loading}
      />

      <div className="shell-main">
        {tourOpen && <Tour steps={tourSteps} onClose={closeTour} onStage={onTourStage} />}

        {setupOpen && (
          <SetupModal
            onClose={() => {
              localStorage.setItem(SETUP_KEY, '1')
              setSetupOpen(false)
            }}
          />
        )}

        <SettingsModal
          open={showSettings}
          at={settingsAt}
          onClose={() => {
            setShowSettings(false)
            rebuildIfShapeChanged()
            // A key added or cleared there turns Nova's features on or off.
            void refreshReadiness()
          }}
        />

        <SkillsModal open={showSkills} onClose={() => setShowSkills(false)} />

        {/* Welcome back waits for every other modal, the setup and the tour
            first among them (Patrick, 2026-12-24). */}
        <WelcomeModal
          welcome={
            setupOpen ||
            tourOpen ||
            showSettings ||
            showSkills ||
            libraryShown !== null ||
            skylab !== null ||
            inboxShown
              ? null
              : welcome
          }
          onGo={(action) => void goWelcome(action)}
          onClose={() => setWelcome(null)}
        />

        <LibraryModal
          open={libraryShown !== null}
          pickFor={
            libraryShown?.pick && pickingFor
              ? {
                  id: pickingFor.id,
                  title: pickingFor.title,
                  held: explorationSourceIds(pickingFor),
                }
              : null
          }
          onRemoving={(sourceId) => {
            // A removed source closes first, then leaves the explorations
            // holding it (the server takes it out of the saved ones).
            if (sourceOnScreenId === sourceId) {
              setSourceOnScreenId(null)
              setSourceJump(null)
            }
            return dropSource(sourceId)
          }}
          onOpenSettings={() => {
            setLibraryShown(null)
            setSettingsAt('sources')
            setShowSettings(true)
          }}
          onClose={() => setLibraryShown(null)}
        />

        <FigureLayerContext.Provider value={figureLayer}>
          <div
            className={`shell-body${(paperThread || skylab || sourceOnScreen) && !floating && dock === 'bottom' ? ' dock-bottom' : ''}`}
          >
            {/* Skylab (v9.21.0) stands in the body, in front of the paper's
                surface, which stays mounted behind it, hidden; Nova docks
                beside it as beside any view, its astronaut over the note
                when it's closed. */}
            {skylab && (
              <Skylab
                at={skylab.at}
                atSeq={skylab.seq}
                onClose={() => setSkylab(null)}
                tourStage={tourOpen ? tourStage : undefined}
                onOpenSettings={() => {
                  setSettingsAt('skylab')
                  setShowSettings(true)
                }}
                settingsOpen={showSettings}
                onAssistant={
                  nova
                    ? (passage) => {
                        setAssistantOpen(true)
                        if (passage) setQuote({ ...passage, threadId: 'skylab', seq: Date.now() })
                      }
                    : undefined
                }
              >
                {nova && !assistantOpen && (
                  <AssistantLauncher
                    onOpen={() => setAssistantOpen(true)}
                    thinking={novaThinking}
                  />
                )}
              </Skylab>
            )}
            {/* A library source (2026-12-22): its card home, its Knowledge
                Graph or its Reader, on
                its own thread, in front of the shell as Skylab is (it stays
                mounted behind Skylab). The ↑ and its cards move that thread,
                not the active one (`tools/toolNav`). */}
            {sourceOnScreen && (
              <div className="tool-surface source-surface" hidden={!!skylab}>
                <ToolNavContext.Provider value={openSourceTool}>
                  {!sourceThread ? (
                    <div className="tool-pending">{sourceLauncher}</div>
                  ) : sourceThread.tool === 'reader' ? (
                    <Reader
                      key={`reader:${sourceThread.id}`}
                      thread={sourceThread}
                      goTo={sourceJump}
                      onEscape={skylab ? undefined : sourceUp}
                      onAssistant={(passage) => {
                        setAssistantOpen(true)
                        if (passage)
                          setQuote({ ...passage, threadId: sourceThread.id, seq: Date.now() })
                      }}
                    >
                      {sourceLauncher}
                    </Reader>
                  ) : sourceThread.tool === 'knowledge' ? (
                    <KnowledgeNetwork
                      key={`knowledge:${sourceThread.id}`}
                      thread={sourceThread}
                      onAssistant={(lesson) => {
                        setAssistantOpen(true)
                        if (lesson)
                          setQuote({
                            text: lesson.text,
                            from: lessonSource(lesson.lesson),
                            threadId: sourceThread.id,
                            seq: Date.now(),
                          })
                      }}
                    >
                      {sourceLauncher}
                      <ToolBack thread={sourceThread} />
                    </KnowledgeNetwork>
                  ) : (
                    <ToolCards
                      key={`cards:${sourceThread.id}`}
                      thread={sourceThread}
                      onOpen={openSourceTool}
                      onOpenSkylab={() => void openSkylabForSource(sourceThread)}
                    >
                      {sourceLauncher}
                    </ToolCards>
                  )}
                </ToolNavContext.Provider>
              </div>
            )}
            {/* The overlays belong to whichever surface is up: over the canvas in
              graph mode, over the card home, over the landing chat in General.
              A graph tool still building has nothing to draw yet, so the
              overlays get an empty pane of their own. */}
            {paperThread ? (
              <div
                key={`surface:${activeThread?.id}:${tool}`}
                className={`tool-surface${scroll ? ` scroll-${scroll}` : ''}`}
                hidden={!!skylab || !!sourceOnScreen}
                // Played once: a surface that later swaps its own content (a
                // graph arriving after its build) mustn't scroll in again.
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget) setScroll(null)
                }}
              >
                {showGraph ? (
                  <GraphExplorer
                    key={`graph:${epoch}`}
                    tourStage={tourOpen ? tourStage : undefined}
                  >
                    {overlays}
                  </GraphExplorer>
                ) : tool === 'cards' && activeThread ? (
                  <ToolCards
                    key={`cards:${epoch}`}
                    thread={activeThread}
                    onOpen={(next) => void dispatch(openTool(next))}
                    onOpenSkylab={() => void openSkylabForPaper()}
                  >
                    {overlays}
                  </ToolCards>
                ) : tool === 'knowledge' && activeThread ? (
                  <KnowledgeNetwork
                    key={`knowledge:${epoch}`}
                    thread={activeThread}
                    tourStage={tourOpen ? tourStage : undefined}
                    onAssistant={(lesson) => {
                      setAssistantOpen(true)
                      if (lesson)
                        setQuote({
                          text: lesson.text,
                          from: lessonSource(lesson.lesson),
                          threadId: activeThread.id,
                          seq: Date.now(),
                        })
                    }}
                  >
                    {overlays}
                  </KnowledgeNetwork>
                ) : tool === 'reader' && activeThread ? (
                  <Reader
                    key={`reader:${epoch}`}
                    thread={activeThread}
                    tourStage={tourOpen ? tourStage : undefined}
                    onAssistant={(passage) => {
                      setAssistantOpen(true)
                      if (passage)
                        setQuote({ ...passage, threadId: activeThread.id, seq: Date.now() })
                    }}
                  >
                    {overlays}
                  </Reader>
                ) : tool === 'reviews' && activeThread ? (
                  <Criticisms key={`reviews:${epoch}`} thread={activeThread}>
                    {overlays}
                  </Criticisms>
                ) : tool === 'frontier' && activeThread ? (
                  <Frontier key={`frontier:${epoch}`} thread={activeThread}>
                    {overlays}
                  </Frontier>
                ) : (
                  <div className="tool-pending">{overlays}</div>
                )}
                {/* Enlarged figures, over the tool alone. */}
                <div className="figure-layer" ref={setFigureLayer} />
              </div>
            ) : (
              <div className="landing-overlays" hidden={!!skylab || !!sourceOnScreen}>
                {overlays}
              </div>
            )}

            {/* Graph and chat have distinct sibling keys. Both remount on thread
              navigation while their durable state stays with the thread. */}
            {/* One assistant for every view (v9.0.0): the landing chat with
                no paper open, else docked beside the paper's view (right or
                bottom) or floating over it, and closable to the floating
                astronaut. */}
            <Teacher
              key={`teacher:${epoch}`}
              landing={!paperThread && !skylab && !sourceOnScreen}
              // Folded for good beside a paper while no AI model is set up:
              // there is no Nova to talk to (v9.45.0).
              collapsed={(paperThread || !!skylab || !!sourceOnScreen) && (!assistantOpen || !nova)}
              onClose={
                paperThread || skylab || sourceOnScreen ? () => setAssistantOpen(false) : undefined
              }
              skylab={!!skylab}
              sourceThread={sourceOnScreen ? (sourceThread ?? null) : null}
              dock={dock}
              onDockChange={setDock}
              floating={floating}
              onFloatChange={setFloating}
              quote={
                quote?.threadId ===
                (skylab ? 'skylab' : sourceOnScreen ? sourceThread?.id : activeThread?.id)
                  ? quote
                  : null
              }
              onQuoteClear={() => setQuote(null)}
              // Moving to another exploration from the dock closes an open
              // source, which is its exploration's (v10.7.0).
              explorations={{
                sessions,
                activeId: openSessionId,
                onOpen: (id) => void openExploration(id),
                onNew: () => {
                  setSkylab(null)
                  goHome()
                },
              }}
            />
            {/* In General the chat is the middle: enlarged figures cover it,
              not the rail. */}
            {!paperThread && !skylab && !sourceOnScreen && (
              <div className="figure-layer" ref={setFigureLayer} />
            )}
          </div>
        </FigureLayerContext.Provider>
      </div>
    </div>
  )
}
