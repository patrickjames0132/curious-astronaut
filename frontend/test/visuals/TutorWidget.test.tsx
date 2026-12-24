// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A visual asked of the tutor (v9.107.0): written, run, repaired once with the attempt
 * and what was wrong, and given up on with a notice and Try again if the repair fails too; Try
 * again and Regenerate ask afresh, past the cache. The conversation (v10.9.0, after v9.108.0's
 * Refine): the visual on screen, the message and what was said go to the tutor; a change is a
 * reply with a version chip, a question an answer in words; versions are only ever added, and
 * stack with ← and →; a failed change leaves the visual as it was, said in the thread with Try
 * again; the version on screen is kept, and the conversation with its last versions. Jobs (v10.1.0): checked by the
 * page's checker, carrying on with the view gone, busy for the card home while Nova works, a kept
 * visual shown without asking Nova, and a version that breaks mid-play repaired in place.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VisualDeclinedError } from '../../src/api/knowledge'

const writeWidget = vi.fn()
const talkAboutWidget = vi.fn()
const keepWidget = vi.fn()
vi.mock('../../src/api/knowledge', async (importOriginal) => ({
  // The real error classes, so a decline is recognised (v10.4.0).
  ...(await importOriginal<typeof import('../../src/api/knowledge')>()),
  writeWidget: (...args: unknown[]) => writeWidget(...args),
  talkAboutWidget: (...args: unknown[]) => talkAboutWidget(...args),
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
  talkAboutWidget.mockReset()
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
 * Say something to Nova in the box at the foot.
 *
 * @param message What to say.
 */
function ask(message: string) {
  fireEvent.change(screen.getByRole('textbox', { name: /What to say to Nova/ }), {
    target: { value: message },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}

/**
 * The conversation, line by line, as the thread shows it.
 *
 * @returns Each line's text.
 */
function thread(): string[] {
  return [...document.querySelectorAll('.vis-thread > .vis-line')].map((line) => {
    // Each piece of text, spaced, as the eye reads the line.
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    const pieces: string[] = []
    while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '')
    return pieces.join(' ').replace(/\s+/g, ' ').trim()
  })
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
  it('stops a first draft from its bar, and draws it again on asking (v10.11.0)', async () => {
    writeWidget.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce('return 1')
    show({ concept: 'Momentum' })
    fireEvent.click(screen.getByRole('button', { name: 'Stop drawing' }))
    expect(screen.getByText(/Stopped before Nova drew “Momentum”/)).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '✦ Draw it' }))
    expect(screen.getByRole('status').textContent).toMatch(/Nova is drawing/)
    expect((await screen.findByTestId('checker')).dataset.source).toBe('return 1')
  })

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
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()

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

  it('talks about the visual on screen: a change makes a version, a question an answer', async () => {
    writeWidget.mockResolvedValueOnce('draft')
    talkAboutWidget
      .mockResolvedValueOnce({ source: 'slower', reply: 'I slowed each step.' })
      .mockResolvedValueOnce({ source: null, reply: 'Because the steps shrink.' })
      .mockResolvedValueOnce({ source: 'with a graph', reply: '' })
    const chat = vi.fn()
    show({ concept: 'MCMC', onChat: chat })
    await showsUp('draft')
    expect(label()).toBeUndefined()
    expect(thread()).toEqual([])

    ask('make it slower')
    // Nova's reply waits in the thread, not on the bar's status line.
    expect(screen.getByRole('status').textContent).toMatch(/Thinking it over…/)
    expect(document.querySelector('.vis-shell-status')).toBeNull()
    expect(talkAboutWidget).toHaveBeenLastCalledWith(
      {
        concept: 'MCMC',
        lesson: undefined,
        current: 'draft',
        request: 'make it slower',
        conversation: [],
        onScreen: undefined,
      },
      expect.anything(),
    )
    await waitFor(() => expect(screen.getByTestId('checker').dataset.source).toBe('slower'))
    expect(screen.getByRole('status').textContent).toMatch(/Checking the change/)
    await showsUp('slower')
    expect(label()).toBe('Version 2 of 2: make it slower')
    expect(thread()).toEqual(['make it slower', '✦ I slowed each step. v2'])
    expect(keepWidget).toHaveBeenLastCalledWith({
      concept: 'MCMC',
      lesson: undefined,
      source: 'slower',
    })

    ask('why does it settle?')
    expect(talkAboutWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({
        current: 'slower',
        onScreen: '2 of 2',
        conversation: [
          { from: 'reader', text: 'make it slower', version: undefined },
          { from: 'nova', text: 'I slowed each step.', version: 2 },
        ],
      }),
      expect.anything(),
    )
    await waitFor(() => expect(thread()).toContain('✦ Because the steps shrink.'))
    expect(screen.queryByTestId('checker')).toBeNull()
    expect(label()).toBe('Version 2 of 2: make it slower')

    // Back to the first draft, then a change from it: versions are only ever added.
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    expect(label()).toBe('Version 1 of 2: First draft')
    expect(keepWidget).toHaveBeenLastCalledWith({
      concept: 'MCMC',
      lesson: undefined,
      source: 'draft',
    })
    ask('add a graph beside it')
    expect(talkAboutWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'draft', onScreen: '1 of 2' }),
      expect.anything(),
    )
    await showsUp('with a graph')
    expect(label()).toBe('Version 3 of 3: add a graph beside it')
    expect(thread().at(-1)).toBe('✦ I changed it. v3')

    // A reply's chip shows its version.
    fireEvent.click(screen.getByRole('button', { name: 'v2' }))
    expect(screen.getByTestId('sandbox').dataset.source).toBe('slower')
    expect(label()).toBe('Version 2 of 3: make it slower')

    // The conversation goes to its keeper, with the versions.
    const saved = chat.mock.lastCall![0]
    expect(saved.versions.map((version: { id: number }) => version.id)).toEqual([1, 2, 3])
    expect(saved.messages).toHaveLength(6)
  })

  it('leaves the visual as it was when a change fails, said in the thread, and tries it again', async () => {
    writeWidget.mockResolvedValueOnce('draft').mockResolvedValueOnce('still broken')
    talkAboutWidget
      .mockResolvedValueOnce({ source: 'broken', reply: 'I added a graph.' })
      .mockResolvedValueOnce({ source: 'graph', reply: 'I added a graph.' })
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

    expect(thread().at(-1)).toMatch(/^✦ I couldn’t make that change. The visual is as it was./)
    expect(thread().at(-1)).toMatch(/It has no title./)
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')
    expect(keepWidget).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    // The message is sent again, not added again.
    expect(talkAboutWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'draft', request: 'add a graph' }),
      expect.anything(),
    )
    await showsUp('graph')
    expect(label()).toBe('Version 2 of 2: add a graph')
    expect(thread().filter((line) => line === 'add a graph')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('says why when Nova declines a draft, without a Try again (v10.4.0); a change it says no to is a reply', async () => {
    writeWidget.mockRejectedValueOnce(new VisualDeclinedError('“We” is not an idea to picture.'))
    show({ concept: 'We' })
    expect(await screen.findByText('Nova didn’t draw “We”.')).toBeTruthy()
    expect(screen.getByText('“We” is not an idea to picture.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    cleanup()

    writeWidget.mockResolvedValueOnce('draft')
    talkAboutWidget.mockResolvedValueOnce({
      source: null,
      reply: 'A visual can’t taste of anything.',
    })
    show({ concept: 'MCMC' })
    await showsUp('draft')
    ask('make it taste better')
    await waitFor(() => expect(thread().at(-1)).toBe('✦ A visual can’t taste of anything.'))
    expect(screen.getByTestId('sandbox').dataset.source).toBe('draft')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('offers what Nova would draw instead, a button away (v10.15.0)', async () => {
    writeWidget
      .mockRejectedValueOnce(
        new VisualDeclinedError('It’s a grid of sample photos.', 'the training curve'),
      )
      .mockResolvedValueOnce('curve')
    show({ concept: 'Samples', figure: '/api/figures/abc', brief: 'Samples.' })
    expect(await screen.findByText('It’s a grid of sample photos.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Try the suggestion/ }))
    expect(writeWidget).toHaveBeenLastCalledWith(
      {
        concept: 'Samples',
        lesson: undefined,
        figure: '/api/figures/abc',
        brief: 'Samples.',
        request: 'the training curve',
      },
      expect.anything(),
    )
    // A draft, so its Stop is the bar's.
    expect(screen.getByRole('button', { name: 'Stop drawing' })).toBeTruthy()
    expect((await screen.findByTestId('checker')).dataset.source).toBe('curve')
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
    expect(thread()).toEqual(['✦ Drew it afresh. v2'])
  })

  it('starts from a kept visual without asking Nova, and tells its keeper each version', async () => {
    const kept = vi.fn()
    talkAboutWidget.mockResolvedValueOnce({ source: 'slower', reply: 'Slower now.' })
    const { key } = show({ concept: 'MDP', initial: 'kept', onKept: kept })
    expect(screen.getByTestId('sandbox').dataset.source).toBe('kept')
    expect(writeWidget).not.toHaveBeenCalled()
    expect(screen.getByText('Kept')).toBeTruthy()
    expect(isBusy(key)).toBe(false)

    ask('make it slower')
    // Busy while Nova works: the card home's spinner.
    expect(isBusy(key)).toBe(true)
    expect(talkAboutWidget).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: 'kept', request: 'make it slower' }),
      expect.anything(),
    )
    await showsUp('slower')
    expect(kept).toHaveBeenLastCalledWith('slower')
    expect(isBusy(key)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }))
    expect(kept).toHaveBeenLastCalledWith('kept')
  })

  it('brings back a kept conversation, its versions and the one on screen', () => {
    const chat = {
      versions: [
        { id: 3, source: 'three', request: 'slower', label: 'slower' },
        { id: 4, source: 'four', request: 'bigger', label: 'bigger' },
      ],
      messages: [
        { id: 1, from: 'nova' as const, text: 'I drew the first.', version: 1 },
        { id: 2, from: 'reader' as const, text: 'slower' },
        { id: 3, from: 'nova' as const, text: 'Slower now.', version: 3 },
      ],
    }
    show({ concept: 'MDP', initial: 'three', chat })
    expect(screen.getByTestId('sandbox').dataset.source).toBe('three')
    expect(label()).toBe('Version 3 of 4: slower')
    expect(thread()).toEqual(['✦ I drew the first. v1', 'slower', '✦ Slower now. v3'])
    // A version the saved conversation no longer keeps: its chip can't show it.
    expect((screen.getByRole('button', { name: 'v1' }) as HTMLButtonElement).disabled).toBe(true)
    expect(writeWidget).not.toHaveBeenCalled()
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
    talkAboutWidget.mockReturnValueOnce(new Promise(() => undefined))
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
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop Nova’s reply' }))
    expect(isBusy(key)).toBe(false)
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy()
    expect(label()).toBeUndefined()
    expect(thread()).toEqual(['✦ Stopped.', 'add a graph', '✦ Stopped.'])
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
