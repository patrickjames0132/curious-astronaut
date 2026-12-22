// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A widget asked of the tutor (v9.107.0): written, run, repaired once with the attempt and
 * what was wrong, and given up on with a notice and Try again if the repair fails too; Try again
 * and Regenerate ask afresh, past the cache.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const writeWidget = vi.fn()
vi.mock('../../src/api/knowledge', () => ({
  writeWidget: (...args: unknown[]) => writeWidget(...args),
}))
// The sandbox, stood in for by buttons that report its verdict.
vi.mock('../../src/visuals/SandboxedWidget', () => ({
  default: ({
    source,
    onShown,
    onProblems,
  }: {
    source: string
    onShown: () => void
    onProblems: (problems: string[]) => void
  }) => (
    <div data-testid="sandbox" data-source={source}>
      <button type="button" onClick={onShown}>
        frame shows it
      </button>
      <button type="button" onClick={() => onProblems(['It has no title.'])}>
        frame refuses it
      </button>
    </div>
  ),
}))

const { default: TutorWidget } = await import('../../src/visuals/TutorWidget')

afterEach(() => {
  cleanup()
  writeWidget.mockReset()
})

describe('TutorWidget', () => {
  it('repairs a refused widget once, then gives up with a notice', async () => {
    writeWidget.mockResolvedValueOnce('return 1').mockResolvedValueOnce('return 2')
    render(<TutorWidget concept="Momentum" />)
    expect(screen.getByRole('status').textContent).toMatch(/Nova is drawing “Momentum”/)
    expect((await screen.findByTestId('sandbox')).dataset.source).toBe('return 1')

    fireEvent.click(screen.getByRole('button', { name: 'frame refuses it' }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      {
        concept: 'Momentum',
        lesson: undefined,
        previous: 'return 1',
        problems: ['It has no title.'],
      },
      expect.anything(),
    )
    expect((await screen.findByTestId('sandbox')).dataset.source).toBe('return 2')

    fireEvent.click(screen.getByRole('button', { name: 'frame refuses it' }))
    expect(screen.getByText('Nova couldn’t draw “Momentum”.')).toBeTruthy()
    expect(screen.queryByTestId('sandbox')).toBeNull()
    expect(writeWidget).toHaveBeenCalledTimes(2)

    writeWidget.mockResolvedValueOnce('return 3')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect((await screen.findByTestId('sandbox')).dataset.source).toBe('return 3')
    // Try again must not get the cached (broken) one back.
    expect(writeWidget).toHaveBeenLastCalledWith(
      { concept: 'Momentum', lesson: undefined, fresh: true },
      expect.anything(),
    )
  })

  it('regenerates a shown visual afresh', async () => {
    writeWidget.mockResolvedValueOnce('return 1').mockResolvedValueOnce('return 2')
    render(<TutorWidget concept="Momentum" />)
    await screen.findByTestId('sandbox')
    expect(screen.queryByRole('button', { name: /Regenerate/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'frame shows it' }))
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    expect(screen.getByRole('status').textContent).toMatch(/Nova is drawing/)
    expect((await screen.findByTestId('sandbox')).dataset.source).toBe('return 2')
    expect(writeWidget).toHaveBeenLastCalledWith(
      { concept: 'Momentum', lesson: undefined, fresh: true },
      expect.anything(),
    )
  })

  it('shows the tutor’s error when it can’t write one', async () => {
    writeWidget.mockRejectedValueOnce(new Error('Nova couldn’t draw this — try again.'))
    render(<TutorWidget concept="Momentum" />)
    expect(await screen.findByText('Nova couldn’t draw this — try again.')).toBeTruthy()
  })
})
