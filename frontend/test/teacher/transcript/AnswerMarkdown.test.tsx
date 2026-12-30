// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * AnswerMarkdown's clickable `[n]` citations, end to end (render → resolve →
 * click). The focus is the combined-marker case (`[14, 29]`): it must render
 * one chip per index, each resolving to its own paper and spotlighting it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import AnswerMarkdown from '../../../src/teacher/transcript/AnswerMarkdown'
import { PaperRefContext } from '../../../src/teacher/transcript/paperRefContext'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../../src/library/sourceRequest'

// Test globals are off, so RTL's auto-cleanup isn't registered — unmount
// between cases so one test's chips don't leak into the next.
afterEach(cleanup)

describe('AnswerMarkdown citations', () => {
  it('makes each index of a combined [14, 29] marker its own clickable chip', () => {
    const onRefClick = vi.fn()
    render(
      <AnswerMarkdown
        text="Both [14, 29] agree."
        graphRefs={{ '14': 'node-fourteen', '29': 'node-twentynine' }}
        onRefClick={onRefClick}
      />,
    )
    // Two separate chips, one per index.
    const chip14 = screen.getByRole('button', { name: '[14]' })
    const chip29 = screen.getByRole('button', { name: '[29]' })

    chip14.click()
    chip29.click()
    expect(onRefClick).toHaveBeenNthCalledWith(1, 'node-fourteen')
    expect(onRefClick).toHaveBeenNthCalledWith(2, 'node-twentynine')
  })

  it('renders an unresolved marker as inert text, not a chip', () => {
    const onRefClick = vi.fn()
    render(<AnswerMarkdown text="See [9] though." graphRefs={{}} onRefClick={onRefClick} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText(/\[9\]/)).toBeTruthy()
  })
})

describe('AnswerMarkdown library citations', () => {
  const SOURCE_REFS = {
    '2': { source_id: 'src-rl', title: 'Reinforcement Learning: An Introduction' },
  }

  it('renders [S2, p.460] as the source title and page', () => {
    render(<AnswerMarkdown text="Defined recursively [S2, p.460]." sourceRefs={SOURCE_REFS} />)
    // The wire format never reaches the reader — the resolved title does.
    expect(screen.getByText('(Reinforcement Learning: An Introduction, p.460)')).toBeTruthy()
    expect(screen.queryByText(/\[S2/)).toBeNull()
  })

  it('drops the page half for a page-less source', () => {
    render(<AnswerMarkdown text="A note [S2]." sourceRefs={SOURCE_REFS} />)
    expect(screen.getByText('(Reinforcement Learning: An Introduction)')).toBeTruthy()
  })

  it('degrades an unresolved marker to its raw text', () => {
    // A hallucinated index, or a saved session from before the map existed.
    render(<AnswerMarkdown text="See [S9, p.1] though." sourceRefs={SOURCE_REFS} />)
    expect(screen.getByText(/\[S9, p\.1\]/)).toBeTruthy()
  })

  it('renders paper and library citations side by side', () => {
    const onRefClick = vi.fn()
    render(
      <AnswerMarkdown
        text="Both [14] and [S2, p.460] agree."
        graphRefs={{ '14': 'node-fourteen' }}
        sourceRefs={SOURCE_REFS}
        onRefClick={onRefClick}
      />,
    )
    screen.getByRole('button', { name: '[14]' }).click()
    expect(onRefClick).toHaveBeenCalledWith('node-fourteen')
    expect(screen.getByText('(Reinforcement Learning: An Introduction, p.460)')).toBeTruthy()
  })

  it('links a source with a stored PDF to that page, in a new tab', () => {
    const withPdf = { '2': { ...SOURCE_REFS['2'], pdf: true } }
    render(<AnswerMarkdown text="Defined recursively [S2, p.460]." sourceRefs={withPdf} />)
    const link = screen.getByRole('link', {
      name: '(Reinforcement Learning: An Introduction, p.460)',
    })
    expect(link.getAttribute('href')).toBe('/api/sources/src-rl/pdf#page=460')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('opens a cited PDF in the library’s viewer at the page; ⌘-click keeps the tab (v9.31.0)', () => {
    const withPdf = { '2': { ...SOURCE_REFS['2'], pdf: true } }
    render(<AnswerMarkdown text="Defined recursively [S2, p.460]." sourceRefs={withPdf} />)
    const opened = vi.fn()
    window.addEventListener(SOURCE_OPEN_EVENT, opened)
    const link = screen.getByRole('link')
    expect(fireEvent.click(link)).toBe(false) // the tab isn't opened
    expect((opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail).toEqual({
      sourceId: 'src-rl',
      page: 460,
      title: 'Reinforcement Learning: An Introduction',
    })
    expect(fireEvent.click(link, { metaKey: true })).toBe(true)
    window.removeEventListener(SOURCE_OPEN_EVENT, opened)
    expect(opened).toHaveBeenCalledTimes(1)
  })

  it('lights the turn’s passages from the cited page when it opens the viewer (v9.61.0)', () => {
    const withPdf = { '2': { ...SOURCE_REFS['2'], pdf: true } }
    const passages = {
      '2': [
        { page: 459, text: 'Not this page.' },
        { page: 460, text: 'The Bellman equation.' },
        { page: 460, text: 'Its optimality form.' },
      ],
    }
    render(
      <AnswerMarkdown
        text="Defined recursively [S2, p.460]."
        sourceRefs={withPdf}
        sourcePassages={passages}
      />,
    )
    const opened = vi.fn()
    window.addEventListener(SOURCE_OPEN_EVENT, opened)
    fireEvent.click(screen.getByRole('link'))
    window.removeEventListener(SOURCE_OPEN_EVENT, opened)
    expect((opened.mock.calls[0][0] as CustomEvent<SourceOpen>).detail).toEqual({
      sourceId: 'src-rl',
      page: 460,
      passages: ['The Bellman equation.', 'Its optimality form.'],
      title: 'Reinforcement Learning: An Introduction',
    })
  })

  it('links a page-less citation to the start of the PDF', () => {
    const withPdf = { '2': { ...SOURCE_REFS['2'], pdf: true } }
    render(<AnswerMarkdown text="A note [S2]." sourceRefs={withPdf} />)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/api/sources/src-rl/pdf')
  })

  it('links a URL source to its web page, in a new tab', () => {
    const page = { '2': { ...SOURCE_REFS['2'], url: 'https://example.org/rl' } }
    render(<AnswerMarkdown text="A note [S2]." sourceRefs={page} />)
    const link = screen.getByRole('link', { name: '(Reinforcement Learning: An Introduction)' })
    expect(link.getAttribute('href')).toBe('https://example.org/rl')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer')
  })

  it('leaves a source with no stored PDF and no web page as plain text', () => {
    // An old upload, or a save from before the flags: nothing to open.
    render(<AnswerMarkdown text="Defined recursively [S2, p.460]." sourceRefs={SOURCE_REFS} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('AnswerMarkdown paper citations with no graph', () => {
  const PAPER_REFS = {
    '1': {
      node_id: 'node-atari',
      title: 'Playing Atari with Deep RL',
      url: 'https://example.org/atari',
      provider: 's2' as const,
    },
  }

  it('renders [n] as a linked title when there is no graph to resolve it', () => {
    // The graph-free case: `graphRefs` is empty because the frontend never held a
    // numbered list, so without this the marker is dead text.
    render(<AnswerMarkdown text="As shown in [1]." paperRefs={PAPER_REFS} />)
    const link = screen.getByRole('link', { name: '(Playing Atari with Deep RL)' })
    expect(link.getAttribute('href')).toBe('https://example.org/atari')
    expect(screen.queryByText(/\[1\]/)).toBeNull()
  })

  it('prefers the graph chip when a graph IS open', () => {
    const onRefClick = vi.fn()
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        graphRefs={{ '1': 'node-atari' }}
        paperRefs={PAPER_REFS}
        onRefClick={onRefClick}
      />,
    )
    // Clicking spotlights the node rather than navigating away.
    screen.getByRole('button', { name: '[1]' }).click()
    expect(onRefClick).toHaveBeenCalledWith('node-atari')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('renders a title with no link when the paper has no URL', () => {
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        paperRefs={{ '1': { node_id: 'n', title: 'Untraceable Paper', url: '' } }}
      />,
    )
    expect(screen.getByText('(Untraceable Paper)')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('maps the paper on click when seeding is available', () => {
    // The headline behaviour: in graph-free mode the chip builds that paper's
    // graph rather than making a trip to Semantic Scholar.
    const onPaperSeed = vi.fn()
    render(
      <AnswerMarkdown text="As shown in [1]." paperRefs={PAPER_REFS} onPaperSeed={onPaperSeed} />,
    )
    screen.getByRole('button', { name: '[1]' }).click()
    expect(onPaperSeed).toHaveBeenCalledWith('node-atari', 's2')
  })

  it('seeds under the backend that minted the id, and says so first', () => {
    // Switching the dropdown mid-conversation leaves live chips holding ids
    // the new backend never issued. Building under the ref's own provider is
    // what keeps the click working — the workspace follows it there, so the
    // tooltip warns before the click rather than after.
    const onPaperSeed = vi.fn()
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        paperRefs={PAPER_REFS}
        onPaperSeed={onPaperSeed}
        provider="openalex"
      />,
    )
    const chip = screen.getByRole('button', { name: '[1]' })
    expect(chip.getAttribute('title')).toContain('Semantic Scholar')
    chip.click()
    expect(onPaperSeed).toHaveBeenCalledWith('node-atari', 's2')
  })

  it('says nothing about the backend when the citation is from this one', () => {
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        paperRefs={PAPER_REFS}
        onPaperSeed={vi.fn()}
        provider="s2"
      />,
    )
    expect(screen.getByRole('button', { name: '[1]' }).getAttribute('title')).not.toContain(
      'switching',
    )
  })

  it('keeps the marker compact and puts the title in the tooltip', () => {
    // A full title inline derailed the sentence — twice over when two papers
    // back one claim. The prose keeps its `[n]`; the title is on hover.
    render(<AnswerMarkdown text="As shown in [1]." paperRefs={PAPER_REFS} onPaperSeed={vi.fn()} />)
    const chip = screen.getByRole('button', { name: '[1]' })
    expect(chip.getAttribute('title')).toContain('Playing Atari with Deep RL')
    expect(screen.queryByText(/Playing Atari with Deep RL/)).toBeNull()
  })

  it('routes graph-paper citations to their highlight callback', () => {
    // Reachable only because a chat-seeded jump carries the conversation
    // across a graph change: the marker resolved when it was written, but
    // clicking would now highlight nothing.
    const onRefClick = vi.fn()
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        graphRefs={{ '1': 'node-atari' }}
        onRefClick={onRefClick}
      />,
    )
    fireEvent.click(screen.getByRole('button'))
    expect(onRefClick).toHaveBeenCalledWith('node-atari')
    expect(screen.getByText(/\[1\]/)).toBeTruthy()
  })

  it('keeps the chip live when the paper IS on the graph on screen', () => {
    const onRefClick = vi.fn()
    render(
      <AnswerMarkdown
        text="As shown in [1]."
        graphRefs={{ '1': 'node-atari' }}
        onRefClick={onRefClick}
      />,
    )
    screen.getByRole('button', { name: '[1]' }).click()
    expect(onRefClick).toHaveBeenCalledWith('node-atari')
  })

  it('distinguishes graph-opening and spotlight glyphs', () => {
    // The two chips do different things — one highlights, one rebuilds the
    // workspace — so the difference must survive a colour-blind reader.
    const { container: seeding } = render(
      <AnswerMarkdown text="As shown in [1]." paperRefs={PAPER_REFS} onPaperSeed={vi.fn()} />,
    )
    expect(seeding.querySelectorAll('.cite-ref-seed svg line')).toHaveLength(2)
    cleanup()
    const { container: spotlight } = render(
      <AnswerMarkdown
        text="As shown in [1]."
        graphRefs={{ '1': 'node-atari' }}
        onRefClick={vi.fn()}
      />,
    )
    // The spotlight chip carries its own glyph — same family, different shape.
    expect(spotlight.querySelector('.cite-ref-seed')).toBeNull()
    expect(spotlight.querySelectorAll('.cite-ref-spot svg circle')).toHaveLength(2)
  })
})

describe('AnswerMarkdown dollars', () => {
  it('renders money as money, not as one formula spanning the paragraph', () => {
    // The reported bug: remark-math paired the two currency dollars and
    // rendered everything between them as inline math — italic nonsense in a
    // 500px unwrappable box, which scrolled the docked panel sideways.
    const { container } = render(
      <AnswerMarkdown text="They raised $3.77 billion, up from $1.8 billion in 2024." />,
    )
    expect(container.querySelector('.katex')).toBeNull()
    expect(screen.getByText(/\$3\.77 billion, up from \$1\.8 billion/)).toBeTruthy()
  })

  it('still renders a real formula', () => {
    const { container } = render(<AnswerMarkdown text="The loss $L = x^2$ falls." />)
    expect(container.querySelector('.katex')).toBeTruthy()
  })
})

describe('AnswerMarkdown quotes of the paper (v8.45.0)', () => {
  it('makes a ⟦quote⟧ a button that lights it in the paper', () => {
    const onQuote = vi.fn()
    render(
      <AnswerMarkdown
        text="It says ⟦we scale the dot products⟧, to keep them small."
        onQuote={onQuote}
      />,
    )
    const quote = screen.getByRole('button', { name: '“we scale the dot products”' })
    fireEvent.click(quote)
    expect(onQuote).toHaveBeenCalledWith('we scale the dot products')
    expect(screen.queryByText(/⟦|⟧/)).toBeNull()
  })

  it('shows a plain quote without a paper to light, and drops a stray marker', () => {
    const { container } = render(<AnswerMarkdown text="See ⟦the words⟧ and ⟦more still coming" />)
    expect(container.querySelector('q.paper-quote-plain')?.textContent).toBe('the words')
    expect(container.textContent).not.toMatch(/⟦|⟧/)
    expect(container.textContent).toContain('more still coming')
  })
})

describe('AnswerMarkdown words fading in', () => {
  const TEXT = 'The **value** of $x^2$ [14] is `low`.\n\n```python\nprint(1)\n```'
  const REFS = { '14': 'node-fourteen' }

  it('wraps each word, and a formula, a citation and code whole', () => {
    const { container } = render(
      <AnswerMarkdown text={TEXT} graphRefs={REFS} onRefClick={vi.fn()} fading />,
    )
    const words = [...container.querySelectorAll('.word-in')]
    expect(words.filter((word) => word.querySelector('.katex'))).toHaveLength(1)
    expect(words.filter((word) => word.querySelector('button'))).toHaveLength(1)
    expect(words.map((word) => word.textContent)).toEqual(
      expect.arrayContaining(['The', 'value', 'of', 'is', 'low']),
    )
    expect(container.querySelector('pre .word-in')).toBeNull()
    expect(container.querySelector('.word-in .word-in')).toBeNull()
  })

  it('keeps the words on screen as more arrive, so only new ones fade', () => {
    const { container, rerender } = render(<AnswerMarkdown text="One two" fading />)
    const before = [...container.querySelectorAll('.word-in')]
    rerender(<AnswerMarkdown text="One two three" fading />)
    const after = [...container.querySelectorAll('.word-in')]
    expect(after).toHaveLength(3)
    expect(after.slice(0, 2)).toEqual(before)
    expect(after[0]).toBe(before[0])
  })

  it('resumes the fade of a word redrawn as part of a link, and starts new ones', () => {
    // "Eq." was a word of its own until "1" came: it flickered (Patrick).
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const open = vi.fn()
    const draw = (text: string) => (
      <PaperRefContext.Provider value={open}>
        <AnswerMarkdown text={text} fading />
      </PaperRefContext.Provider>
    )
    const { container, rerender } = render(draw('As in Eq.'))
    clock.mockReturnValue(1200)
    rerender(draw('As in Eq. (1) shows'))
    const link = container.querySelector('.paper-place')
    const delay = (word?: Element | null) => (word as HTMLElement).style.animationDelay
    const [equation, number] = link!.querySelectorAll('.word-in')
    expect(equation.textContent).toBe('Eq.')
    expect(delay(equation)).toBe('-200ms')
    expect(delay(number)).toBe('')
    const words = [...container.querySelectorAll('.word-in')]
    expect(delay(words[words.length - 1])).toBe('')
    clock.mockRestore()
  })

  it('fades in the words after a formula, whose own words merged into one', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const { container, rerender } = render(<AnswerMarkdown text="So $x + y" fading />)
    clock.mockReturnValue(1200)
    rerender(<AnswerMarkdown text="So $x + y$" fading />)
    clock.mockReturnValue(1400)
    rerender(<AnswerMarkdown text="So $x + y$ holds here" fading />)
    const words = [...container.querySelectorAll<HTMLElement>('.word-in')]
    expect(words.map((word) => word.style.animationDelay).slice(-2)).toEqual(['', ''])
    clock.mockRestore()
  })

  it('never redraws a quote as it grows, or when a handler changes', () => {
    // Its words faded in again each time: the red underline flashed (Patrick).
    const { container, rerender } = render(
      <AnswerMarkdown text="They say ⟦we find⟧" onQuote={vi.fn()} fading />,
    )
    const quote = container.querySelector('.paper-quote')
    const word = quote?.querySelector('.word-in')
    expect(word).toBeTruthy()
    rerender(
      <AnswerMarkdown text="They say ⟦we find that⟧ and" onQuote={vi.fn()} graphRefs={{}} fading />,
    )
    expect(container.querySelector('.paper-quote')).toBe(quote)
    expect(quote?.querySelector('.word-in')).toBe(word)
    expect(quote?.textContent).toBe('“we find that”')
  })

  it('reads the same with and without the fade', () => {
    const { container, rerender } = render(<AnswerMarkdown text={TEXT} fading />)
    const faded = container.textContent
    rerender(<AnswerMarkdown text={TEXT} />)
    expect(container.textContent).toBe(faded)
    expect(container.querySelector('.word-in')).toBeNull()
  })
})
