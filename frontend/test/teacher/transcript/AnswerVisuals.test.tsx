// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: An answer's interactive visuals (v10.11.0): each under a credit naming the figure
 * it was rebuilt from, drawn as a visual job that sends the figure and Nova's brief to the
 * visualizer, and shown at once, with no call, from the version kept on the turn.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import transcript from '../../../src/store/transcript'

const writeWidget = vi.fn()
vi.mock('../../../src/api/knowledge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/api/knowledge')>()),
  writeWidget: (...args: unknown[]) => writeWidget(...args),
  keepWidget: vi.fn(),
}))
vi.mock('../../../src/visuals/SandboxedWidget', () => ({
  default: ({ source }: { source: string }) => <div data-testid="sandbox" data-source={source} />,
}))

const { default: AnswerVisuals } = await import('../../../src/teacher/transcript/AnswerVisuals')
const { forgetVisual } = await import('../../../src/visuals/jobs')

/**
 * Render the visuals in a store, as the chat does.
 *
 * @param visuals The turn's visuals.
 */
function show(visuals: Parameters<typeof AnswerVisuals>[0]['visuals'], onBubble = vi.fn()) {
  const store = configureStore({ reducer: { transcript } })
  render(
    <Provider store={store}>
      {/* The answer's bubble, which lights what the answer cited on a click. */}
      <div onClick={onBubble} onMouseUp={onBubble}>
        <AnswerVisuals visuals={visuals} />
      </div>
    </Provider>,
  )
}

afterEach(() => {
  cleanup()
  forgetVisual('chat-visual:a')
  forgetVisual('chat-visual:b')
  writeWidget.mockReset()
})

describe('AnswerVisuals', () => {
  it('asks the visualizer with the figure and Nova’s brief, under a credit', () => {
    writeWidget.mockReturnValue(new Promise(() => undefined))
    show([
      {
        id: 'a',
        concept: 'The network',
        brief: 'Its layers, stepped.',
        figure: '/api/figures/abc',
        label: 'Figure 2',
        title: 'Playing Atari',
      },
    ])
    expect(screen.getByText(/Rebuilt from Figure 2 of “Playing Atari”/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /original/ }).getAttribute('href')).toBe(
      '/api/figures/abc',
    )
    expect(writeWidget).toHaveBeenCalledWith(
      expect.objectContaining({
        concept: 'The network',
        figure: '/api/figures/abc',
        brief: 'Its layers, stepped.',
      }),
      expect.anything(),
    )
  })

  it('shows a kept version at once, crediting a boxed figure, with no call', () => {
    show([
      { id: 'b', concept: 'Q', brief: '', figure: '/api/figures/def', kept: 'export default 1' },
    ])
    expect(screen.getByText(/Rebuilt from the figure you boxed/)).toBeTruthy()
    expect(screen.getByTestId('sandbox').dataset.source).toBe('export default 1')
    expect(writeWidget).not.toHaveBeenCalled()
  })

  it('opens full screen with ⤢ and closes with ✕, and keeps its clicks from the bubble', () => {
    const bubble = vi.fn()
    show(
      [{ id: 'b', concept: 'Q', brief: '', figure: '/api/figures/def', kept: 'export default 1' }],
      bubble,
    )
    const bar = document.querySelector('.vis-shell-bar') as HTMLElement
    fireEvent.mouseUp(bar)
    fireEvent.click(bar)
    expect(bubble).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(screen.getByRole('dialog', { name: 'Interactive visual: Q' })).toBeTruthy()
    // Inside the modal, a click still stops short of the bubble.
    fireEvent.click(screen.getByRole('dialog'))
    expect(bubble).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close full screen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('draws nothing for a turn without visuals', () => {
    show(undefined)
    expect(document.querySelector('.chat-visuals')).toBeNull()
  })
})
