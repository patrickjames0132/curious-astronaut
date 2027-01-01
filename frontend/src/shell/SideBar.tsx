/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The app's left rail: what the header used to be, turned on its side and
 * made collapsible — the shape ChatGPT and Claude both settled on, and for
 * the same reason. A top bar spends the scarcest axis (vertical) on chrome
 * that is mostly idle, while a rail spends the plentiful one and can be
 * folded away entirely when the map wants the room.
 *
 * It holds three bands:
 *   • **top** — the collapse toggle, and "New graph", which clears the
 *     workspace back to the landing chat;
 *   • **middle** — the saved sessions, listed like a chat history, each with
 *     a ⋮ menu for rename/delete. This is the band that made the rail worth
 *     building: saved graphs used to hide behind a drawer button, and a
 *     thing you accumulate should be visible. (The library sat under them
 *     in v10.0–v10.6; since v10.7.0 its sources are in the explorations,
 *     each under its Sources, and the library itself is back below.)
 *   • **bottom** — Skylab, Library (the Library modal, `library/LibraryModal`,
 *     back in its 9.x place), Skills, Settings, theme, tour.
 *
 * Collapsed it becomes an icon rail. Every entry keeps the glyph it already
 * had in the header (📚 🗂 ⚙ ☀/☾ ?), so folding the rail hides words rather
 * than changing vocabulary.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useId, useRef, useState } from 'react'
import ThreadList from './ThreadList'
import Fold from '../ui/Fold'
import { useResizablePanel } from '../ui/useResizablePanel'
import { usePresence } from '../ui/usePresence'
import { PROVIDER_LABEL } from '../api'
import SkylabIcon from '../skylab/SkylabIcon'
import TelescopeSparkles from './TelescopeSparkles'
import LibraryLetters from './LibraryLetters'
import RailPopover from './RailPopover'
import WatchRailItem from '../watch/WatchRailItem'
import { isPinned, togglePin, usePins } from '../watch/useWatch'
import { selectLibraryEmbedding } from '../store/library'
import { useAppSelector } from '../store'
import ChipGlyph from '../ui/ChipGlyph'
import DatabaseGlyph from '../ui/DatabaseGlyph'
import ProviderLogo from '../ui/ProviderLogo'
import { useOpening } from '../skylab/readerTrip'
import { useRunningNotebooks } from '../skylab/useSkylabRunning'
import { needsExtra, useExtraReady } from '../setup/readiness'
import type { Provider, SavedSessionMeta } from '../api'
import './shell.css'
import SessionRow from './SessionRow'
import { useActivity } from './activity'
import { useSlide } from './useSlide'

/** The folded rail's width, px — `.rail.collapsed` in `shell.css`, repeated
 *  here because the unfold-by-drag has to measure from what is on screen. */
const RAIL_COLLAPSED_WIDTH = 56

/** Props for {@link SideBar}. */
export interface SideBarProps {
  /** The rail is expanded (labels visible); false is the icon rail. */
  open: boolean
  onToggle: () => void
  /** Open the Skills modal: the reader's own instructions for Nova. */
  onOpenSkills: () => void
  /** Open the Memory modal (2026-12-30, renamed from "What You Know" 2026-12-31): the shared knowledge base. */
  onOpenKnown: () => void
  /** Open Skylab (v9.17.0) at the top of its folder, or close it again. */
  onToggleSkylab: () => void
  /** Skylab is on screen, so its beaker shows as the active item. */
  skylabOpen: boolean
  /** Clear the workspace and start a fresh exploration. */
  onNewGraph: () => void
  /** The saved explorations, newest-updated first. */
  sessions: SavedSessionMeta[]
  /** The exploration currently open, so the list can mark it. */
  openSessionId: string | null
  /**
   * Explorations with a stream still running — including ones the reader has
   * moved away from, which is the point: an answer left running is visibly
   * still running.
   */
  workingSessionIds?: string[]
  /** Open the Library modal (v10.7.0). */
  onOpenLibrary: () => void
  /** The library source in front of the shell, its row under Sources lit. */
  sourceOnScreenId?: string | null
  onOpenSession: (id: string) => void
  onRenameSession: (id: string, name: string) => void
  /** Ask the summarizer to name an exploration again. */
  onResummarizeSession: (id: string) => void
  onDeleteSession: (id: string) => void
  /** Open Settings: at a section, when given (the Library's re-embed link). */
  onOpenSettings: (section?: 'sources') => void
  onStartTour: () => void
  /** 'dark' | 'light' — decides which glyph the theme button shows. */
  theme: string
  onToggleTheme: () => void
  /** The academic backend graphs are built from — and, with no graph open,
   *  the one the assistant's paper searches run against. */
  provider: Provider
  onProviderChange: (provider: Provider) => void
  /** A build is in flight, so switching backend is disabled. */
  loadingGraph: boolean
}

/** Props for {@link ProviderPicker}. */
interface ProviderPickerProps {
  provider: Provider
  onChange: (provider: Provider) => void
  disabled: boolean
  /** The rail is expanded, so the entry shows its label like every other. */
  labelled: boolean
}

/**
 * The data source, as a rail entry in either state.
 *
 * **Expanded** it is a native `<select>` dressed as a rail row: the cylinder
 * in the glyph lane, the chosen backend's name on the label column, a caret
 * at the far end, and the browser's own list on click. It lines up with
 * Library and Settings beneath it — the bordered box it was until v7.31.0
 * had its own left edge and its own text column, the one thing on the rail
 * that lined up with nothing. The row shows the *choice* rather than the
 * word "Data source" because a native select can only display its selected
 * option; the heading is the tooltip's job. (A custom popup was tried first:
 * beside the rail it sat a whole rail-width from its entry, and above the
 * entry it looked like a second control. The browser's list is anchored
 * where readers expect a select's to be.)
 *
 * **Both states badge the cylinder** with the chosen source's logo, small
 * in its upper-right corner (v9.88.0, Patrick), so the rail says which
 * database is live even collapsed, where the name has no room.
 *
 * **Collapsed** there is no width to show a value in, so the cylinder stands
 * alone and the choice moves into a popup opening to the right of the rail.
 * **One click there selects and closes** — unlike the chat bar's source
 * picker, which is a multi-select and has to stay open while you tick
 * things. This is one-of-two, so a menu that lingered after the choice would
 * just be a second click to dismiss.
 *
 * @param provider The selected backend.
 * @param onChange Commit a new backend.
 * @param disabled A build is in flight, so switching is refused.
 * @param labelled The rail is expanded, so the entry shows its value.
 * @returns The rail entry and, collapsed and open, its menu.
 */
function ProviderPicker({ provider, onChange, disabled, labelled }: ProviderPickerProps) {
  const [open, setOpen] = useState(false)
  // The collapsed rail's popup stays mounted through its exit fade.
  const menu = usePresence(open)
  const title = `Data source: ${PROVIDER_LABEL[provider]} — which academic database graphs are built from; references, citations and the seed all come from this one source. Switching moves the paper you're in, chats and course included; its graph rebuilds now if it's on screen, otherwise when you open it`
  if (labelled)
    return (
      <label className="rail-item rail-provider-row" data-tour="provider" title={title}>
        <span className="rail-glyph rail-provider-glyph" aria-hidden="true">
          <DatabaseGlyph />
          <span className={`rail-provider-badge is-${provider}`}>
            <ProviderLogo provider={provider} />
          </span>
        </span>
        <select
          value={provider}
          onChange={(event) => {
            onChange(event.target.value as Provider)
            // A select keeps focus after its list closes, and browsers count
            // that focus as keyboard-visible even off a mouse click — so the
            // row stayed lit after every choice. The choice is made; let go.
            event.target.blur()
          }}
          disabled={disabled}
          aria-label="Data source"
        >
          {(Object.keys(PROVIDER_LABEL) as Provider[]).map((key) => (
            <option key={key} value={key}>
              {PROVIDER_LABEL[key]}
            </option>
          ))}
        </select>
      </label>
    )
  return (
    <div className="rail-provider" data-tour="provider">
      <button
        type="button"
        className="rail-item"
        onClick={() => setOpen((prev) => !prev)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="menu"
        title={title}
        aria-label={`Data source: ${PROVIDER_LABEL[provider]}`}
      >
        <span className="rail-glyph rail-provider-glyph" aria-hidden="true">
          <DatabaseGlyph />
          <span className={`rail-provider-badge is-${provider}`}>
            <ProviderLogo provider={provider} />
          </span>
        </span>
      </button>
      {menu.present && (
        <>
          {open && <div className="rail-menu-scrim" onClick={() => setOpen(false)} />}
          <div
            className={`rail-menu rail-menu-right${menu.closing ? ' closing' : ''}`}
            role="menu"
            onAnimationEnd={menu.onAnimationEnd}
          >
            {(Object.keys(PROVIDER_LABEL) as Provider[]).map((key) => (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={key === provider}
                onClick={() => {
                  setOpen(false)
                  if (key !== provider) onChange(key)
                }}
              >
                <span className="rail-tick" aria-hidden="true">
                  {key === provider ? '✓' : ''}
                </span>
                {PROVIDER_LABEL[key]}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/**
 * A notebook's file name from its workspace-relative path.
 *
 * @param path The path.
 * @returns Its last part.
 */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/**
 * Render the left rail.
 *
 * @returns The rail, expanded or collapsed.
 */
export default function SideBar({
  open,
  onToggle,
  onOpenSkills,
  onOpenKnown,
  onToggleSkylab,
  skylabOpen,
  onNewGraph,
  sessions,
  openSessionId,
  workingSessionIds = [],
  onOpenLibrary,
  sourceOnScreenId = null,
  onOpenSession,
  onRenameSession,
  onResummarizeSession,
  onDeleteSession,
  onOpenSettings,
  onStartTour,
  theme,
  onToggleTheme,
  provider,
  onProviderChange,
  loadingGraph,
}: SideBarProps) {
  const opening = useOpening()
  // The notebooks still running (Skylab stage 5), for the Skylab item.
  const runningNotebooks = useRunningNotebooks()
  const libraryReady = useExtraReady('sources')
  // Pinned for Sentinel (v10.19.0): a 📌 on the row, Pin in its menu.
  const pins = usePins()
  // A folded exploration's papers and sources at work show on its own row.
  const activityOf = useActivity()
  const records = useAppSelector((state) => state.explorations.byId)
  // The 🔭 sparkles for anything still going on in any exploration
  // (2026-12-29, Patrick): an answer coming, or a paper or source at work,
  // whatever a row below would show. Until then only chats set it off.
  const anyWorking =
    workingSessionIds.length > 0 ||
    activityOf(Object.values(records).flatMap((record) => record.threads)).length > 0
  const explorationsLabel = anyWorking ? 'Explorations — still working' : 'Explorations'
  // The library at work (Patrick, 2026-12-17): a source embedding. (Nova
  // answering about a source said so here too until v10.7.0, when a source's
  // chats became its exploration's, whose row shows it.)
  const libraryEmbedding = useAppSelector(selectLibraryEmbedding)
  // The folded rail's popover (`RailPopover`): the explorations' (🔭).
  const [explorationsDialogOpen, setQuickChatsOpen] = useState(false)
  const explorationsDialogId = useId()
  const [expandedId, setExpandedId] = useState(openSessionId)
  // The bottom band's glyphs cascade in top to bottom on load (v9.89.0).
  // The stagger lives under `.is-entering` and lifts after a second, so the
  // theme glyph, which replays its entrance on every swap, doesn't wait its
  // turn in the cascade each time the theme changes.
  const [entering, setEntering] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setEntering(false), 1000)
    return () => clearTimeout(timer)
  }, [])
  // A question asked lifts its exploration to the top; it slides there.
  const sessionList = useRef<HTMLDivElement>(null)
  useSlide(
    sessionList,
    sessions.map((session) => session.id),
  )
  useEffect(() => setExpandedId(openSessionId), [openSessionId])
  const collapsed = !open
  // Same drag-to-resize the two right-docked panels use, mirrored. The width
  // only applies while expanded — collapsed is a fixed icon rail, and a
  // 300px-wide strip of icons would be absurd.
  // Dragging the handle well past the 180px floor folds the rail instead of
  // stopping dead there — the gesture already means "I want this space back".
  // 130px is 50px of deliberate overshoot, so bottoming out isn't enough. The
  // folded rail keeps the handle, so the same pull the other way brings it
  // back: 96px is 40px past the icon rail's own 56.
  const { width, onHandlePointerDown, dragging } = useResizablePanel('atlas.railWidth', 240, {
    min: 180,
    max: 380,
    side: 'left',
    fold: { collapsed, collapsedWidth: RAIL_COLLAPSED_WIDTH, closeAt: 130, openAt: 96, onToggle },
  })

  const popoverLeft = `max(8px, min(${collapsed ? 62 : width + 6}px, calc(100vw - 374px)))`
  /**
   * The explorations, in the open rail or the folded rail's popover.
   *
   * @param closeExplorations Close the popover it's in, after a thread is picked.
   * @returns The list.
   */
  const explorationRows = (closeExplorations?: () => void) => (
    <>
      {sessions.map((session) => (
        <div className="rail-sessions" key={session.id} data-slide={session.id}>
          <SessionRow
            session={session}
            expanded={session.id === openSessionId && expandedId === session.id}
            onToggle={() => {
              if (session.id !== openSessionId) {
                onOpenSession(session.id)
                setExpandedId(session.id)
              } else setExpandedId(expandedId === session.id ? null : session.id)
            }}
            active={session.id === openSessionId}
            working={workingSessionIds.includes(session.id)}
            activities={
              session.id === openSessionId && expandedId === session.id
                ? []
                : activityOf(records[session.id]?.threads ?? [])
            }
            onOpen={() => onOpenSession(session.id)}
            onRename={(name) => onRenameSession(session.id, name)}
            onResummarize={() => onResummarizeSession(session.id)}
            onDelete={() => onDeleteSession(session.id)}
            pinned={isPinned(pins, { exploration_id: session.id, kind: 'exploration', ref: '' })}
            onPin={() => togglePin({ exploration_id: session.id, kind: 'exploration', ref: '' })}
          />
          {/* Eases open and shut (`ui/Fold`) rather than snapping. */}
          <Fold open={session.id === openSessionId && expandedId === session.id}>
            <ThreadList
              explorationId={session.id}
              onNavigate={closeExplorations}
              sourceOnScreenId={sourceOnScreenId}
            />
          </Fold>
        </div>
      ))}
      {sessions.length === 0 && (
        <p className="rail-empty">
          Your explorations appear here and save themselves — ask a question or open a paper, and
          you can come back to it.
        </p>
      )}
    </>
  )
  /**
   * The explorations, in the open rail or the folded rail's popover.
   *
   * @param closeExplorations Close the popover it's in, after a thread is picked.
   * @returns The list.
   */
  const explorationList = (closeExplorations?: () => void) => (
    <div className="rail-sessions" data-tour="rail-explorations" ref={sessionList}>
      {sessions.length > 0 && !closeExplorations && (
        // A plain heading since v10.7.0 (Patrick): with the Library gone
        // from the rail there's nothing to fold it against, and New
        // Exploration above starts one. It folded, with a ＋, v10.0–v10.6.
        <p className="rail-heading rail-heading-glyph">
          <span className="rail-glyph" aria-hidden="true">
            {/* Sparkling while anything is still working, as the folded
                rail's telescope does (v9.75.0, Patrick). */}
            <TelescopeSparkles working={anyWorking} />
          </span>
          Explorations
        </p>
      )}
      {explorationRows(closeExplorations)}
    </div>
  )

  return (
    <nav
      className={`rail${collapsed ? ' collapsed' : ''}${dragging ? ' dragging' : ''}${entering ? ' is-entering' : ''}`}
      data-tour="rail"
      data-explorations={sessions.length}
      aria-label="Main"
      style={collapsed ? undefined : { width }}
    >
      <div className="rail-top">
        {/* Brand row: the whole row is the collapse toggle. "Curious Astronaut"
            is a label rather than a control, but a hover highlight that
            stopped at the glyph made the row look like an icon button with
            two words parked beside it — so the row is one target, the way
            every other entry below it is. (It used to carry the open graph's
            title as a grey subtitle too; that went in v8.12.0 — the
            highlighted thread below already says which paper is open.) */}
        <button
          type="button"
          className="rail-item rail-brandrow"
          data-tour="rail-collapse"
          onClick={onToggle}
          title={open ? 'Collapse the menu' : 'Expand the menu'}
          aria-label={open ? 'Collapse the menu' : 'Expand the menu'}
          aria-expanded={open}
        >
          {/* The helmet is the toggle: it is the logo when the rail is open
              and the one thing left at the top when it is folded. */}
          <span className="rail-glyph" aria-hidden="true">
            <HelmetMark />
          </span>
          {open && <span className="rail-brand">Curious Astronaut</span>}
        </button>

        <button
          type="button"
          className="rail-item"
          data-tour="new-graph"
          onClick={onNewGraph}
          title="Start a new exploration — clears the graph and the conversation. The one you're leaving is already saved."
        >
          {/* A plus in a ring (Patrick, 2026-12-21): the pencil it wore before went to
              Skills, where writing is what you do. */}
          <span className="rail-glyph" aria-hidden="true">
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              focusable="false"
            >
              <circle cx="8" cy="8" r="6.5" />
              <path d="M8 5v6M5 8h6" />
            </svg>
          </span>
          {open && <span className="rail-label">New Exploration</span>}
        </button>
        {collapsed && (
          <button
            type="button"
            className={`rail-item rail-explorations-btn${explorationsDialogOpen ? ' active' : ''}`}
            aria-label={explorationsLabel}
            aria-haspopup="dialog"
            aria-expanded={explorationsDialogOpen}
            aria-controls={explorationsDialogId}
            title={explorationsLabel}
            onClick={() => setQuickChatsOpen(true)}
          >
            {/* 🔭, the explorations' own mark (v9.65.0, Patrick), here, on the
                rail's heading and in the dock's menu, as 📚 is the library's. */}
            {/* While anything is still working in any exploration, gold
                sparkles twinkle about the telescope (Patrick, 2026-12-17):
                the folded rail's stand-in for the rows' three dots and
                status words, which it hides. */}
            <span className="rail-glyph" aria-hidden="true">
              <TelescopeSparkles working={anyWorking} />
            </span>
          </button>
        )}
      </div>

      <div className="rail-scroll">{open && !explorationsDialogOpen && explorationList()}</div>
      <RailPopover
        id={explorationsDialogId}
        open={explorationsDialogOpen}
        onClosed={() => setQuickChatsOpen(false)}
        label="Explorations"
        left={popoverLeft}
      >
        {(close) => (
          <>
            <div className="explorations-dialog-header">
              <p className="rail-heading rail-heading-glyph">
                <span className="rail-glyph" aria-hidden="true">
                  <TelescopeSparkles working={anyWorking} />
                </span>
                Explorations
              </p>
              <button type="button" aria-label="Close explorations" onClick={close}>
                ×
              </button>
            </div>
            <div className="explorations-dialog-list">{explorationList(close)}</div>
          </>
        )}
      </RailPopover>

      <div className="rail-bottom">
        {/* The data source. It lived over the canvas for one build and sat on
            top of the graph controls; it belongs here, where it is also
            reachable with NO graph open — which matters, because it decides
            which backend the assistant's own paper searches hit (v6.14.0),
            and the canvas version was gated on a graph existing. */}
        <ProviderPicker
          provider={provider}
          onChange={onProviderChange}
          disabled={loadingGraph}
          labelled={open}
        />
        {/* Skylab (v9.17.0): the one global place for notes, beside the
            other app-wide things rather than under any one exploration. */}
        <button
          type="button"
          className={`rail-item rail-skylab${skylabOpen ? ' active' : ''}`}
          data-tour="skylab-btn"
          onClick={onToggleSkylab}
          aria-pressed={skylabOpen}
          title={
            opening
              ? `Opening ${opening} in the Reader…`
              : runningNotebooks.length > 0
                ? `Running: ${runningNotebooks.map(fileName).join(', ')} — ${
                    skylabOpen ? 'click to close Skylab' : 'click to open Skylab'
                  }`
                : skylabOpen
                  ? 'Close Skylab, back to where you were'
                  : 'Skylab — your notes and Python notebooks, on your Jupyter server'
          }
        >
          {/* A place link opening its paper (v9.21.0): the beaker bubbling
              (Patrick, 2026-12-17), folded or open (v9.75.0), and open, the
              spinner after the name too — seen even if the reader left
              Skylab meanwhile. */}
          <span className="rail-glyph rail-glyph-in" aria-hidden="true">
            <SkylabIcon size={16} bubbling={!!opening || runningNotebooks.length > 0} />
          </span>
          {open && <span className="rail-label">Skylab</span>}
          {open && opening && (
            <span className="spin rail-skylab-spin" role="status" aria-label="Opening the Reader" />
          )}
          {/* A notebook still running (stage 5), the reader's or Nova's,
              Skylab open or not: which ones, the file tree shows. */}
          {open && !opening && runningNotebooks.length > 0 && (
            <span
              className="rail-skylab-running"
              role="status"
              aria-label={`Skylab: running ${runningNotebooks.map(fileName).join(', ')}`}
            >
              <span className="spin" aria-hidden="true" />
              Running…
            </span>
          )}
        </button>
        {/* Nova keeps watch (v10.10.0): Sentinel's badge and its inbox,
            in the rail for good (Patrick, 2026-12-24). */}
        <WatchRailItem railOpen={open} />
        {/* The Library (v10.7.0, Patrick; its 9.x place, the rail's section
            in between): every source, managed in the Library modal. A
            source is read and asked about in an exploration, under its
            Sources. While one embeds, letters rise out of the books
            (2026-12-17) and, open, a pill says so, as Skylab's does. */}
        <button
          type="button"
          className={`rail-item rail-library-btn${libraryReady ? '' : ' is-locked'}`}
          data-tour="library-btn"
          // Without the `sources` extra nothing can be added or searched
          // (v9.48.0): greyed, saying what to install. `aria-disabled`, not
          // `disabled`, so the tooltip still shows on hover.
          aria-disabled={!libraryReady || undefined}
          onClick={() => {
            if (libraryReady) onOpenLibrary()
          }}
          title={
            !libraryReady
              ? needsExtra('sources', 'Your library')
              : libraryEmbedding
                ? 'Library — embedding a source'
                : 'Library — your books, PDFs and web pages: add them here, then to an exploration'
          }
        >
          <span className="rail-glyph rail-glyph-in" aria-hidden="true">
            <LibraryLetters working={libraryEmbedding} />
          </span>
          {open && <span className="rail-label">Library</span>}
          {open && libraryEmbedding && (
            <span
              className="rail-skylab-running rail-library-working"
              role="status"
              aria-label="Library: embedding"
            >
              <span className="spin" aria-hidden="true" />
              Embedding…
            </span>
          )}
        </button>
        <button
          type="button"
          className="rail-item"
          data-tour="skills-btn"
          onClick={onOpenSkills}
          title="Skills — tell Nova how to work with you, in Markdown files of your own"
        >
          <span className="rail-glyph rail-glyph-in skills-glyph" aria-hidden="true">
            ✎
          </span>
          {open && <span className="rail-label">Skills</span>}
        </button>
        <button
          type="button"
          className="rail-item"
          data-tour="known-btn"
          onClick={onOpenKnown}
          title="Memory — what you've checked off or told Nova, across every course"
        >
          <span className="rail-glyph rail-glyph-in known-glyph" aria-hidden="true">
            <ChipGlyph size={17} />
          </span>
          {open && <span className="rail-label">Memory</span>}
        </button>
        <button
          type="button"
          className="rail-item"
          data-tour="settings-btn"
          onClick={() => onOpenSettings()}
          title="Settings — the app's configuration, editable in place"
        >
          <span className="rail-glyph rail-glyph-in settings-glyph" aria-hidden="true">
            ⚙
          </span>
          {open && <span className="rail-label">Settings</span>}
        </button>
        <button
          type="button"
          className="rail-item"
          data-tour="theme-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {/* The icon shows the ACTION, not the state — like a play button
              showing ▶ while paused. The U+FE0E forces text presentation:
              without it the sun renders as colour emoji and sizes the row
              differently from the moon. */}
          <span key={theme} className="rail-glyph theme-glyph" aria-hidden="true">
            {theme === 'dark' ? '☀︎' : '☾'}
          </span>
          {open && (
            <span className="rail-label">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          )}
        </button>
        <button
          type="button"
          className="rail-item"
          data-tour="help-btn"
          onClick={onStartTour}
          title="A quick guided tour of the tools on screen"
        >
          <span className="rail-glyph rail-glyph-in help-glyph" aria-hidden="true">
            ?
          </span>
          {open && <span className="rail-label">Help</span>}
        </button>
      </div>

      {/* Present in both states, and doing a different job in each: it sizes
          the open rail, and it is the only way to *pull* the folded one back
          open — a collapsed edge you can't grab would make the drag-to-collapse
          a one-way door. */}
      <div
        className="rail-handle"
        onPointerDown={onHandlePointerDown}
        role="separator"
        aria-orientation="vertical"
        aria-label={open ? 'Resize the menu' : 'Drag right to open the menu'}
      />
    </nav>
  )
}

/** The visor's outline, shared by its fill, its clip and its rim. */
const VISOR = 'M16 32C16 22.5 23 17 32 17s16 5.5 16 15c0 9-7 15-16 15s-16-6-16-15Z'

/**
 * The helmet mark from `public/favicon.svg`, inline so the theme can reach it:
 * the shell and comm boxes have a glass-blue outline only in light mode.
 * The reflection is pared down to the sheen and the ghosted graph
 * edges — at 22px the favicon's node dots and second sheen are noise.
 *
 * @returns The helmet as an inline SVG.
 */
function HelmetMark() {
  const visorClip = `visor-${useId()}`
  return (
    <svg className="rail-helmet" viewBox="6 6 52 52" focusable="false">
      <defs>
        <clipPath id={visorClip}>
          <path d={VISOR} />
        </clipPath>
      </defs>
      <g className="helmet-shell">
        <rect x="7" y="25.5" width="6.5" height="13" rx="2.6" />
        <rect x="50.5" y="25.5" width="6.5" height="13" rx="2.6" />
        <circle cx="32" cy="32" r="23" />
      </g>
      <path d={VISOR} fill="#12314a" />
      <g clipPath={`url(#${visorClip})`}>
        <path d="M6 48 22 8h7L13 48Z" fill="#ffffff" opacity=".08" />
        <path
          d="m22.4 26.2 5.2-3.3 6.2 2.4 5.2-2.7"
          fill="none"
          stroke="#9fd4e8"
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity=".5"
        />
      </g>
      <path d={VISOR} fill="none" stroke="#6fb6ce" strokeWidth="1.5" />
      <g
        fill="none"
        stroke="#e8b44a"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m21.4 33.8 3.6-4.5 3.6 4.5" />
        <path d="m35.4 33.8 3.6-4.5 3.6 4.5" />
        <path d="M28.7 39.7h6.6" />
      </g>
    </svg>
  )
}
