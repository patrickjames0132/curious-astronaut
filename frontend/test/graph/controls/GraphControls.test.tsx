// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The controls panel's action row and count readout: the Clear button arms
 * for a hand-picked selection OR a teacher highlight (and fires the one
 * shared reset), the shared readout flips between "papers shown" and
 * "papers selected" in the footer and collapsed bar alike, and Release
 * stays enabled with nothing pinned — it doubles as "re-settle the
 * layout". Plus the header's collapse-to-a-bar: the panel STARTS folded
 * (so a new graph opens onto the canvas, not onto its chrome), the body
 * hides rather than unmounting (the tour's existence checks rely on it)
 * and the tour's 'controls' staging expands it. Cases about what's inside
 * the body render through `renderPanel`, which opens it first.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GraphControls from '../../../src/graph/controls/GraphControls'
import type { GraphControlsProps } from '../../../src/graph/controls/GraphControls'

/** Full prop set with inert defaults; override what a case exercises. */
function makeProps(overrides: Partial<GraphControlsProps> = {}): GraphControlsProps {
  return {
    layout: 'force',
    onLayout: () => {},
    enabled: new Set(['reference', 'citation']),
    onToggleType: () => {},
    minYear: 2000,
    yearOrigin: 2000,
    maxYear: 2026,
    yearLo: 2000,
    yearHi: 2026,
    onYearLo: () => {},
    onYearHi: () => {},
    minCitations: 0,
    maxCitations: 100,
    citeLo: 0,
    citeHi: 24,
    onCiteLo: () => {},
    onCiteHi: () => {},
    visibleCount: 10,
    totalCount: 12,
    selectedCount: 0,
    litCount: 0,
    onClearAll: () => {},
    pinnedCount: 0,
    onReleaseAll: () => {},
    onFit: () => {},
    onRefresh: () => {},
    refreshing: false,
    ...overrides,
  }
}

/**
 * Render with the body OPEN — the panel starts folded to its header bar
 * (v7.9.0), and most cases here are about the controls inside that body,
 * which a `hidden` body keeps out of the accessibility tree entirely.
 *
 * @param overrides Props to override on top of the inert defaults.
 * @returns The RTL render result, panel expanded.
 */
function renderPanel(overrides: Partial<GraphControlsProps> = {}) {
  const view = render(<GraphControls {...makeProps(overrides)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Open the graph controls' }))
  return view
}

// No test globals in this suite, so RTL's auto-cleanup never registers —
// unmount between tests explicitly or renders accumulate in the document.
afterEach(cleanup)

describe('GraphControls Clear button', () => {
  it('sits disabled in the action row until something is lit', () => {
    renderPanel()
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear.hasAttribute('disabled')).toBe(true)
  })

  it('arms for a teacher highlight alone and fires the one shared reset', () => {
    const onClearAll = vi.fn()
    renderPanel({ litCount: 3, onClearAll })
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(clear.hasAttribute('disabled')).toBe(false)
    fireEvent.click(clear)
    expect(onClearAll).toHaveBeenCalledTimes(1)
  })

  it('arms for a hand-picked selection alone', () => {
    renderPanel({ selectedCount: 2 })
    expect(screen.getByRole('button', { name: 'Clear' }).hasAttribute('disabled')).toBe(false)
  })
})

describe('GraphControls count readout', () => {
  it('reads "papers shown" in the footer under bare filters', () => {
    renderPanel()
    expect(screen.getByText('10 / 12 papers shown')).toBeTruthy()
  })

  it('flips to the selected count (out of the shown papers) during a hand-pick', () => {
    renderPanel({ selectedCount: 2 })
    expect(screen.getByText('2 papers selected')).toBeTruthy()
    expect(screen.queryByText('10 / 12 papers shown')).toBeNull()
  })
})

describe('GraphControls collapse', () => {
  it('starts folded to the sliders button, so a new graph opens onto the canvas', () => {
    const { container } = render(<GraphControls {...makeProps()} />)
    const icon = screen.getByRole('button', { name: 'Open the graph controls' })
    expect(icon.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('.controls')!.hasAttribute('hidden')).toBe(true)
  })

  it('opens from the button and folds back from the header (hidden, not unmounted)', () => {
    const { container } = render(<GraphControls {...makeProps()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open the graph controls' }))
    const panel = container.querySelector('.controls')!
    expect(panel.hasAttribute('hidden')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Open the graph controls' })).toBeNull()

    const head = screen.getByRole('button', { name: /Graph controls/ })
    expect(head.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(head)
    // Hidden, NOT unmounted — the tour's presentIf existence checks rely on
    // the year/citation targets staying in the DOM while collapsed.
    expect(panel.hasAttribute('hidden')).toBe(true)
    expect(container.querySelector('[data-tour="years"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Open the graph controls' })).toBeTruthy()
  })

  it("marks only the visible control as the tour's controls-head stop", () => {
    const { container } = render(<GraphControls {...makeProps()} />)
    const marked = () => container.querySelectorAll('[data-tour="controls-head"]')
    expect(marked()).toHaveLength(1)
    expect(marked()[0].className).toBe('ctrl-icon')
    fireEvent.click(screen.getByRole('button', { name: 'Open the graph controls' }))
    expect(marked()).toHaveLength(1)
    expect(marked()[0].className).toBe('ctrl-head')
  })

  it('expands when the tour stages the panel open', () => {
    const { container, rerender } = render(<GraphControls {...makeProps()} />)
    const panel = container.querySelector('.controls')!
    expect(panel.hasAttribute('hidden')).toBe(true)

    rerender(<GraphControls {...makeProps({ stagedOpen: true })} />)
    expect(panel.hasAttribute('hidden')).toBe(false)
  })

  it('collapses again when the tour moves on, only if the tour expanded it', () => {
    const { container, rerender } = render(<GraphControls {...makeProps()} />)
    const panel = () => container.querySelector('.controls')!
    rerender(<GraphControls {...makeProps({ stagedOpen: true })} />)
    rerender(<GraphControls {...makeProps({ stagedOpen: false })} />)
    expect(panel().hasAttribute('hidden')).toBe(true)

    // Opened by the reader first: the tour leaves it open.
    fireEvent.click(screen.getByRole('button', { name: 'Open the graph controls' }))
    rerender(<GraphControls {...makeProps({ stagedOpen: true })} />)
    rerender(<GraphControls {...makeProps({ stagedOpen: false })} />)
    expect(panel().hasAttribute('hidden')).toBe(false)
  })
})

describe('GraphControls Release button', () => {
  it('stays enabled with nothing pinned and fires the release/reheat', () => {
    const onReleaseAll = vi.fn()
    renderPanel({ pinnedCount: 0, onReleaseAll })
    const release = screen.getByRole('button', { name: /Release/ })
    expect(release.hasAttribute('disabled')).toBe(false)
    fireEvent.click(release)
    expect(onReleaseAll).toHaveBeenCalledTimes(1)
  })
})

describe('Unpin selected (v10.37.0)', () => {
  it('shows only with a picked paper pinned, and unpins those', () => {
    const onUnpinSelected = vi.fn()
    const { rerender } = renderPanel({ pinnedCount: 3, selectedCount: 2 })
    expect(screen.queryByRole('button', { name: /Unpin selected/ })).toBeNull()
    rerender(
      <GraphControls {...makeProps({ pinnedCount: 3, selectedPinnedCount: 2, onUnpinSelected })} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Unpin selected 2' }))
    expect(onUnpinSelected).toHaveBeenCalledTimes(1)
  })
})

describe('the seed chip', () => {
  it('gives the seed a chip of its own', () => {
    // Added in v7.17.0 because a lecture now narrates exactly what is on
    // screen: without a chip the seed was the one paper a reader could not
    // scope out, so "summarize these five citers" always came out as six.
    renderPanel({})
    expect(screen.getByRole('button', { name: /Seed paper/i })).toBeTruthy()
  })

  it('toggles like any other chip', () => {
    const onToggleType = vi.fn()
    renderPanel({ onToggleType })
    fireEvent.click(screen.getByRole('button', { name: /Seed paper/i }))
    expect(onToggleType).toHaveBeenCalledWith('seed')
  })

  it('reads as off when it is not enabled', () => {
    const { container } = renderPanel({ enabled: new Set(['reference', 'citation']) })
    const chips = [...container.querySelectorAll('.rel-toggle')]
    const seedChip = chips.find((chip) => chip.textContent?.includes('Seed paper'))
    expect(seedChip?.classList.contains('on')).toBe(false)
  })
})

describe('the Surveys chip', () => {
  /**
   * The chip by its label (its accessible name is just "Surveys").
   *
   * @returns The chip button.
   */
  const surveyChip = () => screen.getByRole('button', { name: 'Surveys' })

  it('is absent without a handler', () => {
    renderPanel({})
    expect(screen.queryByRole('button', { name: 'Surveys' })).toBeNull()
  })

  it('sits right after Citations, reads plain "Surveys" and starts off', () => {
    const { container } = renderPanel({ onToggleSurveys: () => {} })
    const labels = [...container.querySelectorAll('.ctrl-rels .rel-toggle')].map(
      (chip) => chip.textContent,
    )
    expect(labels.slice(-2)).toEqual(['Citations', 'Surveys'])
    expect(surveyChip().classList.contains('on')).toBe(false)
    expect(surveyChip().getAttribute('title')).toMatch(/^Ring the surveys/)
  })

  it('offers to stop ringing the surveys while on, and toggles', () => {
    const onToggleSurveys = vi.fn()
    renderPanel({ onToggleSurveys, surveyRings: true })
    expect(surveyChip().getAttribute('title')).toMatch(/^Stop ringing the surveys/)
    fireEvent.click(surveyChip())
    expect(onToggleSurveys).toHaveBeenCalledTimes(1)
  })

  it('reads as on while the surveys are ringed', () => {
    renderPanel({ onToggleSurveys: () => {}, surveyRings: true })
    expect(surveyChip().classList.contains('on')).toBe(true)
  })

  it('stands without a count slider once sizing is user-controlled', () => {
    const { container } = renderPanel({
      onToggleSurveys: () => {},
      showRelCaps: true,
      relTotals: { reference: 40, citation: 120 },
      enabled: new Set(['seed', 'reference', 'citation']),
    })
    expect(surveyChip()).toBeTruthy()
    // One slider per relation that has papers to trim; none for Surveys.
    expect(container.querySelectorAll('.rel-cap-slider')).toHaveLength(2)
  })
})

describe('per-chip count sliders', () => {
  const withCaps = {
    showRelCaps: true,
    relTotals: { reference: 40, citation: 120 },
  }

  it('shows no sliders while the build is adaptive', () => {
    // The default: the backend already sized the graph, so there is nothing
    // for a second trim to do.
    renderPanel({ relTotals: withCaps.relTotals })
    expect(screen.queryByRole('slider', { name: /References shown/i })).toBeNull()
  })

  it('gives each enabled relation a slider once sizing is user-controlled', () => {
    renderPanel(withCaps)
    expect(screen.getByRole('slider', { name: /References shown/i })).toBeTruthy()
    expect(screen.getByRole('slider', { name: /Citations shown/i })).toBeTruthy()
  })

  it('bounds a slider by that relation and defaults to showing all of it', () => {
    renderPanel(withCaps)
    const slider = screen.getByRole('slider', { name: /References shown/i }) as HTMLInputElement
    expect(slider.max).toBe('40')
    expect(slider.min).toBe('1') // never trims to nothing
    expect(slider.value).toBe('40') // no cap set -> the whole relation
  })

  it('reports the cap as a fraction of the relation', () => {
    renderPanel({ ...withCaps, relCaps: { reference: 12 } })
    expect(screen.getByText('12/40')).toBeTruthy()
  })

  it('reports the chosen cap upward', () => {
    const onRelCap = vi.fn()
    renderPanel({ ...withCaps, onRelCap })
    fireEvent.change(screen.getByRole('slider', { name: /References shown/i }), {
      target: { value: '15' },
    })
    expect(onRelCap).toHaveBeenCalledWith('reference', 15)
  })

  it('drops the slider for a relation whose chip is off', () => {
    // A cap on a hidden relation would trim nothing visible.
    renderPanel({ ...withCaps, enabled: new Set(['citation']) })
    expect(screen.queryByRole('slider', { name: /References shown/i })).toBeNull()
    expect(screen.getByRole('slider', { name: /Citations shown/i })).toBeTruthy()
  })

  it('drops the slider for a relation with nothing to trim', () => {
    renderPanel({ ...withCaps, relTotals: { reference: 1 } })
    expect(screen.queryByRole('slider', { name: /References shown/i })).toBeNull()
  })

  it('keeps the chip as a working toggle even in caps mode', () => {
    // The chip is now the slider's label, but it must still fire the on/off
    // toggle — that's the whole reason it stayed a button.
    const onToggleType = vi.fn()
    renderPanel({ ...withCaps, onToggleType })
    fireEvent.click(screen.getByRole('button', { name: 'References' }))
    expect(onToggleType).toHaveBeenCalledWith('reference')
  })

  it('still shows the chip for a relation with no slider', () => {
    // Citations with a single paper: no slider, but the chip must remain so it
    // can still be toggled off/on.
    renderPanel({ ...withCaps, relTotals: { citation: 1 } })
    expect(screen.getByRole('button', { name: /Citations/i })).toBeTruthy()
    expect(screen.queryByRole('slider', { name: /Citations shown/i })).toBeNull()
  })
})

describe('GraphControls interconnected links', () => {
  it('is absent without a handler (Timeline), and asks for the links when present', () => {
    renderPanel()
    expect(screen.queryByRole('button', { name: 'Show interconnected links' })).toBeNull()
    cleanup()

    const onLinks = vi.fn()
    renderPanel({ onLinks })
    fireEvent.click(screen.getByRole('button', { name: 'Show interconnected links' }))
    expect(onLinks).toHaveBeenCalledWith(true)
  })

  it('spins and holds while the links load or the graph settles', () => {
    renderPanel({ onLinks: () => {}, linksOn: true, linksBusy: true, linksStatus: 'loading' })
    const busy = screen.getByRole('button', {
      name: 'Show interconnected links',
    }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    expect(busy.querySelector('.spin')).toBeTruthy()
    // Says which way it's going, its dots pulsing.
    expect(busy.textContent).toBe('Linking up...')
    expect(busy.querySelectorAll('.working-dots i')).toHaveLength(3)
  })

  it('says it is restoring while the links come off', () => {
    renderPanel({ onLinks: () => {}, linksOn: false, linksBusy: true, linksStatus: 'ready' })
    const busy = screen.getByRole('button', { name: /interconnected links/ })
    expect(busy.textContent).toBe('Restoring...')
  })

  it('offers to hide them once they are on screen, with the count', () => {
    const onLinks = vi.fn()
    renderPanel({ onLinks, linksOn: true, linksStatus: 'ready', linksCount: 7 })
    expect(screen.getByText('7 links between papers')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hide interconnected links' }))
    expect(onLinks).toHaveBeenCalledWith(false)
  })

  it('keeps the label it had while busy, and changes it once the graph has settled', () => {
    const onLinks = () => {}
    // Shown, then hidden: the label stays "Hide" while the graph re-settles.
    const view = renderPanel({ onLinks, linksOn: true, linksStatus: 'ready', linksCount: 7 })
    view.rerender(
      <GraphControls {...makeProps({ onLinks, linksOn: false, linksBusy: true, linksCount: 0 })} />,
    )
    expect(screen.getByRole('button', { name: 'Hide interconnected links' })).toBeTruthy()
    view.rerender(<GraphControls {...makeProps({ onLinks, linksOn: false, linksCount: 0 })} />)
    expect(screen.getByRole('button', { name: 'Show interconnected links' })).toBeTruthy()
    // Asked for, the links arrive before the graph settles: still "Show".
    view.rerender(
      <GraphControls
        {...makeProps({
          onLinks,
          linksOn: true,
          linksBusy: true,
          linksStatus: 'ready',
          linksCount: 7,
        })}
      />,
    )
    expect(screen.getByRole('button', { name: 'Show interconnected links' })).toBeTruthy()
    view.rerender(
      <GraphControls
        {...makeProps({ onLinks, linksOn: true, linksStatus: 'ready', linksCount: 7 })}
      />,
    )
    expect(screen.getByRole('button', { name: 'Hide interconnected links' })).toBeTruthy()
  })

  it('retries after a failed lookup', () => {
    const onLinks = vi.fn()
    renderPanel({ onLinks, linksOn: true, linksStatus: 'error' })
    expect(screen.getByText('Couldn’t load them. Click to retry.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show interconnected links' }))
    expect(onLinks).toHaveBeenCalledWith(true)
  })
})
