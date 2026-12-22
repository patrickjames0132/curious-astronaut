// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The lightbox goes to the shell's figure layer (the middle area) when there is
 * one, and over the whole window when there isn't (v8.38.0). Its label and credit lead where
 * the card's do, closing it as they go (v9.68.0).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'
import { store } from '../../src/store'
import Lightbox from '../../src/figures/Lightbox'
import { SOURCE_OPEN_EVENT, type SourceOpen } from '../../src/library/sourceRequest'
import { FigureLayerContext } from '../../src/figures/figureLayer'

afterEach(cleanup)

const FIGURE = { image: '/fig.png', caption: 'A caption.', title: null, label: 'Figure 2' }

it('portals into the figure layer, sized to it, when the shell provides one', () => {
  const layer = document.createElement('div')
  document.body.append(layer)
  const { container } = render(
    <FigureLayerContext.Provider value={layer}>
      <div className="docked-tool">
        <Lightbox figure={FIGURE} onClose={() => {}} />
      </div>
    </FigureLayerContext.Provider>,
  )
  const dialog = screen.getByRole('dialog', { name: 'Enlarged figure' })
  expect(layer.contains(dialog)).toBe(true)
  expect(container.contains(dialog)).toBe(false)
  expect(dialog.classList.contains('in-layer')).toBe(true)
  layer.remove()
})

it('covers the window where there is no layer', () => {
  const { container } = render(<Lightbox figure={FIGURE} onClose={() => {}} />)
  const dialog = screen.getByRole('dialog', { name: 'Enlarged figure' })
  expect(container.contains(dialog)).toBe(true)
  expect(dialog.classList.contains('in-layer')).toBe(false)
})

it('leads from its label and credit to the source, closing as it goes (v9.68.0)', () => {
  const opened = vi.fn()
  const listener = (event: Event) => opened((event as CustomEvent<SourceOpen>).detail)
  window.addEventListener(SOURCE_OPEN_EVENT, listener)
  const onClose = vi.fn()
  render(
    <Provider store={store}>
      <Lightbox
        figure={{ ...FIGURE, title: 'My Textbook', link: '/api/sources/s1/pdf#page=4&box=1,2,3,4' }}
        onClose={onClose}
      />
    </Provider>,
  )
  fireEvent.click(screen.getByRole('link', { name: 'Figure 2' }))
  fireEvent.click(screen.getByRole('link', { name: 'My Textbook' }))
  window.removeEventListener(SOURCE_OPEN_EVENT, listener)
  expect(onClose).toHaveBeenCalledTimes(2)
  expect(opened).toHaveBeenCalledWith({ sourceId: 's1', page: 4, box: [1, 2, 3, 4] })
})

it('keeps a figure with no link plain', () => {
  render(<Lightbox figure={FIGURE} onClose={() => {}} />)
  expect(screen.queryByRole('link')).toBeNull()
})
