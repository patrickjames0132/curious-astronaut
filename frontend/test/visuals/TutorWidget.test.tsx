// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A visual asked of the tutor (v9.107.0): written, run, repaired once with the attempt
 * and what was wrong, and given up on with a notice and Try again if the repair fails too; Try
 * again and Regenerate ask afresh, past the cache. Refine (v9.108.0): the visual on screen, the
 * request and the earlier ones go to the tutor; versions stack with ← and →; a failed refinement
 * leaves the visual as it was; the version on screen is kept. Jobs (v10.1.0): checked by the
 * page's checker, carrying on with the view gone, busy for the card home while Nova works, a kept
 * visual shown without asking Nova, and a version that breaks mid-play repaired in place.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VisualDeclinedError } from '../../src/api/knowledge'

const writeWidget = vi.fn()
const keepWidget = vi.fn()
vi.mock('../../src/api/knowledge', async (importOriginal) => ({
  // The real error classes, so a decline is recognised (v10.4.0).
  ...(await importOriginal<typeof import('../../src/api/knowledge')>()),
  writeWidget: (...args: unknown[]) => writeWidget(...args),
  keepWidget: (...args: unknown[]) => keepWidget(...args),
}))
// The sandbox, stood in for: the checker's frames by buttons that report a
// verdict, the view's by one that breaks mid-play.
vi.mock('../../src/visuals/SandboxedWidget', () => ({
  default: ({
    source,
    title,
    onShown,
    onProblems,
  }: {
    source: string
    title: string
    onShown?: () => void
    onProblems: (problems: string[]) => void
  }) =>
    title === 'A visual being checked' ? (
      <div data-testid="checker" data-source={source}>
        <button type="button" onClick={onShown}>
          frame shows it
        </button>
        <button type="button" onClick={() => onProblems(['It has no title.'])}>
          frame refuses it
        </button>
      </div>
    ) : (
      <div data-testid="sandbox" data-source={source}>
        <button type="button" onClick={() => onProblems(['It threw: boom'])}>
          it breaks mid-play
        </button>
      </div>
    ),
}))

const { default: TutorWidget } = await import('../../src/visuals/TutorWidget')
const { default: VisualChecker } = await import('../../src/visuals/VisualChecker')
const { isBusy } = await import('../../src/tools/busy')
const { forgetVisual } = await import('../../src/visuals/jobs')

/** Each test's job, its own key; forgotten after it, as jobs outlive a render. */
let serial = 0
const used: string[] = []

/**
 * Show a visual, with the page's checker beside it.
 *
 * @param props The view's props, but its key.
 * @returns Its job's key and the render.
 */
function show(props: Omit<Parameters<typeof TutorWidget>[0], 'visualKey'>) {
  serial += 1
  const key = `test:${serial}`
  used.push(key)
  const view = render(
    <>
      <TutorWidget visualKey={key} {...props} />
      <VisualChecker />
    </>,
  )
  return { key, ...view }
}

afterEach(() => {
  cleanup()
  for (const key of used.splice(0)) forgetVisual(key)
  writeWidget.mockReset()
  keepWidget.mockReset()
})

/**
 * Wait for the checker to be given a source, and say it passed.
 *
 * @param source The source expected.
 */
async function showsUp(source: string) {
  const checker = await screen.findByTestId('checker')
  expect(checker.dataset.source).toBe(source)
  fireEvent.click(screen.getByText('frame shows it'))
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
    show({ concept: 'Momentum' })
    expect(screen.getByRole('status').textContent).toMatch(/Nova is drawing “Momentum”/)
    expect((await screen.findByTestId('checker')).dataset.source).toBe('return 1')

    fireEvent.click(screen.getByText('frame refuses it'))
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
    await waitFor(() => expect(screen.getByTestId('checker').dataset.source).toBe('return 2'))

    fireEvent.click(screen.getByText('frame refuses it'))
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
    show({ concept: 'Momentum' })
    expect(await screen.findByText('Nova couldn’t draw this — try again.')).toBeTruthy()
  })

  it('refines the visual on screen, stacking versions, and keeps the one shown', async () => {
    writeWidget
      .mockResolvedValueOnce('draft')
      .mockResolvedValueOnce('slower')
      .mockResolvedValueOnce('with a graph')
    show({ concept: 'MCMC' })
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
    show({ concept: 'MCMC' })
    await showsUp('draft')

    ask('add a graph')
    await waitFor(() => expect(screen.getByTestId('checker').dataset.source).toBe('broken'))
    fireEvent.click(screen.getByText('frame refuses it'))
    // The repair knows what the attempt was for.
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ previous: 'broken', request: 'add a graph' }),
      expect.anything(),
    )
    await waitFor(() => expect(screen.getByTestId('checker').dataset.source).toBe('still broken'))
    fireEvent.click(screen.getByText('frame refuses it'))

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

  it('says why when Nova declines a draft or a change, without a Try again (v10.4.0)', async () => {
    writeWidget.mockRejectedValueOnce(new VisualDeclinedError('“We” is not an idea to picture.'))
    show({ concept: 'We' })
    expect(await screen.findByText('Nova didn’t draw “We”.')).toBeTruthy()
    expect(screen.getByText('“We” is not an idea to picture.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    cleanup()

    writeWidget
      .mockResolvedValueOnce('draft')
      .mockRejectedValueOnce(new VisualDeclinedError('A visual can’t taste of anything.'))
    show({ concept: 'MCMC' })
    await showsUp('draft')
    ask('make it taste better')
    expect(
      await screen.findByText(/Nova didn’t make that change: “make it taste better”/),
    ).toBeTruthy()
    expect(screen.getByText('A visual can’t taste of anything.')).toBeTruthy()
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('regenerates as a new version, afresh', async () => {
    writeWidget.mockResolvedValueOnce('one').mockResolvedValueOnce('two')
    show({ concept: 'Momentum' })
    await showsUp('one')
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      { concept: 'Momentum', lesson: undefined, fresh: true },
      expect.anything(),
    )
    await showsUp('two')
    expect(label()).toBe('Version 2 of 2: Regenerated')
  })

  it('starts from a kept visual without asking Nova, and tells its keeper each version', async () => {
    const kept = vi.fn()
    writeWidget.mockResolvedValueOnce('slower')
    const { key } = show({ concept: 'MDP', initial: 'kept', onKept: kept })
    expect(screen.getByTestId('sandbox').dataset.source).toBe('kept')
    expect(writeWidget).not.toHaveBeenCalled()
    expect(screen.getByText('Kept')).toBeTruthy()
    expect(isBusy(key)).toBe(false)

    ask('make it slower')
    // Busy while Nova works: the card home's spinner.
    expect(isBusy(key)).toBe(true)
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'kept', request: 'make it slower' }),
      expect.anything(),
    )
    await showsUp('slower')
    expect(kept).toHaveBeenLastCalledWith('slower')
    expect(isBusy(key)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    expect(kept).toHaveBeenLastCalledWith('kept')
  })

  it('carries on with the view gone, checked all the same, and shows the result on return', async () => {
    let answer: (source: string) => void = () => undefined
    writeWidget.mockReturnValueOnce(new Promise<string>((resolve) => (answer = resolve)))
    serial += 1
    const key = `test:${serial}`
    used.push(key)
    const { rerender } = render(
      <>
        <TutorWidget visualKey={key} concept="Bayes" />
        <VisualChecker />
      </>,
    )
    rerender(<VisualChecker />)
    answer('drawn')
    await showsUp('drawn')
    expect(writeWidget).toHaveBeenCalledTimes(1)
    rerender(
      <>
        <TutorWidget visualKey={key} concept="Bayes" />
        <VisualChecker />
      </>,
    )
    expect(screen.getByTestId('sandbox').dataset.source).toBe('drawn')
    expect(writeWidget).toHaveBeenCalledTimes(1)
  })

  it('repairs the version on screen in place when it breaks mid-play', async () => {
    writeWidget.mockResolvedValueOnce('draft').mockResolvedValueOnce('mended')
    show({ concept: 'Bayes' })
    await showsUp('draft')
    fireEvent.click(screen.getByRole('button', { name: 'it breaks mid-play' }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ previous: 'draft', problems: ['It threw: boom'] }),
      expect.anything(),
    )
    await showsUp('mended')
    expect(screen.getByTestId('sandbox').dataset.source).toBe('mended')
    expect(label()).toBeUndefined()
  })

  it('stops a Regenerate or a change from the button that asked, keeping the visual', async () => {
    let regenerated: (source: string) => void = () => undefined
    writeWidget
      .mockResolvedValueOnce('draft')
      .mockReturnValueOnce(new Promise<string>((resolve) => (regenerated = resolve)))
      .mockReturnValueOnce(new Promise<string>(() => undefined))
    const { key } = show({ concept: 'Bayes' })
    await showsUp('draft')

    fireEvent.click(screen.getByRole('button', { name: '↻ Regenerate' }))
    expect(isBusy(key)).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Stop regenerating' }))
    expect(isBusy(key)).toBe(false)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByRole('button', { name: '↻ Regenerate' })).toBeTruthy()
    // What the stopped request sends back later is dropped.
    regenerated('late')
    await Promise.resolve()
    expect(screen.queryByTestId('checker')).toBeNull()
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')

    ask('add a graph')
    expect(screen.queryByRole('button', { name: 'Refine' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop refining' }))
    expect(isBusy(key)).toBe(false)
    expect(screen.getByRole('button', { name: 'Refine' })).toBeTruthy()
    expect(label()).toBeUndefined()
  })

  it('opens the code under Nova’s bar, before the visual, and offers ✕ when it is full screen', async () => {
    const close = vi.fn()
    writeWidget.mockResolvedValueOnce('draft')
    show({ concept: 'Bayes', onClose: close })
    await showsUp('draft')
    const code = document.querySelector('.vis-code-wrap')!
    expect(code.previousElementSibling!.classList.contains('vis-shell-bar')).toBe(true)
    // Mounted shut, so it can slide open, and shut again.
    expect(code.classList.contains('open')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Code' }))
    expect(code.classList.contains('open')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Hide code' }))
    expect(code.classList.contains('open')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Close full screen' }))
    expect(close).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull()
  })
})
