import explorationsReducer, { FIRST_CHAT_KEY } from '../../src/store/explorations'
// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The panel's structure, which is now **one shape rather than two**: the
 * conversation, with the ask-binding controls in a row under the bar, whether
 * or not a graph is open. What's pinned here is mostly what is *absent* — no
 * lecture UI, no folding sections — plus the derived fold rule for the
 * lectures that arrive as turns.
 *
 * Most of this file used to describe v7.10.0's split: a Lecture section
 * (folded by default, a Summary|History pair, one Play button, `stagedOpen`
 * unfolding it for the tour) above a Chat section, and the ask-binding
 * controls living in one of two homes depending on the shape. The lecture half
 * went in v7.21.0 when a `/lecture` command replaced the button, which left a lone
 * "CHAT" caret folding away the only thing in a panel already titled "AI
 * Teacher & Discovery" — so the sections went too, and with them the two-homes
 * rule. The negative assertions below are the point.
 *
 * The store is mocked to a plain state object rather than wired to a real
 * one: every selector this component reads is a pure function of that state,
 * and the conversation engine behind it is the subject of its own tests.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { requestDraft, takeDraft } from '../../src/teacher/composerDraft'
import type { MentionPaper } from '../../src/api'
import type { MentionThread } from '../../src/mentions/parse'
import type { Source } from '../../src/api'
import highlightReducer from '../../src/store/highlight'
import libraryReducer from '../../src/store/library'
import transcriptReducer, {
  chatBeatAdded,
  tokenAppended,
  turnStarted,
  turnsDroppedFrom,
} from '../../src/store/transcript'
import workspaceReducer from '../../src/store/workspace'
import { paperTag } from '../../src/store/chats'
import type { TurnTag } from '../../src/api/sessions'
import type { ThreadRecord } from '../../src/store/explorations'
import type { AssistantView } from '../../src/assistant/views'

/** One uploaded source, enough for the scope picker to appear. */
const SOURCE: Source = {
  id: 'src-1',
  title: 'Deep Learning',
  kind: 'pdf',
  origin: 'deep-learning.pdf',
  pages: 800,
  n_chunks: 400,
  paper: null,
  created_at: '2026-08-16T00:00:00Z',
}

// Whether a graph is open — flipped per test before rendering.
let hasGraph = true
// The uploaded library the panel sees.
let sources: Source[] = []
// Actions to play into the transcript before rendering, for tests that need
// turns on screen.
let turns: Parameters<typeof transcriptReducer>[1][] = []

/** The transcript slice with `turns` played into it. */
const transcript = () =>
  turns.reduce(
    (state, action) => transcriptReducer(state, action),
    transcriptReducer(undefined, { type: '@@test/init' }),
  )

/** Each slice at rest, which is all these tests need behind the selectors. */
const state = () => ({
  explorations: explorationsReducer(undefined, { type: '@@test/init' }),
  workspace: workspaceReducer(undefined, { type: '@@test/init' }),
  transcript: transcript(),
  highlight: highlightReducer(undefined, { type: '@@test/init' }),
  // `loaded` so the panel never dispatches its first-reader fetch.
  library: { ...libraryReducer(undefined, { type: '@@test/init' }), sources, loaded: true },
})

// What the panel dispatched, for tests that check an action went out (the
// store itself is a stand-in, so nothing it dispatches changes `state()`).
let dispatched: unknown[] = []

vi.mock('../../src/store', () => ({
  useAppDispatch: () => (action: unknown) => {
    dispatched.push(action)
  },
  useAppSelector: (selector: (rootState: ReturnType<typeof state>) => unknown) => selector(state()),
}))

/** What the last whole-turn click asked to light — see the lecture-bubble test. */
const onChatClick = vi.fn()
/** The three destinations a submit can reach, spied — see the Enter tests. */
const onPaperSeed = vi.fn()
const send = vi.fn()
const runSearch = vi.fn()

vi.mock('../../src/teacher/useConversation', () => ({
  useConversation: () => ({
    hasGraph,
    asking: false,
    error: null,
    activeChat: null,
    activeChatBeat: null,
    onChatBeatClick: () => {},
    onChatClick,
    onRefClick: () => {},
    onGraphIds: new Set<string>(),
    onPaperSeed,
    provider: 's2',
    ask: () => {},
    send,
    reroute: () => {},
    lectureInChat: () => {},
    retryAnswer: () => {},
    stopAsk: () => {},
    clearChat: () => {},
  }),
}))

/** The Reader the panel is docked beside, when a test sets one (null: none). */
let readerView: AssistantView | null = null

vi.mock('../../src/reader/useReaderView', () => ({
  useReaderView: () => readerView,
}))

vi.mock('../../src/search/useDirectSearch', () => ({
  useDirectSearch: () => ({ searching: false, runSearch }),
}))

/** The `@` dropdown's state, set per test: what is open, and what is chosen. */
const mentionState: {
  open: boolean
  active: { query: string; start: number; end: number; whole: boolean } | null
  choice: { kind: 'paper'; paper: MentionPaper } | { kind: 'thread'; thread: MentionThread } | null
  search?: string | null
  searchChosen?: boolean
} = { open: false, active: null, choice: null }

vi.mock('../../src/mentions/useMentionSuggestions', () => ({
  useMentionSuggestions: () => ({
    get open() {
      return mentionState.open
    },
    get active() {
      return mentionState.active
    },
    get choice() {
      return mentionState.choice
    },
    get search() {
      return mentionState.search ?? null
    },
    get searchChosen() {
      return mentionState.searchChosen ?? false
    },
    threads: [],
    papers: [],
    loading: false,
    step: null,
    highlighted: -1,
    onInput: () => {},
    move: () => {},
    dismiss: () => {},
    reset: () => {},
  }),
}))

import * as launcher from '../../src/assistant/launcherBox'

// Imported after the mocks so the component picks them up.
const { default: Teacher } = await import('../../src/teacher/Teacher')
const { default: ChatBelow } = await import('../../src/teacher/ChatBelow')

beforeEach(() => {
  readerView = null
  hasGraph = true
  sources = []
  turns = []
  dispatched = []
  onChatClick.mockClear()
  onPaperSeed.mockClear()
  send.mockClear()
  runSearch.mockClear()
  Object.assign(mentionState, {
    open: false,
    active: null,
    choice: null,
    search: null,
    searchChosen: false,
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('the docked assistant panel', () => {
  it('has no lecture UI left — it is asked for in words now', () => {
    // The whole section went in v7.21.0: no Play button, no Summary|History
    // pair, no caret to unfold. A lecture is "lecture me on these" typed into
    // the bar (v7.21.0's `/lecture` command went too, in v7.23.0). `stagedOpen`
    // is passed because it used to be what revealed this section for the tour
    // — if any of it came back, this is where it would show up.
    render(<Teacher onClose={() => {}} stagedOpen />)
    expect(screen.queryByRole('button', { name: 'Play the lecture' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Lecture/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Summary' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'History' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'How to frame the lecture' })).toBeNull()
  })

  it('lights every beat\u2019s papers when the lecture bubble itself is clicked', () => {
    // A lecture turn has no `cited` list — its papers live on the beats — so
    // the bubble used to be the one assistant turn that was not a control.
    // Clicking it lights the whole scope, deduped; a beat still lights its own.
    const beat = (heading: string, nodeIds: string[]) => ({
      heading,
      text: 'A beat.',
      node_ids: nodeIds,
    })
    turns = [
      turnStarted('lecture me on the references'),
      chatBeatAdded(beat('Origins', ['r1', 'r2'])),
      chatBeatAdded(beat('Aftermath', ['r2', 'r3'])),
    ]
    const { container } = render(<Teacher onClose={() => {}} />)
    const bubble = container.querySelector('.chat.assistant')!
    expect(bubble.classList.contains('clickable')).toBe(true)
    fireEvent.click(bubble)
    expect(onChatClick).toHaveBeenCalledWith(1, ['r1', 'r2', 'r3'])
  })

  it('keeps the newest lecture open and folds the ones behind it', () => {
    // Twelve beats are fine as the newest thing on screen and unusable as the
    // third lecture you have scrolled past — and the Lecture section that
    // could once fold them away is gone. The rule is a fact about the whole
    // conversation, which is why the default is derived here rather than
    // stored per turn.
    const beat = (heading: string) => ({ heading, text: 'A beat.', node_ids: [] })
    turns = [
      turnStarted('lecture me on these'),
      chatBeatAdded(beat('First lecture')),
      turnStarted('lecture me on the history of these'),
      chatBeatAdded(beat('Second lecture')),
    ]
    const { container } = render(<Teacher onClose={() => {}} />)

    const carets = container.querySelectorAll('.beats-toggle')
    expect(carets).toHaveLength(2)
    expect(carets[0].getAttribute('aria-expanded')).toBe('false')
    expect(carets[1].getAttribute('aria-expanded')).toBe('true')
  })

  it('lets the reader overrule that on a turn, without touching the others', () => {
    const beat = (heading: string) => ({ heading, text: 'A beat.', node_ids: [] })
    turns = [
      turnStarted('lecture me on these'),
      chatBeatAdded(beat('First lecture')),
      turnStarted('lecture me on the history of these'),
      chatBeatAdded(beat('Second lecture')),
    ]
    const { container } = render(<Teacher onClose={() => {}} />)

    const carets = () => container.querySelectorAll('.beats-toggle')
    fireEvent.click(carets()[0])
    expect(carets()[0].getAttribute('aria-expanded')).toBe('true')
    // The newest one is left exactly as it was: the reader asked about the
    // older lecture, not about this one.
    expect(carets()[1].getAttribute('aria-expanded')).toBe('true')
  })

  it('has no folding sections left, so the conversation IS the panel', () => {
    const { container } = render(<Teacher onClose={() => {}} />)
    expect(container.querySelector('.panel-section')).toBeNull()
    expect(container.querySelector('.section-toggle')).toBeNull()
    // Most of all: no caret whose job is folding away the whole panel.
    expect(screen.queryByRole('button', { name: /Chat/ })).toBeNull()
  })

  it('tells a reader with an empty conversation how to get a lecture', () => {
    // The deleted section carried a paragraph explaining what a lecture
    // covers, and the `/lecture` command menu that replaced it went in
    // v7.23.0. This hint and the placeholder are now the only places a
    // first-time reader learns lectures exist — and that a message can say
    // which papers.
    render(<Teacher onClose={() => {}} />)
    expect(screen.getByText(/ask for a lecture on them/)).toBeTruthy()
    expect(screen.getByPlaceholderText(/or for a lecture/)).toBeTruthy()
  })

  it('has no `/` command menu any more', () => {
    const { container } = render(<Teacher onClose={() => {}} />)
    const field = screen.getByLabelText('Ask Nova a question') as HTMLTextAreaElement
    fireEvent.change(field, { target: { value: '/lec' } })
    expect(container.querySelector('.command-menu')).toBeNull()
  })

  it('has no 🎓 lecture scope, because there is nothing to opt out of', () => {
    // The picker asked whether the played lecture was fed to the researcher —
    // a question that only existed while a lecture sat outside the
    // conversation. A lecture is a turn now, so it is ordinary history.
    const { container } = render(<Teacher onClose={() => {}} />)
    expect(container.querySelector('[data-tour="lecture-scope"]')).toBeNull()
  })

  it('puts each ask-binding control where it belongs', () => {
    // Where a control sits is the claim being made about it. Docked over a
    // graph (v8.28.0) there is no tool row: 📚 Library rides inside the bar
    // beside 🗑, and the paper filters aren't here at all — the assistant
    // works from the graph rather than searching papers, so they'd bind
    // nothing. Not in the panel header either, which would imply it scopes
    // everything.
    sources = [SOURCE]
    const { container } = render(<Teacher onClose={() => {}} />)

    const bar = container.querySelector('form.teacher-ask')
    const scope = container.querySelector('[data-tour="source-scope"]')
    expect(container.querySelector('.ask-tools')).toBeNull()
    expect(bar?.contains(scope!)).toBe(true)
    expect(container.querySelector('[data-tour="search-filters"]')).toBeNull()
    expect(container.querySelector('.teacher-head-right')?.contains(scope!)).toBe(false)
  })

  it('pops out over the view from either edge (v9.15.0)', () => {
    const onFloatChange = vi.fn()
    const { container } = render(
      <Teacher
        onClose={() => {}}
        dock="bottom"
        onDockChange={() => {}}
        onFloatChange={onFloatChange}
      />,
    )
    expect(container.querySelector('.teacher')?.classList.contains('dock-bottom')).toBe(true)
    // The edge flip stays beside it.
    expect(screen.getByRole('button', { name: 'Dock Nova on the right' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pop Nova out over the view' }))
    expect(onFloatChange).toHaveBeenCalledWith(true)
  })

  it('reopened docked, takes no floating spot, wherever the astronaut stood', () => {
    // jsdom lays nothing out: give the panel a body to sit in and the
    // astronaut a spot away from the corner (moved, as in the bug).
    vi.spyOn(launcher, 'launcherBox').mockReturnValue({
      left: 300,
      top: 400,
      width: 96,
      height: 96,
    })
    const offsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent')
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get: () => document.body,
    })
    try {
      const panelStyle = (container: HTMLElement) =>
        (container.querySelector('.teacher') as HTMLElement).style
      const docked = render(<Teacher collapsed onClose={() => {}} />)
      docked.rerender(<Teacher onClose={() => {}} />)
      // Docked, the edge places it: no inline top/right to pull it off it.
      expect(panelStyle(docked.container).top).toBe('')
      expect(panelStyle(docked.container).right).toBe('')
      docked.unmount()
      // The same reopen, floating, does place it: the check above can fail.
      const floating = render(<Teacher collapsed floating onClose={() => {}} />)
      floating.rerender(<Teacher floating onClose={() => {}} />)
      expect(panelStyle(floating.container).top).not.toBe('')
    } finally {
      if (offsetParent) Object.defineProperty(HTMLElement.prototype, 'offsetParent', offsetParent)
      vi.restoreAllMocks()
    }
  })

  it('closed from a dock, sends the astronaut home; closed floating, leaves him be', () => {
    const spot = JSON.stringify({ top: 400, right: 600 })
    const onClose = vi.fn()
    localStorage.setItem('ca.launcherSpot', spot)
    const floating = render(<Teacher onClose={onClose} floating onFloatChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close Nova' }))
    expect(localStorage.getItem('ca.launcherSpot')).toBe(spot)
    floating.unmount()
    render(<Teacher onClose={onClose} onFloatChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close Nova' }))
    expect(localStorage.getItem('ca.launcherSpot')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('floating, docks again to the edge it left, and resizes from its left edge', () => {
    const onFloatChange = vi.fn()
    const { container } = render(
      <Teacher
        onClose={() => {}}
        dock="bottom"
        floating
        onDockChange={() => {}}
        onFloatChange={onFloatChange}
      />,
    )
    const panel = container.querySelector('.teacher')!
    expect(panel.classList.contains('dock-float')).toBe(true)
    expect(panel.classList.contains('dock-bottom')).toBe(false)
    // One way out of the window: back to its edge, not a flip between edges.
    expect(screen.queryByRole('button', { name: 'Dock Nova on the right' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pop Nova out over the view' })).toBeNull()
    expect(container.querySelector('.panel-resize-handle')?.classList.contains('horizontal')).toBe(
      false,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dock Nova along the bottom' }))
    expect(onFloatChange).toHaveBeenCalledWith(false)
  })
})

describe('the landing assistant', () => {
  it('keeps the source scope out of the pill', () => {
    // v7.11.0's rule: the box you type in should look like a box you type
    // in. The landing chat has the width for a labelled row under the bar,
    // and it's the one that searches papers, so both chips live there.
    hasGraph = false
    sources = [SOURCE]
    const { container } = render(<Teacher landing />)

    const tools = container.querySelector('.ask-tools')
    const bar = container.querySelector('form.teacher-ask')
    const scope = container.querySelector('[data-tour="source-scope"]')
    expect(tools?.contains(scope!)).toBe(true)
    expect(bar?.contains(scope!)).toBe(false)
    const filters = container.querySelector('[data-tour="search-filters"]')
    expect(tools?.contains(filters!)).toBe(true)
    expect(bar?.contains(filters!)).toBe(false)
  })

  it('has no sections and no lecture control', () => {
    hasGraph = false
    const { container } = render(<Teacher landing />)
    expect(container.querySelector('.panel-section')).toBeNull()
    expect(screen.queryByRole('button', { name: /Lecture/ })).toBeNull()
  })
})

describe('Enter in the composer, with the @ dropdown open', () => {
  const atari: MentionPaper = {
    id: 'p1',
    arxiv_id: '1312.5602',
    title: 'Playing Atari with Deep RL',
  }

  /**
   * Type into the composer and press a key with the dropdown in a given state.
   *
   * @param text  The draft.
   * @param key   The key to press.
   * @param state The dropdown's open/chosen state during the press.
   * @param landing Render the landing (General) chat rather than the docked one.
   * @returns The textarea, for reading what the press left behind.
   */
  function press(text: string, key: string, state: Partial<typeof mentionState>, landing = false) {
    render(<Teacher landing={landing} />)
    const field = screen.getByRole('textbox', { name: /Ask Nova/ })
    fireEvent.change(field, { target: { value: text } })
    Object.assign(mentionState, state)
    fireEvent.keyDown(field, { key })
    return field as HTMLTextAreaElement
  }

  it('on the search row, Enter runs the full search however far the lookup got', () => {
    // v8.29.0 (Patrick): the search row is selected by default and needs
    // nothing loaded, so Enter on `@words` searches every time.
    const field = press(
      '@sparse autoencoders',
      'Enter',
      {
        open: true,
        active: { query: 'sparse autoencoders', start: 0, end: 20, whole: true },
        choice: null,
        search: 'sparse autoencoders',
        searchChosen: true,
      },
      true,
    )
    expect(runSearch).toHaveBeenCalledWith('sparse autoencoders')
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('')
  })

  it('with the list dismissed, a bare @phrase still goes to the scout', () => {
    press('@sparse autoencoders', 'Enter', { open: false, active: null, choice: null }, true)
    expect(runSearch).toHaveBeenCalledWith('sparse autoencoders')
  })

  it('docked over a graph, a bare @phrase is just sent — there is no paper search', () => {
    // v8.28.0: beside a graph `@` offers chats only, so `@words` matching
    // none of them is ordinary text in a message, never a quick search.
    press('@sparse autoencoders', 'Enter', {
      open: true,
      active: { query: 'sparse autoencoders', start: 0, end: 20, whole: true },
      choice: null,
    })
    expect(runSearch).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalled()
  })

  it('in the quick search, Enter on a paper row opens it', () => {
    // v9.29.0 (Patrick): the General chat's whole-message `@words` is a
    // quick search, and a paper there opens. Chat about attaches instead.
    const field = press(
      '@atari',
      'Enter',
      {
        open: true,
        active: { query: 'atari', start: 0, end: 6, whole: true },
        choice: { kind: 'paper', paper: atari },
        search: 'atari',
        searchChosen: false,
      },
      true,
    )
    expect(onPaperSeed).toHaveBeenCalledWith(atari.arxiv_id || atari.id)
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('')
    expect(chips()).toEqual([])
  })

  it('in the quick search, Shift+Enter on a paper row chats about it (attaches)', () => {
    const field = press(
      '@atari',
      'Shift',
      {
        open: true,
        active: { query: 'atari', start: 0, end: 6, whole: true },
        choice: { kind: 'paper', paper: atari },
        search: 'atari',
        searchChosen: false,
      },
      true,
    )
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('')
    expect(chips()).toEqual([atari.title])
  })

  it('on the General chat inside a sentence, Enter on a paper attaches it', () => {
    // No search row inside a sentence, so no quick search: the paper is part
    // of the question being written, and opening would throw it away.
    const field = press(
      'what does @atari',
      'Enter',
      {
        open: true,
        active: { query: 'atari', start: 10, end: 16, whole: false },
        choice: { kind: 'paper', paper: atari },
        search: null,
      },
      true,
    )
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(field.value).toBe('what does ')
    expect(chips()).toEqual([atari.title])
  })

  it('docked, Shift+Enter on a paper row opens nothing', () => {
    const field = press('@atari', 'Shift', {
      open: true,
      active: { query: 'atari', start: 0, end: 6, whole: true },
      choice: { kind: 'paper', paper: atari },
    })
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true })
    expect(onPaperSeed).not.toHaveBeenCalled()
  })

  it('a chip alone sends nothing: Send waits for the question', () => {
    // Patrick (v8.29.0): a chip is context for a question, not a search or
    // an open — searching has its own row in the `@` list. Tab attaches in
    // the quick search, where Enter would open the paper (v9.29.0).
    const field = press(
      '@atari',
      'Tab',
      {
        open: true,
        active: { query: 'atari', start: 0, end: 6, whole: true },
        choice: { kind: 'paper', paper: atari },
        search: 'atari',
        searchChosen: false,
      },
      true,
    )
    Object.assign(mentionState, { open: false, active: null, choice: null })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(runSearch).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(field.placeholder).toMatch(/^Now ask Nova/)
  })

  it('on the General chat, a paper chip with words is a question about it', () => {
    const field = press(
      '@atari',
      'Tab',
      {
        open: true,
        active: { query: 'atari', start: 0, end: 6, whole: true },
        choice: { kind: 'paper', paper: atari },
        search: 'atari',
        searchChosen: false,
      },
      true,
    )
    Object.assign(mentionState, { open: false, active: null, choice: null })
    fireEvent.change(field, { target: { value: 'what does it learn?' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(runSearch).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(
      `Attached: @${atari.title}\n\nwhat does it learn?`,
      [], // this exploration's sources (v10.7.0): none
      expect.anything(),
      [atari],
      true,
    )
  })

  // v8.29.0: a pick is a chip over the bar, not text in the question —
  // Patrick couldn't tell where an inline `@Title` ended and his words began.
  /** The chip row's titles. */
  const chips = () =>
    Array.from(document.querySelectorAll('.ask-dock > .attached-chips .attached-chip')).map(
      (chip) => chip.getAttribute('title'),
    )

  it('docked, a chosen graph paper becomes a chip and opens nothing', () => {
    // The docked `@` names papers already on the graph. Pointing at one is
    // the start of a question about it, never a new thread.
    const field = press('@atari', 'Enter', {
      open: true,
      active: { query: 'atari', start: 0, end: 6, whole: true },
      choice: { kind: 'paper', paper: atari },
    })
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('')
    expect(chips()).toEqual([atari.title])
  })

  it('sends the chips as the leading Attached: line, with the paper resolved', () => {
    const field = press('@atari', 'Enter', {
      open: true,
      active: { query: 'atari', start: 0, end: 6, whole: true },
      choice: { kind: 'paper', paper: atari },
    })
    Object.assign(mentionState, { open: false, active: null, choice: null })
    fireEvent.change(field, { target: { value: 'what does it learn?' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(send).toHaveBeenCalledWith(
      `Attached: @${atari.title}\n\nwhat does it learn?`,
      [], // this exploration's sources (v10.7.0): none
      expect.anything(),
      [atari],
      true,
    )
    expect(chips()).toEqual([])
  })

  it('Backspace in an empty bar lets go of the last chip', () => {
    const field = press('@atari', 'Tab', {
      open: true,
      active: { query: 'atari', start: 0, end: 6, whole: true },
      choice: { kind: 'paper', paper: atari },
    })
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(chips()).toEqual([atari.title])
    Object.assign(mentionState, { open: false, active: null, choice: null })
    fireEvent.keyDown(field, { key: 'Backspace' })
    expect(chips()).toEqual([])
  })

  it('on a chosen paper inside a sentence, cuts the @query and keeps the words', () => {
    const field = press('what does @atari', 'Enter', {
      open: true,
      active: { query: 'atari', start: 10, end: 16, whole: false },
      choice: { kind: 'paper', paper: atari },
    })
    expect(onPaperSeed).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('what does ')
    expect(chips()).toEqual([atari.title])
  })

  it('on a chosen thread, attaches it as a chip', () => {
    const field = press('@gen', 'Enter', {
      open: true,
      active: { query: 'gen', start: 0, end: 4, whole: true },
      choice: { kind: 'thread', thread: { id: 't1', title: 'General' } },
    })
    expect(send).not.toHaveBeenCalled()
    expect(field.value).toBe('')
    expect(chips()).toEqual(['General'])
  })

  it('a sent @thread[…] mention goes to the assistant, never the scout', () => {
    press('@thread[General] what else came up?', 'Enter', { open: false })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toBe('@thread[General] what else came up?')
    expect(runSearch).not.toHaveBeenCalled()
  })
})

describe('a draft from the rail (v8.31.0)', () => {
  // The store's chat before any thread opens (`transcript.ts`'s first key).
  const CHAT = FIRST_CHAT_KEY

  it('the General chat takes the Papers ＋ draft, @ typed and ready', async () => {
    requestDraft('@', CHAT)
    render(<Teacher landing />)
    const field = screen.getByRole('textbox', { name: /Ask Nova/ }) as HTMLTextAreaElement
    await waitFor(() => expect(field.value).toBe('@'))
    expect(takeDraft(CHAT)).toBeNull()
  })

  it('a docked assistant leaves it waiting', () => {
    requestDraft('@', CHAT)
    render(<Teacher landing={false} />)
    const field = screen.getByRole('textbox', { name: /Ask Nova/ }) as HTMLTextAreaElement
    expect(field.value).toBe('')
    expect(takeDraft(CHAT)).toBe('@')
  })

  it("a chat opened with its draft skips the bar's entrance (v8.32.1)", async () => {
    requestDraft('@', CHAT)
    const { container } = render(<Teacher landing />)
    // From the first render, so the fade never starts under the open list.
    expect(container.querySelector('.teacher.drafted')).not.toBeNull()
    const field = screen.getByRole('textbox', { name: /Ask Nova/ }) as HTMLTextAreaElement
    await waitFor(() => expect(field.value).toBe('@'))
  })

  it('a chat opened plainly keeps its entrance', () => {
    const { container } = render(<Teacher landing />)
    expect(container.querySelector('.teacher.drafted')).toBeNull()
  })

  it('the General chat being left leaves a draft for the new chat (v8.32.1)', () => {
    render(<Teacher landing />)
    const field = screen.getByRole('textbox', { name: /Ask Nova/ }) as HTMLTextAreaElement
    // The ＋ hands the draft over before the switch: this composer hears it.
    act(() => requestDraft('@', 'new-chat'))
    expect(field.value).toBe('')
    expect(takeDraft('new-chat')).toBe('@')
  })
})

describe('editing a question', () => {
  /** A question the reader typed in the bar (`ChatMsg.typed`). */
  const typed = (text: string, extras: Parameters<typeof turnStarted>[4] = {}) =>
    turnStarted(text, undefined, undefined, false, { typed: true, ...extras })

  /**
   * Open the ✎ on one of the panel's questions and send an edit.
   *
   * @param edited The edited words.
   * @param which Which editable question, in order: the first by default.
   */
  function resend(edited: string, which = 0) {
    render(<Teacher landing />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit question' })[which])
    const field = screen.getByRole('textbox', { name: 'Edit your question' })
    fireEvent.change(field, { target: { value: edited } })
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
  }

  /** The Reader the panel is docked beside, its asks spied. */
  const besideReader = () => {
    const ask = vi.fn(() => async () => {})
    const thread = { id: 'paper', title: 'Attention', data: { provider: 's2' } } as ThreadRecord
    readerView = {
      tool: 'reader',
      tag: paperTag(thread, 'reader'),
      provider: 's2',
      thread,
      available: true,
      ask,
      copy: { hint: '', context: '', tip: '', placeholder: 'Ask about this paper…', className: '' },
    }
    return { ask, tag: paperTag(thread, 'reader') }
  }

  // Every typed question, not only the latest (Patrick, 2026-10-30, as
  // ChatGPT does): editing an early one cuts the chat there, so everything
  // after it goes, and the edited question is asked from that point.
  it('offers it on every typed question, and cuts the chat at the one edited', () => {
    turns = [typed('first questoin'), typed('second question')]
    render(<Teacher landing />)
    expect(screen.getAllByRole('button', { name: 'Edit question' })).toHaveLength(2)
    cleanup()
    resend('first question')
    const cut = turnsDroppedFrom(0, '')
    expect(dispatched).toContainEqual(expect.objectContaining({ type: cut.type, payload: 0 }))
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toBe('first question')
  })

  it('offers it on a question placed before placing kept the typed stamp', () => {
    // Only the bar's typed messages are placed, so `placedFrom` alone says
    // the reader typed it: saves from before 2026-10-30 have nothing else.
    turns = [
      turnStarted('How does DQN compare with SAC?', undefined, undefined, false, {
        placedFrom: 'general',
      }),
    ]
    render(<Teacher landing />)
    expect(screen.getAllByRole('button', { name: 'Edit question' })).toHaveLength(1)
  })

  it('asks the edited question, its attachments kept, and marks it typed again', () => {
    turns = [typed('Attached: @thread[PPO]\n\nhow does it lern?')]
    resend('how does it learn?')
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toBe('Attached: @thread[PPO]\n\nhow does it learn?')
    expect(send.mock.calls[0][4]).toBe(true)
  })

  it('searches again when the question was a direct search', () => {
    turns = [typed('atari reinforcment', { searched: true })]
    resend('atari reinforcement')
    expect(runSearch).toHaveBeenCalledWith('atari reinforcement')
    expect(send).not.toHaveBeenCalled()
  })

  it('offers it on a predetermined message too, and sends the edit as typed', () => {
    // A lecture button's, an Explain's (v9.59.0, Patrick): editable like any
    // question, and the edit is the reader's own words.
    turns = [turnStarted('Give a lecture on this paper')]
    resend('Give a lecture on its related work')
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toBe('Give a lecture on its related work')
    expect(send.mock.calls[0][4]).toBe(true)
  })

  /**
   * A question beside the Reader quoting a highlighted passage, with where
   * the passage sits in the PDF.
   *
   * @param tag The Reader's tag.
   * @returns The turn.
   */
  const quoting = (tag: TurnTag) =>
    turnStarted(
      'About this passage from §3:\n\n“the encoder”\n\nwhat is it?',
      undefined,
      undefined,
      false,
      { tag, places: [{ page: 3, rects: [] }] as never, labels: ['(1)'] },
    )

  it('beside the Reader, keeps a quoted passage’s places while the quote is unchanged', () => {
    const { ask, tag } = besideReader()
    turns = [quoting(tag)]
    render(<Teacher />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const field = screen.getByRole('textbox', { name: 'Edit your question' })
    fireEvent.change(field, {
      target: { value: 'About this passage from §3:\n\n“the encoder”\n\nwhy two of them?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
    expect(ask.mock.calls[0]).toEqual([
      expect.objectContaining({ places: [{ page: 3, rects: [] }], labels: ['(1)'], typed: true }),
    ])
  })

  it('beside the Reader, drops a quoted passage’s places once the quote is edited', () => {
    const { ask, tag } = besideReader()
    turns = [quoting(tag)]
    render(<Teacher />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const field = screen.getByRole('textbox', { name: 'Edit your question' })
    fireEvent.change(field, {
      target: { value: 'About this passage from §3:\n\n“the decoder”\n\nwhat is it?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
    const [request] = ask.mock.calls[0] as unknown as [Record<string, unknown>]
    expect(request.places).toBeUndefined()
    expect(request.labels).toBeUndefined()
  })

  it('offers Chat from current page only on a question asked somewhere else', () => {
    const { tag } = besideReader()
    turns = [typed('what is the encoder?', { tag }), typed('what is attention?')]
    render(<Teacher />)
    const edits = screen.getAllByRole('button', { name: 'Edit question' })
    fireEvent.click(edits[0])
    expect(screen.queryByRole('checkbox', { name: 'Chat from current page' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit question' })[1])
    const toggle = screen.getByRole('checkbox', {
      name: 'Chat from current page',
    }) as HTMLInputElement
    // Off by default: the tag stays unless the reader says otherwise.
    expect(toggle.checked).toBe(false)
    expect((toggle.closest('.chat-edit-here') as HTMLElement).title).toContain(
      'Chat with Nova from the current page.',
    )
  })

  it('with Chat from current page, asks the edit beside the view on screen, its passage left out', () => {
    const { ask } = besideReader()
    // Asked in General, quoting an answer's passage.
    turns = [
      turnStarted(
        'About this passage from Nova’s answer:\n\n“the encoder”\n\nwhat is it?',
        undefined,
        undefined,
        false,
        { places: [{ page: 3, rects: [] }] as never },
      ),
    ]
    render(<Teacher />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chat from current page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
    expect(ask).toHaveBeenCalledTimes(1)
    const [request] = ask.mock.calls[0] as unknown as [Record<string, unknown>]
    expect(request.typed).toBe(true)
    expect(request.places).toBeUndefined()
  })

  it('beside the Reader, asks a typed question again there, typed', () => {
    const { ask, tag } = besideReader()
    turns = [typed('what is the encodr?', { tag })]
    render(<Teacher />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const field = screen.getByRole('textbox', { name: 'Edit your question' })
    fireEvent.change(field, { target: { value: 'what is the encoder?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask.mock.calls[0]).toEqual([
      expect.objectContaining({ question: 'what is the encoder?', typed: true }),
    ])
  })
})

describe('the highlight menu over Nova\u2019s answers (v9.35.0)', () => {
  /**
   * Select a phrase inside the element holding some text, and let go.
   *
   * @param holder The text of the element to select in.
   * @param phrase The words to select.
   */
  function highlight(holder: RegExp, phrase: string) {
    // jsdom lays nothing out; the pill only needs a box to sit by.
    Range.prototype.getBoundingClientRect ??= () => new DOMRect(100, 200, 80, 16)
    const element = screen.getByText(holder)
    const textNode = element.firstChild!
    const start = textNode.textContent!.indexOf(phrase)
    const range = document.createRange()
    range.setStart(textNode, start)
    range.setEnd(textNode, start + phrase.length)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    fireEvent.mouseUp(element)
  }

  beforeEach(() => {
    turns = [
      turnStarted('What does Q-learning do?'),
      tokenAppended('Q-learning bootstraps from its own estimates.'),
    ]
  })

  it('explains a passage of an answer, in the same chat', async () => {
    render(<Teacher onClose={() => {}} />)
    highlight(/bootstraps from/, 'bootstraps')
    const menu = await screen.findByRole('toolbar', { name: 'Highlighted answer text' })
    expect([...menu.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      'Explain',
      'Simplify',
      'Chat',
    ])
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Explain' }))
    expect(send).toHaveBeenCalledWith(
      'Explain this passage from Nova\u2019s answer:\n\n\u201cbootstraps\u201d',
      [], // this exploration's sources (v10.7.0): none
      expect.anything(),
      [],
      false,
    )
    expect(screen.queryByRole('toolbar', { name: 'Highlighted answer text' })).toBeNull()
  })

  it('offers nothing over the reader\u2019s own question', () => {
    render(<Teacher onClose={() => {}} />)
    highlight(/What does Q-learning/, 'Q-learning')
    expect(screen.queryByRole('toolbar', { name: 'Highlighted answer text' })).toBeNull()
  })

  it('attaches a passage to the bar with Chat, and sends it with the question', async () => {
    render(<Teacher onClose={() => {}} />)
    highlight(/bootstraps from/, 'its own estimates')
    fireEvent.mouseDown(await screen.findByRole('button', { name: 'Chat' }))
    const quote = screen.getByRole('group', { name: 'Attached passage' })
    expect(quote.textContent).toContain('\u201cits own estimates\u201d')
    expect(quote.textContent).toContain('From Nova\u2019s answer')
    const field = screen.getByRole('textbox', { name: /Ask Nova/ })
    fireEvent.change(field, { target: { value: 'Why is that a problem?' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(send).toHaveBeenCalledWith(
      'About this passage from Nova\u2019s answer:\n\n\u201cits own estimates\u201d\n\nWhy is that a problem?',
      [], // this exploration's sources (v10.7.0): none
      expect.anything(),
      [],
      false,
    )
    expect(screen.queryByRole('group', { name: 'Attached passage' })).toBeNull()
  })
})

describe('asking from further up the chat (2026-12-31)', () => {
  /** Ask from the bar, then let the question's turn arrive. */
  const askFromBar = (rerender: (ui: ReactElement) => void) => {
    const field = screen.getByRole('textbox', { name: /Ask Nova/ })
    fireEvent.change(field, { target: { value: 'And then?' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(send).toHaveBeenCalled()
    turns = [...turns, turnStarted('And then?'), tokenAppended('This.')]
    rerender(<Teacher onClose={() => {}} />)
  }

  /** The panel over a 1000px conversation in a 200px box, scrolled to `top`. */
  const scrolledTo = (top: number) => {
    turns = [turnStarted('What is this?'), tokenAppended('That.')]
    const view = render(<Teacher onClose={() => {}} />)
    const box = view.container.querySelector('.teacher-scroll') as HTMLElement
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 1000 })
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 200 })
    box.scrollTop = top
    fireEvent.scroll(box)
    return { ...view, box }
  }

  const bubble = () => screen.queryByRole('button', { name: /Go down to/ })

  it('stays where the reader is, and the bubble goes down', async () => {
    const { box, rerender } = scrolledTo(100)
    askFromBar(rerender)
    await waitFor(() => expect(bubble()).toBeTruthy())
    expect(box.scrollTop).toBe(100)
    fireEvent.click(bubble()!)
    expect(box.scrollTop).toBe(1000)
    expect(bubble()).toBeNull()
  })

  it('shows the bubble whenever the reader is up from the bottom', () => {
    const { box } = scrolledTo(800)
    expect(bubble()).toBeNull()
    box.scrollTop = 100
    fireEvent.scroll(box)
    expect(bubble()?.title).toBe('Go down to the end of the chat')
    box.scrollTop = 800
    fireEvent.scroll(box)
    expect(bubble()).toBeNull()
    box.scrollTop = 100
    fireEvent.scroll(box)
    expect(bubble()).toBeTruthy()
  })

  it('still glides for a question a button asked after it', async () => {
    const { box, rerender } = scrolledTo(100)
    askFromBar(rerender)
    await waitFor(() => expect(bubble()).toBeTruthy())
    turns = [...turns, turnStarted('Fix this cell.')]
    rerender(<Teacher onClose={() => {}} />)
    expect(box.scrollTop).toBe(1000)
  })

  it('follows a question asked from the bottom', () => {
    const { box, rerender } = scrolledTo(800)
    askFromBar(rerender)
    expect(box.scrollTop).toBe(1000)
    expect(bubble()).toBeNull()
  })
})

it('shows dots over the bar while Nova answers, and an arrow after', () => {
  const view = render(<ChatBelow open working onDown={() => {}} />)
  expect(view.container.querySelector('.hop-dots')).toBeTruthy()
  view.rerender(<ChatBelow open working={false} onDown={() => {}} />)
  expect(view.container.querySelector('.hop-dots')).toBeNull()
  expect(view.container.querySelector('svg')).toBeTruthy()
})
