// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The coach-mark tour: step walking, absent-target skipping, and the three
 * ways out. jsdom has no layout, so these tests build *presence* (targets in
 * the DOM) and drive the walking logic; pixel placement is a browser-pass
 * item. `checkVisibility` doesn't exist in jsdom — the component treats that
 * as visible, which is exactly what lets presence-based tests work.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Tour from '../../src/tour/Tour'
import type { TourStep } from '../../src/tour/Tour'
import { GRAPH_TOUR } from '../../src/tour/steps'

afterEach(cleanup)

const STEPS: TourStep[] = [
  { target: '[data-tour="alpha"]', title: 'Alpha stop', body: 'About alpha.' },
  { target: '[data-tour="missing"]', title: 'Ghost stop', body: 'Never shown.' },
  { target: '[data-tour="omega"]', title: 'Omega stop', body: 'About omega.' },
]

/** Render the tour beside the target elements the steps point at. */
function renderTour(onClose = vi.fn()) {
  const view = render(
    <div>
      <div data-tour="alpha" />
      <div data-tour="omega" />
      <Tour steps={STEPS} onClose={onClose} />
    </div>,
  )
  return { view, onClose }
}

describe('Tour', () => {
  it('skips steps whose target is absent and counts only real stops', () => {
    renderTour()
    expect(screen.getByText('Alpha stop')).toBeTruthy()
    expect(screen.getByText('1 / 2')).toBeTruthy()
    fireEvent.click(screen.getByText('Next'))
    // The ghost step never appears — the walk lands straight on omega.
    expect(screen.getByText('Omega stop')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()
  })

  it('lists a stop’s bullets under its body', () => {
    render(
      <div>
        <div data-tour="alpha" />
        <Tour
          steps={[{ ...STEPS[0], bullets: ['First point', 'Second point'] }]}
          onClose={vi.fn()}
        />
      </div>,
    )
    const items = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toEqual(['First point', 'Second point'])
  })

  it('walks Back, and Next becomes Done on the last stop', () => {
    const { onClose } = renderTour()
    const backButton = screen.getByText('Back') as HTMLButtonElement
    expect(backButton.disabled).toBe(true)
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Back'))
    expect(screen.getByText('Alpha stop')).toBeTruthy()
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Done'))
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('Skip tips and the ✕ both close without completing', () => {
    const first = renderTour()
    fireEvent.click(screen.getByText('Skip tips'))
    expect(first.onClose).toHaveBeenCalledWith(false)
    cleanup()
    const second = renderTour()
    fireEvent.click(screen.getByLabelText('Quit the tour'))
    expect(second.onClose).toHaveBeenCalledWith(false)
  })

  it('the jump select lists every stop and skips straight to the chosen one', () => {
    renderTour()
    const jump = screen.getByLabelText('Jump to a tip') as HTMLSelectElement
    // Only the real stops appear — the ghost step is not offered.
    expect(Array.from(jump.options).map((option) => option.text)).toEqual([
      '1. Alpha stop',
      '2. Omega stop',
    ])
    fireEvent.change(jump, { target: { value: '1' } })
    expect(screen.getByText('Omega stop')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()
    // And back again — the select is a two-way jump, not a forward skip.
    fireEvent.change(jump, { target: { value: '0' } })
    expect(screen.getByText('Alpha stop')).toBeTruthy()
  })

  it('Escape quits, arrow keys navigate', () => {
    const { onClose } = renderTour()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('Omega stop')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByText('Alpha stop')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledWith(false)
  })

  it('closes immediately when no step has a target on screen', () => {
    const onClose = vi.fn()
    render(<Tour steps={STEPS.slice(1, 2)} onClose={onClose} />)
    expect(onClose).toHaveBeenCalledWith(false)
    expect(screen.queryByText('Ghost stop')).toBeNull()
  })

  it('a staged step opens its panel, waits for the target, and puts it away after', async () => {
    const staged: TourStep[] = [
      { target: '[data-tour="alpha"]', title: 'Alpha stop', body: 'About alpha.' },
      { target: '[data-tour="inner"]', stage: 'panel', title: 'Inner stop', body: 'In the panel.' },
      { target: '[data-tour="omega"]', title: 'Omega stop', body: 'About omega.' },
    ]
    const stages: (string | undefined)[] = []

    /** A caller that opens a "panel" (mounting the inner target) on demand. */
    function Harness() {
      const [stage, setStage] = useState<string | undefined>(undefined)
      return (
        <div>
          <div data-tour="alpha" />
          <div data-tour="omega" />
          {stage === 'panel' && <div data-tour="inner" />}
          <Tour
            steps={staged}
            onClose={vi.fn()}
            onStage={(next) => {
              stages.push(next)
              setStage(next)
            }}
          />
        </div>
      )
    }

    render(<Harness />)
    expect(screen.getByText('1 / 3')).toBeTruthy() // staged step counts up front
    fireEvent.click(screen.getByText('Next'))
    // The panel mounts a beat after onStage — the tour polls until it lands.
    await waitFor(() => expect(screen.getByText('Inner stop')).toBeTruthy())
    expect(stages).toContain('panel')
    fireEvent.click(screen.getByText('Next'))
    expect(screen.getByText('Omega stop')).toBeTruthy()
    expect(stages[stages.length - 1]).toBeUndefined() // moving on stages nothing
  })

  it('a staged step whose target never appears is dropped after the retry window', async () => {
    const staged: TourStep[] = [
      { target: '[data-tour="alpha"]', title: 'Alpha stop', body: 'About alpha.' },
      {
        target: '[data-tour="never"]',
        stage: 'panel',
        title: 'Never stop',
        body: 'No such panel.',
      },
      { target: '[data-tour="omega"]', title: 'Omega stop', body: 'About omega.' },
    ]
    render(
      <div>
        <div data-tour="alpha" />
        <div data-tour="omega" />
        <Tour steps={staged} onClose={vi.fn()} onStage={vi.fn()} />
      </div>,
    )
    fireEvent.click(screen.getByText('Next'))
    // While it waits for the target the bubble stays hidden, so a stop that
    // never shows doesn't flash up first.
    const bubble = screen.getByText('Never stop').closest('.tour-bubble') as HTMLElement
    expect(bubble.style.visibility).toBe('hidden')
    // Staged polling exhausts (~1.5s) and the stop drops; the walk lands on omega.
    await waitFor(() => expect(screen.getByText('Omega stop')).toBeTruthy(), { timeout: 4000 })
    expect(screen.getByText('2 / 2')).toBeTruthy()
  })

  it('puts back what a stop scrolled once the walk moves on', () => {
    const scrolled: TourStep[] = [
      { target: '[data-tour="deep"]', title: 'Deep stop', body: 'Far down.' },
      { target: '[data-tour="omega"]', title: 'Omega stop', body: 'About omega.' },
    ]
    const { container } = render(
      <div>
        <div className="pane">
          <div data-tour="deep" />
        </div>
        <div data-tour="omega" />
      </div>,
    )
    const pane = container.querySelector('.pane') as HTMLElement
    Object.defineProperty(pane, 'scrollHeight', { value: 2000 })
    Object.defineProperty(pane, 'clientHeight', { value: 400 })
    // jsdom doesn't scroll: stand in for the browser bringing it into view.
    const deep = container.querySelector('[data-tour="deep"]') as HTMLElement
    deep.scrollIntoView = () => {
      pane.scrollTop = 1500
    }
    // Below the fold (jsdom lays everything out at 0,0), so the stop scrolls.
    deep.getBoundingClientRect = () => new DOMRect(0, 1500, 10, 10)
    pane.scrollTo = ((options: ScrollToOptions) => {
      pane.scrollTop = options.top ?? 0
    }) as typeof pane.scrollTo
    render(<Tour steps={scrolled} onClose={vi.fn()} />)
    expect(pane.scrollTop).toBe(1500)
    fireEvent.click(screen.getByText('Next'))
    expect(screen.getByText('Omega stop')).toBeTruthy()
    expect(pane.scrollTop).toBe(0)
  })

  it('a scrolling stop shows nothing until its target has scrolled into the window', async () => {
    const { container } = render(
      <div className="pane">
        <div data-tour="deep" />
      </div>,
    )
    const pane = container.querySelector('.pane') as HTMLElement
    Object.defineProperty(pane, 'scrollHeight', { value: 2000 })
    Object.defineProperty(pane, 'clientHeight', { value: 400 })
    const deep = container.querySelector('[data-tour="deep"]') as HTMLElement
    let top = 1500 // below the fold until the glide brings it up
    deep.getBoundingClientRect = () => new DOMRect(0, top, 10, 10)
    deep.scrollIntoView = () => {}
    render(
      <Tour
        steps={[{ target: '[data-tour="deep"]', title: 'Deep stop', body: 'Far down.' }]}
        onClose={vi.fn()}
      />,
    )
    const bubble = screen.getByText('Deep stop').closest('.tour-bubble') as HTMLElement
    expect(bubble.style.visibility).toBe('hidden')
    expect(document.querySelector('.tour-spotlight.waiting')).toBeTruthy()
    top = 300 // the glide lands
    await waitFor(() => expect(bubble.style.visibility).toBe(''))
    expect(document.querySelector('.tour-spotlight.riding:not(.waiting)')).toBeTruthy()
  })

  it('two scrolling stops in a row still glide all the way back', () => {
    const steps: TourStep[] = [
      { target: '[data-tour="first"]', title: 'First stop', body: 'Down here.' },
      { target: '[data-tour="second"]', title: 'Second stop', body: 'Further down.' },
      { target: '[data-tour="omega"]', title: 'Omega stop', body: 'At the top.' },
    ]
    const { container } = render(
      <div>
        <div className="pane">
          <div data-tour="first" />
          <div data-tour="second" />
        </div>
        <div data-tour="omega" />
      </div>,
    )
    const pane = container.querySelector('.pane') as HTMLElement
    Object.defineProperty(pane, 'scrollHeight', { value: 4000 })
    Object.defineProperty(pane, 'clientHeight', { value: 400 })
    const asked: number[] = []
    // A smooth glide back takes time: caught partway, it's still at 700.
    pane.scrollTo = ((options: ScrollToOptions) => {
      asked.push(options.top ?? 0)
      pane.scrollTop = 700
    }) as typeof pane.scrollTo
    for (const [name, top] of [
      ['first', 1500],
      ['second', 2500],
    ] as const) {
      const element = container.querySelector(`[data-tour="${name}"]`) as HTMLElement
      element.getBoundingClientRect = () => new DOMRect(0, top, 10, 10)
      element.scrollIntoView = () => {
        pane.scrollTop = top
      }
    }
    render(<Tour steps={steps} onClose={vi.fn()} />)
    fireEvent.click(screen.getByText('Next'))
    fireEvent.click(screen.getByText('Next'))
    // Both glides back head for the top, not the halfway point.
    expect(asked).toEqual([0, 0])
  })

  it('leaves a target taller than the screen alone while any of it shows', () => {
    const { container } = render(<div data-tour="tall" />)
    const tall = container.querySelector('[data-tour="tall"]') as HTMLElement
    // A whole page, scrolled partway: its top is above the window.
    tall.getBoundingClientRect = () => new DOMRect(0, -300, 800, 5000)
    const scrolled = vi.fn()
    tall.scrollIntoView = scrolled
    render(
      <Tour
        steps={[{ target: '[data-tour="tall"]', title: 'Tall stop', body: 'The page.' }]}
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByText('Tall stop')).toBeTruthy()
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('presentIf gates a staged step by its proxy selector', () => {
    const staged: TourStep[] = [
      { target: '[data-tour="alpha"]', title: 'Alpha stop', body: 'About alpha.' },
      {
        target: '[data-tour="inner"]',
        stage: 'panel',
        presentIf: '[data-tour="absent-toggle"]',
        title: 'Gated stop',
        body: 'Needs a toggle that is not there.',
      },
    ]
    render(
      <div>
        <div data-tour="alpha" />
        <Tour steps={staged} onClose={vi.fn()} onStage={vi.fn()} />
      </div>,
    )
    expect(screen.getByText('1 / 1')).toBeTruthy()
    expect(screen.getByText('Done')).toBeTruthy()
  })

  it('a swapped step list restarts the walk from its first stop', () => {
    // The caller switches phases mid-run (home tour -> graph tour when the
    // first graph lands): the new list must not inherit the old list's index.
    const onClose = vi.fn()
    const { rerender } = render(
      <div>
        <div data-tour="alpha" />
        <div data-tour="omega" />
        <Tour steps={STEPS} onClose={onClose} />
      </div>,
    )
    fireEvent.click(screen.getByText('Next'))
    expect(screen.getByText('Omega stop')).toBeTruthy()
    const swapped: TourStep[] = [
      { target: '[data-tour="omega"]', title: 'Fresh stop', body: 'A new tour.' },
      { target: '[data-tour="alpha"]', title: 'Second stop', body: 'Its second stop.' },
    ]
    rerender(
      <div>
        <div data-tour="alpha" />
        <div data-tour="omega" />
        <Tour steps={swapped} onClose={onClose} />
      </div>,
    )
    expect(screen.getByText('Fresh stop')).toBeTruthy()
    expect(screen.getByText('1 / 2')).toBeTruthy()
  })

  it('the spotlight follows a target that moves without any resize or scroll', async () => {
    renderTour()
    const alpha = document.querySelector('[data-tour="alpha"]') as HTMLElement
    let top = 100
    // jsdom has no layout, so the target's rect is stubbed: a first-launch
    // layout settling (fonts, an entrance animation) moves it and fires no event.
    alpha.getBoundingClientRect = () => new DOMRect(40, top, 120, 30)
    const spotlight = () => document.querySelector('.tour-spotlight') as HTMLElement | null
    await waitFor(() => expect(spotlight()?.style.top).toBe('94px'))
    top = 260
    await waitFor(() => expect(spotlight()?.style.top).toBe('254px'))
  })

  it('the graph tour gates the Force-only links stop on its button, so Timeline skips it', () => {
    const links = GRAPH_TOUR.find((step) => step.target === '[data-tour="links"]')
    expect(links?.presentIf).toBe('[data-tour="links"]')
  })
})
