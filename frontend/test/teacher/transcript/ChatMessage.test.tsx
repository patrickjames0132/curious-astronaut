// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A chat turn carrying a lecture: its beats, the caret that folds them, the
 * line saying which assistant produced it, and the account a turn gives of
 * itself once the reader has moved to another graph.
 *
 * Two things are pinned hardest. The *correction affordance*, because it is
 * what makes routing by model affordable at all — a misroute has to cost one
 * click, not a wrong answer the reader must notice. And the *graph line*,
 * which is the only thing that can explain a turn whose citations have gone
 * grey: the app degrades correctly across a graph switch but says nothing
 * about why, and this is the half that says why.
 *
 * And since v9.41.0 the chips' blue words lead somewhere: a figure's
 * "source" to where its caption goes, a read's "full text" to the paper.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { store } from '../../../src/store'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../../src/library/sourceRequest'
import type { Beat, ChatMsg, TraceEvent } from '../../../src/api'
import * as api from '../../../src/api'
import ChatMessage from '../../../src/teacher/transcript/ChatMessage'

const BEAT: Beat = { heading: 'Where it started', text: 'The first idea.', node_ids: ['n1'] }
const LATER: Beat = { heading: 'What came next', text: 'The second idea.', node_ids: ['n2'] }

/** The graph stamp a turn carries, naming what it was answered over. */
const GRAPH = { seedId: 'seed-attention', seedTitle: 'Attention Is All You Need', nodes: 14 }

/** One assistant turn; override per test. */
const turn = (overrides: Partial<ChatMsg> = {}): ChatMsg => ({
  role: 'assistant',
  text: '',
  ...overrides,
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('shows Quick response beside the clock before any prose arrives and after completion', () => {
  const { container, rerender } = render(
    <ChatMessage
      message={turn({ quickResponse: true, startedAt: Date.now() })}
      active={false}
      streaming
      working
      onEnlarge={() => {}}
    />,
  )
  const label = screen.getByTitle("Answered from the model's own knowledge.")
  expect(label.textContent).toBe('Quick response')
  expect(label.closest('.chat-lecture-header')?.querySelector('.response-timer')).toBeTruthy()
  expect(container.querySelector('.chat > .response-timer')).toBeNull()
  rerender(
    <ChatMessage
      message={turn({ quickResponse: true, respondedIn: 5000, text: 'Answer.' })}
      active={false}
      streaming={false}
      onEnlarge={() => {}}
    />,
  )
  expect(screen.getByTitle("Answered from the model's own knowledge.")).toBeTruthy()
  expect(screen.getByText('Answer.')).toBeTruthy()
})

it('keeps the question routing line and lecture action beside Quick response context', () => {
  const reroute = vi.fn()
  render(
    <ChatMessage
      message={turn({
        quickResponse: true,
        routedTo: 'answer',
        respondedIn: 5000,
        text: 'Answer.',
      })}
      active={false}
      streaming={false}
      onEnlarge={() => {}}
      onReroute={reroute}
    />,
  )
  expect(screen.getByTitle("Answered from the model's own knowledge.")).toBeTruthy()
  expect(screen.getByText('Answered as a question')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Answer as a lecture instead' }))
  expect(reroute).toHaveBeenCalledOnce()
})

describe('a turn whose answer is a lecture', () => {
  it('keeps lecture metadata beside its timer in a shared header above the beats', () => {
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT], routedTo: 'lecture', respondedIn: 61_000 })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    const header = container.querySelector('.chat-lecture-header')!
    expect(header.contains(screen.getByText('Answered as a lecture'))).toBe(true)
    expect(header.contains(screen.getByTitle('How long this answer took'))).toBe(true)
    expect(header.contains(screen.getByText('The first idea.'))).toBe(false)
    expect(container.querySelector('.chat > .response-timer')).toBeNull()
  })

  it('renders its beats where the prose would be', () => {
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], routedTo: 'lecture' })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Where it started')).toBeTruthy()
    expect(screen.getByText('The first idea.')).toBeTruthy()
  })

  it('keeps a paperless beat in full colour, just not clickable', () => {
    // The synthesis that closes most lectures cites nothing, so it has
    // nothing to light — but dimming it (the old "stale" treatment) made the
    // paragraph that ties the lecture together look disabled.
    const onBeatClick = vi.fn()
    const closing: Beat = { heading: 'Where the pieces meet', text: 'Two rivers.', node_ids: [] }
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT, closing], routedTo: 'lecture' })}
        active={false}
        streaming={false}
        onBeatClick={onBeatClick}
        onEnlarge={() => {}}
      />,
    )
    const cards = container.querySelectorAll('.beat')
    expect(cards[0].classList.contains('paperless')).toBe(false)
    expect(cards[1].classList.contains('paperless')).toBe(true)
    expect(container.querySelector('.beat.stale')).toBeNull()
    fireEvent.click(screen.getByText('Two rivers.'))
    expect(onBeatClick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('The first idea.'))
    expect(onBeatClick).toHaveBeenCalledTimes(1)
  })

  it('shows no thinking dots once beats are arriving', () => {
    // The turn's `text` stays empty for a lecture, which is exactly the
    // condition the placeholder dots key off — so beats have to suppress them
    // or every lecture streams under a "Thinking" line that never resolves.
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT] })}
        active={false}
        streaming
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.hop-dots')).toBeNull()
  })

  it('still shows the dots before the first beat lands', () => {
    const { container } = render(
      <ChatMessage message={turn()} active={false} streaming onEnlarge={() => {}} />,
    )
    expect(container.querySelector('.hop-dots')).toBeTruthy()
  })

  it('lights a clicked beat without also re-lighting the whole answer', () => {
    // Both handlers hang off nested elements. A beat click that bubbled would
    // light the beat and then immediately replace its highlight with the
    // turn's own cited set.
    const onBeatClick = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], cited: ['n1'] })}
        active={false}
        streaming={false}
        onActivate={onActivate}
        onBeatClick={onBeatClick}
        onEnlarge={() => {}}
      />,
    )
    fireEvent.click(screen.getByText('Where it started'))
    expect(onBeatClick).toHaveBeenCalledWith(0, BEAT)
    expect(onActivate).not.toHaveBeenCalled()
  })
})

describe("a lecture turn's caret", () => {
  it('names how many beats it holds', () => {
    render(
      <ChatMessage
        message={turn({ beats: [BEAT, LATER] })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: /2 beats/ })).toBeTruthy()
  })

  it('hides the beats when folded, without unmounting them', () => {
    // `hidden` rather than unmounted so a folded lecture keeps its figures
    // loaded — unfolding is instant instead of a flash of re-fetched images.
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT] })}
        active={false}
        streaming={false}
        beatsOpen={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.beats-toggle')?.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('Where it started')).toBeTruthy()
    expect((container.querySelector('.chat-beats > div[hidden]') as HTMLElement)?.hidden).toBe(true)
  })

  it('shows them open by default, so a caller that forgets cannot hide a lecture', () => {
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT] })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.beats-toggle')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('folds without re-lighting the answer underneath', () => {
    const onToggleBeats = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], cited: ['n1'] })}
        active={false}
        streaming={false}
        onActivate={onActivate}
        onToggleBeats={onToggleBeats}
        onEnlarge={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /1 beat/ }))
    expect(onToggleBeats).toHaveBeenCalledOnce()
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('gives a lecture its own grounding line, since it has no provenance', () => {
    // The backend's provenance counts tool calls and a lecture makes none, so
    // a lecture turn used to carry no footer at all. What it covered is the
    // honest equivalent of what an answer cited.
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText(/narrated 14 papers/)).toBeTruthy()
  })
})

describe('the graph a turn came from', () => {
  it('does not offer to replace the canvas under a historical turn', () => {
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByText(/From the “Attention Is All You Need” graph/)).toBeNull()
  })

  it('says nothing while that graph is the one on screen', () => {
    // The reader is looking at it. A line repeating the title under every turn
    // would be noise; what earns the line is the discrimination.
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT], graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.chat-graph')).toBeNull()
  })

  it('says nothing graph-free, where there is nothing to differ from', () => {
    const { container } = render(
      <ChatMessage
        message={turn({ text: 'From your library.', graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.chat-graph')).toBeNull()
  })

  it('says nothing on a turn saved before the stamp existed', () => {
    const { container } = render(
      <ChatMessage
        message={turn({ beats: [BEAT] })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.chat-graph')).toBeNull()
  })

  it('omits the retired graph-switch control on researcher answers too', () => {
    render(
      <ChatMessage
        message={turn({ text: 'Because [1].', cited: ['n1'], graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByText(/From the “Attention Is All You Need” graph/)).toBeNull()
  })
})

describe('the scope line', () => {
  it('says what a turn was scoped to, unless that was simply what was on screen', () => {
    const { unmount } = render(
      <ChatMessage
        message={turn({
          text: 'Entropy is area.',
          scope: {
            source: 'message',
            kind: 'references',
            years: { from: 2010, to: 2019 },
            nodes: 12,
          },
        })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Scoped to the references, 2010–2019 · 12 papers')).toBeTruthy()
    unmount()
    render(
      <ChatMessage
        message={turn({ text: 'Entropy is area.', scope: { source: 'visible', nodes: 40 } })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByText(/Scoped to/)).toBeNull()
  })
})

describe('the route line', () => {
  it('names the assistant that answered and offers the other one', () => {
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], routedTo: 'lecture' })}
        active={false}
        streaming={false}
        onReroute={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Answered as a lecture')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Answer as a question instead' })).toBeTruthy()
  })

  it('offers the lecturer on a turn the router sent to the researcher', () => {
    render(
      <ChatMessage
        message={turn({ text: 'Attention weights tokens.', routedTo: 'answer' })}
        active={false}
        streaming={false}
        onReroute={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Answered as a question')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Answer as a lecture instead' })).toBeTruthy()
  })

  it('says it in the present while the answer is still being written', () => {
    // Offered the moment the route is known (Patrick, 2026-12-17): nothing
    // has been answered yet, and a click stops this one.
    render(
      <ChatMessage
        message={turn({ text: 'Attention we', routedTo: 'answer', unfinished: true })}
        active={false}
        streaming
        onReroute={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Answering as a question')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Answer as a lecture instead' }).title).toBe(
      'Stop, and ask for a lecture on this instead',
    )
  })

  it('says nothing on a turn no model routed', () => {
    // The Lecture button, a correction the reader already made, every turn
    // saved before v7.20.0. There was no decision, so there is nothing to
    // account for or undo.
    const { container } = render(
      <ChatMessage
        message={turn({ text: 'An answer.' })}
        active={false}
        streaming={false}
        onReroute={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.chat-routed')).toBeNull()
  })

  it('still accounts for the route when the offer is withheld', () => {
    // `onReroute` is undefined while another turn is streaming: the reader
    // cannot act yet, but the turn must still say what happened to it.
    render(
      <ChatMessage
        message={turn({ beats: [BEAT], routedTo: 'lecture' })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText('Answered as a lecture')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer as a question instead' })).toBeNull()
  })

  it('corrects the route without re-lighting the answer underneath', () => {
    const onReroute = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ text: 'An answer.', routedTo: 'answer', cited: ['n1'] })}
        active={false}
        streaming={false}
        onActivate={onActivate}
        onReroute={onReroute}
        onEnlarge={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Answer as a lecture instead' }))
    expect(onReroute).toHaveBeenCalledOnce()
    expect(onActivate).not.toHaveBeenCalled()
  })
})

describe('⚡ Quick response on a working answer', () => {
  const TRACE: TraceEvent = { action: 'search', ok: true, pending: true, query: 'q' } as TraceEvent

  it('rides the trace header while the agent searches, and asks on click', () => {
    const onQuick = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ trace: [TRACE] })}
        active={false}
        streaming
        working
        onActivate={onActivate}
        onQuick={onQuick}
        onEnlarge={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Quick response' }))
    expect(onQuick).toHaveBeenCalledOnce()
    // Not also a click on the bubble, which re-lights its papers.
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('goes once the prose has begun, or the run has ended', () => {
    const { rerender } = render(
      <ChatMessage
        message={turn({ trace: [TRACE], text: 'Answering…' })}
        active={false}
        streaming
        working
        onQuick={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Quick response' })).toBeNull()
    rerender(
      <ChatMessage
        message={turn({ trace: [TRACE] })}
        active={false}
        streaming={false}
        working={false}
        onQuick={() => {}}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Quick response' })).toBeNull()
  })
})

describe('the paper-search chip', () => {
  /** A turn whose trace holds one paper search, rendered mid-run so it is open. */
  const searching = (trace: TraceEvent) =>
    render(
      <ChatMessage
        message={turn({ trace: [trace] })}
        active={false}
        streaming={false}
        working={true}
        onEnlarge={() => {}}
      />,
    )

  it('names the corpus while the search runs, and again once it has', () => {
    // The name is off the event, not the dropdown: a turn saved under one
    // provider and replayed under the other still says where it looked.
    const { unmount } = searching({
      action: 'search',
      ok: true,
      pending: true,
      query: 'diffusion',
      provider: 'openalex',
    })
    expect(screen.getByText(/^🔎 Searching OpenAlex for/)).toBeTruthy()
    unmount()
    searching({ action: 'search', ok: true, query: 'diffusion', provider: 's2', found: 3 })
    expect(screen.getByText(/^🔎 Searched Semantic Scholar for/)).toBeTruthy()
  })

  it('reads as it always did on a turn saved before the corpus was recorded', () => {
    searching({ action: 'search', ok: true, query: 'diffusion', found: 3 })
    expect(screen.getByText(/^🔎 Searched\s*$/)).toBeTruthy()
  })
})

describe('a question with @ attachments (v8.29.0)', () => {
  it('shows its Attached: line as chips and only the reader’s own words as text', () => {
    const onThreadOpen = vi.fn()
    const message: ChatMsg = {
      role: 'user',
      text: 'Attached: @Playing Atari · @thread[PPO › Knowledge Graph]\n\nhow do they differ?',
      borrowedThreads: [{ id: 't9', title: 'PPO › Knowledge Graph' }],
    }
    const { container } = render(<ChatMessage message={message} onThreadOpen={onThreadOpen} />)
    const titles = Array.from(container.querySelectorAll('.attached-chip')).map((chip) =>
      chip.getAttribute('title'),
    )
    expect(titles).toEqual(['Playing Atari', 'PPO › Knowledge Graph'])
    expect(container.textContent).toContain('how do they differ?')
    expect(container.textContent).not.toContain('Attached:')
    // The chat chip opens that chat, and the older "Context from" line steps aside.
    expect(container.querySelector('.chat-borrowed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /PPO › Knowledge Graph/ }))
    expect(onThreadOpen).toHaveBeenCalledWith({ id: 't9', title: 'PPO › Knowledge Graph' })
  })
})

describe('a question’s tag (v9.0.0)', () => {
  it('says where it was asked, and goes there without lighting the bubble', () => {
    const onTagOpen = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={{ role: 'user', text: 'What is attention?' }}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
        onActivate={onActivate}
        tagLabel="Attention › Reader"
        onTagOpen={onTagOpen}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Attention › Reader' }))
    expect(onTagOpen).toHaveBeenCalledOnce()
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('is plain text when there is nowhere to go, and absent without a label', () => {
    const { container, rerender } = render(
      <ChatMessage
        message={{ role: 'user', text: 'q' }}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
        tagLabel="Gone › Citation Graph"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Gone › Citation Graph' })).toBeNull()
    // The title gives way to a narrow bubble before the tool does.
    expect(screen.getByTitle('Gone › Citation Graph').textContent).toBe('Gone › Citation Graph')
    expect(container.querySelector('.chat-tag-tool')?.textContent).toBe(' › Citation Graph')
    rerender(
      <ChatMessage
        message={{ role: 'user', text: 'q' }}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(container.querySelector('.chat-tag')).toBeNull()
  })
})

describe('editing a question', () => {
  /** A user turn rendered editable, its edits spied. */
  const renderQuestion = (text: string, onEdit = vi.fn()) => {
    render(
      <ChatMessage
        message={{ role: 'user', text }}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
        onEdit={onEdit}
      />,
    )
    return onEdit
  }

  it('offers no ✎ on a question it was not handed onEdit for', () => {
    render(
      <ChatMessage
        message={{ role: 'user', text: 'older question' }}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Edit question' })).toBeNull()
  })

  it('opens the words alone, spellchecked, and Enter resends the edit', () => {
    const onEdit = renderQuestion('Attached: @thread[PPO]\n\nwhat is attenton?')
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const field = screen.getByRole('textbox', { name: 'Edit your question' }) as HTMLTextAreaElement
    expect(field.value).toBe('what is attenton?')
    expect(field.getAttribute('spellcheck')).toBe('true')
    fireEvent.change(field, { target: { value: 'what is attention?' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onEdit).toHaveBeenCalledWith('what is attention?', false)
    expect(screen.queryByRole('textbox', { name: 'Edit your question' })).toBeNull()
  })

  it('Esc puts the question back untouched, and an empty edit cannot be sent', () => {
    const onEdit = renderQuestion('what is attenton?')
    fireEvent.click(screen.getByRole('button', { name: 'Edit question' }))
    const field = screen.getByRole('textbox', { name: 'Edit your question' })
    fireEvent.change(field, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Resend' })).toHaveProperty('disabled', true)
    fireEvent.keyDown(field, { key: 'Enter' })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(onEdit).not.toHaveBeenCalled()
    expect(screen.getByText('what is attenton?')).toBeTruthy()
  })
})

describe('the items behind a count (v9.33.0)', () => {
  const PAPER = { node_id: 'p7', idx: 7, title: 'Suppressing quantum errors', year: 2023 }
  const PAGE = { title: 'Meet Willow', url: 'https://www.blog.test/willow' }
  const SEARCH: TraceEvent = {
    action: 'search',
    ok: true,
    query: 'surface codes',
    found: 1,
    papers: [PAPER],
  }
  const WEB: TraceEvent = {
    action: 'search_web',
    ok: true,
    need: 'willow',
    found: 1,
    pages: [PAGE],
  }
  const PROVENANCE = {
    kind: 'answered' as const,
    had_library: false,
    searches: 0,
    passages: 0,
    paper_searches: 1,
    web_searches: 1,
    web_pages: 1,
    cited_sources: 0,
    cited_papers: 1,
    papers: [PAPER],
    pages: [PAGE],
  }

  it('folds a chip’s count open to its papers, and a click spotlights one', () => {
    const onRefClick = vi.fn()
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ text: 'Answer.', trace: [SEARCH, WEB], graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
        onRefClick={onRefClick}
        onActivate={onActivate}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /\d+ steps?/ }))
    const toggle = screen.getByRole('button', { name: /1 new/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByTitle('Open Suppressing quantum errors'))
    expect(onRefClick).toHaveBeenCalledWith('p7')
    // Neither the toggle nor the item re-lights the whole answer.
    expect(onActivate).not.toHaveBeenCalled()
    // A web page links out, named by its host.
    fireEvent.click(screen.getByRole('button', { name: /1 page/ }))
    const link = screen.getByTitle(PAGE.url)
    expect(link.getAttribute('href')).toBe(PAGE.url)
    expect(link.textContent).toContain('blog.test')
  })

  it('seeds a thread on a paper from a turn asked without a graph', () => {
    const onPaperSeed = vi.fn()
    render(
      <ChatMessage
        message={turn({ text: 'Answer.', trace: [{ ...SEARCH, provider: 'openalex' }] })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
        onRefClick={() => {}}
        onPaperSeed={onPaperSeed}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /\d+ steps?/ }))
    fireEvent.click(screen.getByRole('button', { name: /1 new/ }))
    fireEvent.click(screen.getByTitle('Open Suppressing quantum errors'))
    expect(onPaperSeed).toHaveBeenCalledWith('p7', 'openalex')
  })

  it('folds the grounding line open to what it counted, under headings', () => {
    render(
      <ChatMessage
        message={turn({ text: 'Answer.', provenance: PROVENANCE, graph: GRAPH })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    const toggle = screen.getByRole('button', { name: /grounded in 1 paper \+ 1 web page/ })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Papers')).toBeTruthy()
    expect(screen.getByText('Web')).toBeTruthy()
  })

  it('leaves an older save’s counts as plain text', () => {
    const { papers: _papers, pages: _pages, ...counts } = PROVENANCE
    render(
      <ChatMessage
        message={turn({
          text: 'Answer.',
          provenance: counts,
          trace: [{ ...SEARCH, papers: undefined }],
        })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />,
    )
    expect(document.querySelector('.found-toggle')).toBeNull()
    expect(screen.getByText(/grounded in 1 paper/)).toBeTruthy()
  })
})

describe('a cell Nova ran (Skylab stage 5)', () => {
  const run = (overrides: Partial<TraceEvent> = {}): TraceEvent => ({
    action: 'run',
    ok: true,
    file: 'RL/Atari/dqn.ipynb',
    cell: 7,
    ...overrides,
  })

  it('names the cell and the notebook, running and then ran or raised', () => {
    const { rerender } = render(
      <ChatMessage
        message={turn({ trace: [run({ pending: true })] })}
        active={false}
        streaming
        working
        onEnlarge={() => {}}
      />,
    )
    expect(screen.getByText(/Running/).textContent).toContain('Running cell 7 of dqn.ipynb')
    // Nothing to open until it has run.
    expect(screen.queryByTitle('Open dqn.ipynb at cell 7')).toBeNull()
    rerender(
      <ChatMessage
        message={turn({ trace: [run({ failed: true })] })}
        active={false}
        streaming
        working
        onEnlarge={() => {}}
      />,
    )
    // Only the outcome, in the counts' blue, is the link.
    const link = screen.getByRole('button', { name: 'error' })
    expect(link.title).toBe('Open dqn.ipynb at cell 7')
    const chip = link.closest('.trace-line')
    expect(chip?.textContent).toContain('Ran cell 7 of dqn.ipynb')
    expect(chip?.classList.contains('fail')).toBe(true)
  })

  it('opens the notebook at that cell when clicked, without re-lighting the answer', () => {
    const asked = vi.fn()
    window.addEventListener('curious-astronaut:skylab-open', asked)
    const onActivate = vi.fn()
    render(
      <ChatMessage
        message={turn({ trace: [run()] })}
        active={false}
        streaming
        working
        onActivate={onActivate}
        onEnlarge={() => {}}
      />,
    )
    fireEvent.click(screen.getByTitle('Open dqn.ipynb at cell 7'))
    window.removeEventListener('curious-astronaut:skylab-open', asked)
    expect((asked.mock.calls[0][0] as CustomEvent<string>).detail).toBe('RL/Atari/dqn.ipynb')
    expect(onActivate).not.toHaveBeenCalled()
  })
})

it('shows a cell Nova wrote or added, its blue word opening the notebook there', () => {
  const asked = vi.fn()
  window.addEventListener('curious-astronaut:skylab-open', asked)
  render(
    <ChatMessage
      message={turn({
        trace: [
          { action: 'edit', ok: true, file: 'RL/dqn.ipynb', cell: 3, operation: 'write' },
          { action: 'edit', ok: true, file: 'RL/dqn.ipynb', cell: 4, operation: 'insert' },
        ],
      })}
      active={false}
      streaming
      working
      onEnlarge={() => {}}
    />,
  )
  expect(screen.getByText(/Edited/).textContent).toContain('Edited cell 3 of dqn.ipynb')
  expect(screen.getByText(/Added/).textContent).toContain('Added cell 4 of dqn.ipynb')
  fireEvent.click(screen.getByRole('button', { name: 'new' }))
  window.removeEventListener('curious-astronaut:skylab-open', asked)
  expect((asked.mock.calls[0][0] as CustomEvent<string>).detail).toBe('RL/dqn.ipynb')
  expect(screen.getByRole('button', { name: 'updated' }).title).toBe('Open dqn.ipynb at cell 3')
})

it('leads a figure chip’s “source” to the figure’s own place (v9.41.0)', async () => {
  vi.spyOn(api, 'fetchPaperDetail').mockRejectedValue(new Error('offline'))
  vi.spyOn(window, 'open').mockReturnValue(null)
  const opened = vi.fn()
  const listener = (event: Event) => opened((event as CustomEvent<SourceOpen>).detail)
  window.addEventListener(SOURCE_OPEN_EVENT, listener)
  render(
    <Provider store={store}>
      <ChatMessage
        message={turn({
          text: 'Answer.',
          trace: [
            {
              action: 'figure',
              ok: true,
              index: null,
              title: 'My Textbook',
              figure: 2,
              label: 'Figure 1.1',
            },
            { action: 'figure', ok: true, index: 3, title: 'DQN', figure: 1, label: 'Figure 1' },
          ],
          figures: [
            {
              image: '/api/sources/src1/figure/1',
              caption: 'Backprop.',
              title: 'My Textbook',
              figure: 2,
              label: 'Figure 1.1',
              link: '/api/sources/src1/pdf#page=12',
            },
            {
              image: '/proxy',
              caption: 'Atari.',
              title: 'DQN',
              index: 3,
              figure: 1,
              label: 'Figure 1',
              link: 'https://arxiv.org/abs/1312.5602',
              paper: 'p3',
            },
          ],
        })}
        active={false}
        streaming={false}
        onEnlarge={() => {}}
      />
    </Provider>,
  )
  fireEvent.click(screen.getByRole('button', { name: /\d+ steps?/ }))
  const [library, paper] = screen.getAllByRole('link', { name: 'source' })
  fireEvent.click(library)
  window.removeEventListener(SOURCE_OPEN_EVENT, listener)
  expect(opened).toHaveBeenCalledWith({ sourceId: 'src1', page: 12 })
  // No thread reads the paper in this exploration: since v9.68.0 it opens
  // one of its own; here the paper can't be had, so its arXiv page opens.
  expect(fireEvent.click(paper)).toBe(false)
  await waitFor(() =>
    expect(window.open).toHaveBeenCalledWith(
      'https://arxiv.org/abs/1312.5602',
      '_blank',
      'noreferrer',
    ),
  )
})

it('opens a read chip’s paper in its Reader for “full text”, on its cards for “summary” (v9.91.0)', () => {
  const onPaperRead = vi.fn()
  render(
    <ChatMessage
      message={turn({
        text: 'Answer.',
        trace: [
          { action: 'read', ok: true, index: 1, title: 'DQN', detail: 'full', paper: 'p1' },
          {
            action: 'read',
            ok: true,
            index: 2,
            title: 'PPO',
            detail: 'summary',
            paper: 'p2',
            url: 'https://example.org/ppo',
          },
        ],
      })}
      active={false}
      streaming={false}
      provider="openalex"
      onEnlarge={() => {}}
      onPaperSeed={vi.fn()}
      onPaperRead={onPaperRead}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /\d+ steps?/ }))
  const full = screen.getByRole('button', { name: 'full text' })
  expect(full.getAttribute('title')).toBe('Open DQN in its Reader')
  fireEvent.click(full)
  fireEvent.click(screen.getByRole('button', { name: 'summary' }))
  expect(onPaperRead.mock.calls).toEqual([
    ['p1', 'reader', 'openalex', undefined, 'DQN'],
    ['p2', 'cards', 'openalex', 'https://example.org/ppo', 'PPO'],
  ])
})

it('opens the paper from a read chip’s “full text”, and leaves an old one plain (v9.41.0)', () => {
  const onPaperSeed = vi.fn()
  render(
    <ChatMessage
      message={turn({
        text: 'Answer.',
        trace: [
          { action: 'read', ok: true, index: 2, title: 'DQN', detail: 'full', paper: 'p3' },
          { action: 'read', ok: true, index: 4, title: 'Old', detail: 'summary' },
        ],
      })}
      active={false}
      streaming={false}
      onEnlarge={() => {}}
      onPaperSeed={onPaperSeed}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /\d+ steps?/ }))
  fireEvent.click(screen.getByRole('button', { name: 'full text' }))
  expect(onPaperSeed).toHaveBeenCalledWith('p3', undefined)
  expect(screen.queryByRole('button', { name: 'summary' })).toBeNull()
})

describe('Continue in Skylab (the hand-off, 2026-12-27)', () => {
  const offered = turn({
    text: 'I’ll build the loss there.',
    skylabOffer: { notebook: 'old/dqn-loss.ipynb', task: 'Implement the loss.', existing: true },
  })

  it('offers the notebook by name once the answer is done, and clicks through', () => {
    const go = vi.fn()
    const { rerender } = render(
      <Provider store={store}>
        <ChatMessage
          message={offered}
          active={false}
          streaming
          working
          onEnlarge={() => {}}
          onContinueInSkylab={go}
        />
      </Provider>,
    )
    expect(screen.queryByText('Continue in Skylab:')).toBeNull()
    rerender(
      <Provider store={store}>
        <ChatMessage
          message={offered}
          active={false}
          streaming={false}
          onEnlarge={() => {}}
          onContinueInSkylab={go}
        />
      </Provider>,
    )
    const button = screen.getByRole('button', { name: /Continue in Skylab: dqn-loss/ })
    expect(button.getAttribute('title')).toContain('Open old/dqn-loss.ipynb in Skylab')
    fireEvent.click(button)
    expect(go).toHaveBeenCalledOnce()
  })

  it('offers nothing where there is nowhere to go (Skylab itself)', () => {
    render(
      <Provider store={store}>
        <ChatMessage message={offered} active={false} streaming={false} onEnlarge={() => {}} />
      </Provider>,
    )
    expect(screen.queryByText('Continue in Skylab:')).toBeNull()
  })
})
