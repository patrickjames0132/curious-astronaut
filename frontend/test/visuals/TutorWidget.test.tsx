// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A visual asked of the tutor (v9.107.0): written, run, repaired once with the attempt
 * and what was wrong, and given up on with a notice and Try again if the repair fails too; Try
 * again and Regenerate ask afresh, past the cache. Refine (v9.108.0): the visual on screen, the
 * request and the earlier ones go to the tutor; versions stack with ← and →; a failed refinement
 * leaves the visual as it was; the version on screen is kept.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const writeWidget = vi.fn()
const keepWidget = vi.fn()
vi.mock('../../src/api/knowledge', () => ({
  writeWidget: (...args: unknown[]) => writeWidget(...args),
  keepWidget: (...args: unknown[]) => keepWidget(...args),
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
  keepWidget.mockReset()
})

/**
 * Wait for the sandbox to be given a source, and say it showed it.
 *
 * @param source The source expected.
 */
async function showsUp(source: string) {
  await screen.findByText((_, element) => element?.getAttribute('data-source') === source)
  fireEvent.click(screen.getByRole('button', { name: 'frame shows it' }))
}

/**
 * Ask for a change in the Refine box.
 *
 * @param request What to change.
 */
function ask(request: string) {
  fireEvent.change(screen.getByRole('textbox', { name: /What Nova should change/ }), {
    target: { value: request },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Refine' }))
}

/**
 * Where the versions stand, read off Nova's bar.
 *
 * @returns "Version 2 of 3: its label", or undefined while there is one version.
 */
function label(): string | undefined {
  const count = document.querySelector('.vis-pager-count')?.getAttribute('title')
  const named = document.querySelector('.vis-shell-label')?.textContent?.replace(/[“”]/g, '')
  return count ? `${count}: ${named}` : undefined
}

describe('TutorWidget', () => {
  it('repairs a refused draft once, then gives up with a notice; Try again asks afresh', async () => {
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
        request: undefined,
      },
      expect.anything(),
    )
    expect((await screen.findByTestId('sandbox')).dataset.source).toBe('return 2')

    fireEvent.click(screen.getByRole('button', { name: 'frame refuses it' }))
    expect(screen.getByText('Nova couldn’t draw “Momentum”.')).toBeTruthy()
    expect(screen.queryByTestId('sandbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Refine' })).toBeNull()

    writeWidget.mockResolvedValueOnce('return 3')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await showsUp('return 3')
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

  it('refines the visual on screen, stacking versions, and keeps the one shown', async () => {
    writeWidget
      .mockResolvedValueOnce('draft')
      .mockResolvedValueOnce('slower')
      .mockResolvedValueOnce('with a graph')
    render(<TutorWidget concept="MCMC" />)
    await showsUp('draft')
    expect(label()).toBeUndefined()

    ask('make it slower')
    expect(screen.getByRole('status').textContent).toMatch(/Nova is changing it: “make it slower”/)
    expect(writeWidget).toHaveBeenLastCalledWith(
      {
        concept: 'MCMC',
        lesson: undefined,
        current: 'draft',
        request: 'make it slower',
        earlier: [],
      },
      expect.anything(),
    )
    await showsUp('slower')
    expect(label()).toBe('Version 2 of 2: make it slower')
    expect(keepWidget).toHaveBeenLastCalledWith({
      concept: 'MCMC',
      lesson: undefined,
      source: 'slower',
    })

    ask('add a graph beside it')
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'slower', earlier: ['make it slower'] }),
      expect.anything(),
    )
    await showsUp('with a graph')
    expect(label()).toBe('Version 3 of 3: add a graph beside it')

    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    expect(label()).toBe('Version 1 of 3: First draft')
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')
    expect(keepWidget).toHaveBeenLastCalledWith({
      concept: 'MCMC',
      lesson: undefined,
      source: 'draft',
    })
    expect(
      (screen.getByRole('button', { name: 'Previous version' }) as HTMLButtonElement).disabled,
    ).toBe(true)

    // A change made from an earlier version drops the ones after it.
    writeWidget.mockResolvedValueOnce('bigger')
    ask('make it bigger')
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'draft', earlier: [] }),
      expect.anything(),
    )
    await showsUp('bigger')
    expect(label()).toBe('Version 2 of 2: make it bigger')
  })

  it('leaves the visual as it was when a refinement fails, and tries it again on request', async () => {
    writeWidget
      .mockResolvedValueOnce('draft')
      .mockResolvedValueOnce('broken')
      .mockResolvedValueOnce('still broken')
    render(<TutorWidget concept="MCMC" />)
    await showsUp('draft')

    ask('add a graph')
    await screen.findByText((_, element) => element?.getAttribute('data-source') === 'broken')
    fireEvent.click(screen.getByRole('button', { name: 'frame refuses it' }))
    // The repair knows what the attempt was for.
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ previous: 'broken', request: 'add a graph' }),
      expect.anything(),
    )
    await screen.findByText((_, element) => element?.getAttribute('data-source') === 'still broken')
    fireEvent.click(screen.getByRole('button', { name: 'frame refuses it' }))

    expect(screen.getByText(/Nova couldn’t make that change: “add a graph”/)).toBeTruthy()
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')
    expect(keepWidget).toHaveBeenCalledTimes(1)

    writeWidget.mockResolvedValueOnce('graph')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'draft', request: 'add a graph' }),
      expect.anything(),
    )
    await showsUp('graph')
    expect(label()).toBe('Version 2 of 2: add a graph')
  })

  it('regenerates as a new version, afresh', async () => {
    writeWidget.mockResolvedValueOnce('one').mockResolvedValueOnce('two')
    render(<TutorWidget concept="Momentum" />)
    await showsUp('one')
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      { concept: 'Momentum', lesson: undefined, fresh: true },
      expect.anything(),
    )
    await showsUp('two')
    expect(label()).toBe('Version 2 of 2: Regenerated')
  })
})
