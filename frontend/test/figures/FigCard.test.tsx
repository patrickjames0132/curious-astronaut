// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A figure card's way back to its source (v9.35.0): the label and the
 * credit both lead there, a library PDF in the library's own viewer at the
 * figure's page, a paper's in its Reader when this exploration has a
 * thread for it (v9.41.0) — else in a thread of its own, opened there
 * (v9.68.0) — anything else in a new tab. And an image that
 * won't load keeps its caption, with a line saying why (v9.47.0).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { configureStore } from '@reduxjs/toolkit'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import FigCard, { missingReason } from '../../src/figures/FigCard'
import { chosenFigure, interactiveMessage } from '../../src/figures/interactive'
import {
  arxivPaper,
  figureLabel,
  figureTarget,
  libraryPlace,
  paperThread,
} from '../../src/figures/openFigure'
import { store as appStore, type RootState } from '../../src/store'
import explorations from '../../src/store/explorations'
import { FigureReturnContext } from '../../src/figures/figureReturn'
import highlight from '../../src/store/highlight'
import library from '../../src/store/library'
import transcript from '../../src/store/transcript'
import workspace from '../../src/store/workspace'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/sourceRequest'
import type { AnswerFigure } from '../../src/api'

const FIGURE: AnswerFigure = {
  image: '/api/sources/src1/figure/1',
  caption: 'Backprop.',
  title: 'My Textbook',
  label: 'Figure 1.1',
  figure: 1,
  slot: 1,
}

const opened = vi.hoisted(() => vi.fn())
const paperOpened = vi.hoisted(() => vi.fn())
const wayBackSent = vi.hoisted(() => vi.fn())
vi.mock('../../src/figures/openFigure', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/figures/openFigure')>()),
  openFigureInReader:
    (
      threadId: string,
      paperId: string,
      target: string | null,
      label: string | null,
      returnTo?: unknown,
    ) =>
    () => {
      opened(threadId, paperId, target, label)
      if (returnTo) wayBackSent(returnTo)
      return Promise.resolve()
    },
  openFigurePaper:
    (paper: string, provider: string | null, target: string | null, label: string | null) => () => {
      paperOpened(paper, provider, target, label)
      return Promise.resolve()
    },
}))

afterEach(() => {
  cleanup()
  opened.mockReset()
  paperOpened.mockReset()
  wayBackSent.mockReset()
})

/**
 * The app's state with one thread reading a paper in the exploration on screen.
 *
 * @param paper The thread's paper id.
 * @returns The state.
 */
function withPaperThread(paper: string): RootState {
  const state = structuredClone(appStore.getState())
  const active = state.explorations.byId[state.explorations.activeId]
  active.threads = [
    { ...active.threads[0], id: 'thread-1', paper: { id: paper } },
  ] as unknown as typeof active.threads
  return state
}

/**
 * Render inside a store.
 *
 * @param element What to render.
 * @param state The store's state, else a fresh one.
 * @returns The render result.
 */
function mount(element: ReactElement, state?: RootState) {
  return mountStore(element, state).view
}

/**
 * Render inside a store, and hand the store back too.
 *
 * @param element What to render.
 * @param state The store's state, else a fresh one.
 * @returns The render result and the store.
 */
function mountStore(element: ReactElement, state?: RootState) {
  const store = configureStore({
    reducer: { workspace, transcript, highlight, library, explorations },
    preloadedState: state,
  })
  return { view: render(<Provider store={store}>{element}</Provider>), store }
}

describe('libraryPlace', () => {
  it('reads a library PDF link as its source and page', () => {
    expect(libraryPlace('/api/sources/src1/pdf#page=12')).toEqual({ sourceId: 'src1', page: 12 })
    expect(libraryPlace('/api/sources/src1/pdf')).toEqual({ sourceId: 'src1', page: undefined })
  })

  it('reads the figure’s box after the page (v9.67.0)', () => {
    expect(libraryPlace('/api/sources/src1/pdf#page=86&box=72.0,100.2,540.0,380.0')).toEqual({
      sourceId: 'src1',
      page: 86,
      box: [72, 100.2, 540, 380],
    })
  })

  it('is null for any other link', () => {
    expect(libraryPlace('https://arxiv.org/abs/1312.5602')).toBeNull()
  })
})

describe('arxivPaper', () => {
  it('reads the paper off its arXiv page, version and all (v9.83.0)', () => {
    expect(arxivPaper('https://arxiv.org/abs/1312.5602')).toBe('1312.5602')
    expect(arxivPaper('https://arxiv.org/abs/1312.5602v2')).toBe('1312.5602')
    expect(arxivPaper('http://www.arxiv.org/abs/cs/0101001')).toBe('cs/0101001')
  })

  it('is null for any other link', () => {
    expect(arxivPaper('https://arxiv.org/pdf/1312.5602#page=2')).toBeNull()
    expect(arxivPaper('https://example.com/abs/1312.5602')).toBeNull()
    expect(arxivPaper('/api/sources/src1/pdf#page=12')).toBeNull()
  })
})

describe('figureLabel', () => {
  it('reads a float’s designation as the label the Reader lights (v9.67.0)', () => {
    expect(figureLabel('Fig. 12.4')).toBe('Figure 12.4')
    expect(figureLabel('figure 3')).toBe('Figure 3')
    expect(figureLabel('Table 2')).toBe('Table 2')
    expect(figureLabel('ALGORITHM 1')).toBe('Algorithm 1')
    expect(figureLabel('A backup diagram')).toBeNull()
    expect(figureLabel(null)).toBeNull()
  })
})

describe('figureTarget', () => {
  it('reads a float’s label as the Reader’s place', () => {
    expect(figureTarget('Figure 3')).toBe('figure:3')
    expect(figureTarget('Fig. 12.4')).toBe('figure:12')
    expect(figureTarget('Table 2')).toBe('table:2')
    expect(figureTarget('Algorithm 1')).toBe('algorithm:1')
    expect(figureTarget(null)).toBeNull()
    expect(figureTarget('Overview')).toBeNull()
  })
})

describe('paperThread', () => {
  it('finds the thread reading a paper in the exploration on screen, and no other', () => {
    const state = withPaperThread('p1')
    expect(paperThread(state, 'p1')).toEqual({ threadId: 'thread-1', paperId: 'p1' })
    expect(paperThread(state, 'p2')).toBeNull()
  })
})

describe('FigCard', () => {
  it('opens a library figure in its source’s Reader, from its label or its credit', () => {
    const opened = vi.fn()
    const listener = (event: Event) => opened((event as CustomEvent<SourceOpen>).detail)
    window.addEventListener(SOURCE_OPEN_EVENT, listener)
    mount(
      <FigCard figure={{ ...FIGURE, link: '/api/sources/src1/pdf#page=12' }} onEnlarge={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    fireEvent.click(screen.getByRole('link', { name: 'My Textbook' }))
    window.removeEventListener(SOURCE_OPEN_EVENT, listener)
    expect(opened.mock.calls).toEqual([
      [{ sourceId: 'src1', page: 12 }],
      [{ sourceId: 'src1', page: 12 }],
    ])
  })

  it('sends a library figure’s box along, for the viewer to light (v9.67.0)', () => {
    const opened = vi.fn()
    const listener = (event: Event) => opened((event as CustomEvent<SourceOpen>).detail)
    window.addEventListener(SOURCE_OPEN_EVENT, listener)
    mount(
      <FigCard
        figure={{ ...FIGURE, link: '/api/sources/src1/pdf#page=12&box=10,20,300,200' }}
        onEnlarge={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('link', { name: 'My Textbook' }))
    window.removeEventListener(SOURCE_OPEN_EVENT, listener)
    expect(opened).toHaveBeenCalledWith({ sourceId: 'src1', page: 12, box: [10, 20, 300, 200] })
  })

  it('opens a figure saved with only its arXiv page in the paper’s Reader (v9.83.0)', () => {
    // A lesson's paper figure, written before it carried its paper: it led
    // to the abstract in a new tab.
    mount(
      <FigCard
        figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602v2' }}
        onEnlarge={vi.fn()}
      />,
    )
    const credit = screen.getByRole('link', { name: 'My Textbook' })
    // The page stays its address, for a middle-click or a copied link.
    expect(credit.getAttribute('href')).toBe('https://arxiv.org/abs/1312.5602v2')
    expect(credit.getAttribute('title')).toMatch(/in a thread here/)
    expect(fireEvent.click(credit)).toBe(false)
    expect(paperOpened).toHaveBeenCalledWith('1312.5602', undefined, 'figure:1', 'Figure 1.1')
  })

  it('opens a paper figure in its Reader when this exploration reads the paper', () => {
    mount(
      <FigCard
        figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602', paper: 'p1' }}
        onEnlarge={vi.fn()}
      />,
      withPaperThread('p1'),
    )
    // fireEvent returns false when the click's default (the new tab) was stopped.
    expect(fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))).toBe(false)
    // …at the figure, and lit there by its label (v9.67.0).
    expect(opened).toHaveBeenCalledWith('thread-1', 'p1', 'figure:1', 'Figure 1.1')
  })

  it('leaves Back to Knowledge Graph when a lesson’s figure opens its own course’s Reader', () => {
    const shown = { threadId: 'thread-1', sourceId: null, tool: 'knowledge' as const }
    const { store } = mountStore(
      <FigureReturnContext.Provider value={shown}>
        <FigCard
          figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602', paper: 'p1' }}
          onEnlarge={vi.fn()}
        />
      </FigureReturnContext.Provider>,
      withPaperThread('p1'),
    )
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    const thread = () => {
      const state = store.getState().explorations
      return state.byId[state.activeId].threads[0]
    }
    expect(thread().returnTo).toEqual({ tool: 'knowledge', from: 'reader' })
    expect(opened).toHaveBeenCalledWith('thread-1', 'p1', 'figure:1', 'Figure 1.1')
    cleanup()
    expect(wayBackSent).not.toHaveBeenCalled()
    // Another thread's lesson sends the way back to it along.
    const elsewhere = mountStore(
      <FigureReturnContext.Provider value={{ ...shown, threadId: 'thread-2' }}>
        <FigCard
          figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602', paper: 'p1' }}
          onEnlarge={vi.fn()}
        />
      </FigureReturnContext.Provider>,
      withPaperThread('p1'),
    ).store
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    const state = elsewhere.getState().explorations
    expect(state.byId[state.activeId].threads[0].returnTo).toBeUndefined()
    expect(wayBackSent).toHaveBeenCalledWith({
      tool: 'knowledge',
      from: 'reader',
      threadId: 'thread-2',
    })
  })

  it('leaves the way back when a library course’s figure opens its own source', () => {
    const state = withPaperThread('p1')
    const { store } = mountStore(
      <FigureReturnContext.Provider
        value={{ threadId: 'thread-1', sourceId: 'src1', tool: 'knowledge' }}
      >
        <FigCard
          figure={{ ...FIGURE, link: '/api/sources/src1/pdf#page=12' }}
          onEnlarge={vi.fn()}
        />
      </FigureReturnContext.Provider>,
      state,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    const explorationsNow = store.getState().explorations
    expect(explorationsNow.byId[explorationsNow.activeId].threads[0].returnTo).toEqual({
      tool: 'knowledge',
      from: 'reader',
    })
  })

  it('sends the way back along with a paper lesson’s figure from a book (2027-01-01)', () => {
    const asked = vi.fn()
    const listener = (event: Event) => asked((event as CustomEvent<SourceOpen>).detail)
    window.addEventListener(SOURCE_OPEN_EVENT, listener)
    mount(
      <FigureReturnContext.Provider
        value={{ threadId: 'thread-1', sourceId: null, tool: 'knowledge' }}
      >
        <FigCard
          figure={{ ...FIGURE, link: '/api/sources/src1/pdf#page=12' }}
          onEnlarge={vi.fn()}
        />
      </FigureReturnContext.Provider>,
      withPaperThread('p1'),
    )
    fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))
    window.removeEventListener(SOURCE_OPEN_EVENT, listener)
    expect(asked.mock.calls[0][0].returnTo).toEqual({
      tool: 'knowledge',
      from: 'reader',
      threadId: 'thread-1',
    })
  })

  it('keeps a ⌘-click in the app too (v9.68.0)', () => {
    mount(
      <FigCard
        figure={{ ...FIGURE, link: 'https://arxiv.org/abs/1312.5602', paper: 'p1' }}
        onEnlarge={vi.fn()}
      />,
      withPaperThread('p1'),
    )
    const label = screen.getByRole('link', { name: 'Figure 1.1' })
    expect(fireEvent.click(label, { metaKey: true })).toBe(false)
    expect(opened).toHaveBeenCalledWith('thread-1', 'p1', 'figure:1', 'Figure 1.1')
  })

  it('opens a paper figure in a thread of its own when none here reads it (v9.68.0)', () => {
    mount(
      <FigCard
        figure={{
          ...FIGURE,
          link: 'https://arxiv.org/abs/1312.5602',
          paper: 'p2',
          provider: 'openalex',
        }}
        onEnlarge={vi.fn()}
      />,
      withPaperThread('p1'),
    )
    const label = screen.getByRole('link', { name: 'Figure 1.1' })
    expect(label.getAttribute('title')).toMatch(/in a thread here/)
    expect(fireEvent.click(label)).toBe(false)
    expect(opened).not.toHaveBeenCalled()
    expect(paperOpened).toHaveBeenCalledWith('p2', 'openalex', 'figure:1', 'Figure 1.1')
  })

  it('leaves a figure with no paper to its link', () => {
    mount(
      <FigCard figure={{ ...FIGURE, link: 'https://example.com/fig.png' }} onEnlarge={vi.fn()} />,
    )
    expect(fireEvent.click(screen.getByRole('link', { name: 'Figure 1.1' }))).toBe(true)
  })

  it('stays plain text without a link (a turn saved before them)', () => {
    mount(<FigCard figure={FIGURE} onEnlarge={vi.fn()} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('keeps the caption and says why when the image won’t load', () => {
    mount(<FigCard figure={FIGURE} onEnlarge={vi.fn()} />)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText(/its source isn’t in your Library any more/)).toBeTruthy()
    expect(screen.getByText('Figure 1.1')).toBeTruthy()
  })

  it('says only that it couldn’t load when the image isn’t a library figure', () => {
    expect(missingReason('/api/pdf_figure/token/3')).toBe('This image couldn’t be loaded.')
  })
})

describe('✦ on a figure card (v10.11.0)', () => {
  it('asks to make the figure interactive, and is there only when it can', () => {
    const onInteractive = vi.fn()
    const view = mount(
      <FigCard figure={FIGURE} onEnlarge={() => {}} onInteractive={onInteractive} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Make it interactive' }))
    expect(onInteractive).toHaveBeenCalledWith(FIGURE)
    view.unmount()
    mount(<FigCard figure={FIGURE} onEnlarge={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Make it interactive' })).toBeNull()
  })

  it('names the figure as its card does', () => {
    const base = { image: '/api/figures/abc' }
    expect(interactiveMessage({ ...base, label: 'Figure 2', title: 'Deep RL' })).toBe(
      'Make Figure 2 of “Deep RL” interactive, as a visual I can play with.',
    )
    expect(interactiveMessage({ ...base, title: 'Deep RL' })).toBe(
      'Make this figure of “Deep RL” interactive, as a visual I can play with.',
    )
    // A lesson's web image is labelled just "Image" (v10.11.0's browser test).
    expect(
      interactiveMessage({ ...base, label: 'Image', title: 'Wikipedia: Gradient descent' }),
    ).toBe(
      'Make this figure of “Wikipedia: Gradient descent” interactive, as a visual I can play with.',
    )
    expect(interactiveMessage(base)).toBe(
      'Make this figure interactive, as a visual I can play with.',
    )
    expect(chosenFigure({ ...base, label: 'Figure 2', caption: 'x' })).toEqual({
      image: '/api/figures/abc',
      label: 'Figure 2',
      title: null,
    })
  })
})
