// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A graph's bottom-center ⓘ: closed it shows nothing but the button; a click
 * pins its list open, one item per tip, skipping the falsy ones (a provider
 * caveat that doesn't apply); Esc closes it again. And it moves above the
 * find control's 🔍 once the footer's legend reaches the center, measured
 * with a stubbed ResizeObserver (jsdom has none) and stubbed boxes.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GraphHelp from '../../../src/graph/controls/GraphHelp'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/**
 * Render the ⓘ in a footer beside a legend whose right edge sits at
 * `legendRight`, in a 400px-wide footer (center at 200).
 *
 * @param legendRight The legend box's right edge, in px.
 * @returns The ⓘ's wrapper.
 */
function renderBesideLegend(legendRight: number): HTMLElement {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      /** Inert: the hook measures once on mount, which is what's tested. */
      observe() {}
      /** Inert. */
      disconnect() {}
    },
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box(
    this: Element,
  ) {
    const right = this.classList.contains('legend') ? legendRight : 400
    return { left: 0, right, width: right, top: 0, bottom: 0, height: 0 } as DOMRect
  })
  const { container } = render(
    <div className="graph-footer">
      <div className="legend" />
      <GraphHelp label="Graph help" tour="graph-help" tips={['Drag to pin']} />
    </div>,
  )
  return container.querySelector('[data-tour="graph-help"]') as HTMLElement
}

describe('GraphHelp', () => {
  it('lists its tips on a click, skipping falsy ones, and closes on Esc', () => {
    const { container } = render(
      <GraphHelp label="Graph help" tour="graph-help" tips={['Drag to pin', null, 'Esc clears']} />,
    )
    expect(container.querySelector('[data-tour="graph-help"]')).not.toBeNull()
    expect(screen.queryByRole('tooltip')).toBeNull()

    const button = screen.getByRole('button', { name: 'Graph help' })
    fireEvent.click(button)
    const items = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toEqual(['Drag to pin', 'Esc clears'])

    fireEvent.keyDown(button, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('stays centered while the legend leaves it room', () => {
    expect(renderBesideLegend(120).className).toBe('graph-help')
  })

  it('moves above the find control once the legend reaches the center', () => {
    expect(renderBesideLegend(180).className).toBe('graph-help above-find')
  })
})
