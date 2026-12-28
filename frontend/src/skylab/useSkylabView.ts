/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What Skylab lends Nova (v9.21.0, the Lab's stage 4): the note or notebook
 * on screen (`onScreen`), sent as it stands with the cell in focus, and the
 * paper its folder belongs to, which the server adds. Unlike every other
 * view it is a file, not a paper: its questions are tagged with the file
 * (`store/chats`' `skylabTag`), a click on the tag opens Skylab there, and
 * the router never places them elsewhere (`placeable: false`), where they'd
 * lose the file. An answer's changes wait in the file as proposals, each
 * from the moment its block is written, to accept or reject (`proposeAnswer`,
 * `proposals`). Its panel also points to the file's chats in other
 * explorations, and offers Accept all under the chat (`NovaAsides`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createElement, useMemo } from 'react'
import { streamAskSkylab, type CellEditEvent, type CellRunEvent, type Provider } from '../api'
import type { AssistantView } from '../assistant/views'
import { streamAnswer, type AssistantQuestion } from '../assistant/askAssistant'
import type { AppDispatch } from '../store'
import { skylabTag } from '../store/chats'
import { cellEdits, noteEdits } from './notebook/novaEdits'
import { propose } from './proposals'
import { EarlierChats, PendingBar } from './NovaAsides'
import { usePaperPlaces } from './openPaperRef'
import { existingSession } from './notebook/session'
import type { SkylabCells } from './onScreen'
import { fileOnScreen, useFileOnScreen } from './onScreen'
import RunModePicker from './RunModePicker'
import { runSettings, setRunSettings, useRunSettings } from './runSettings'

/**
 * Ask Nova about the file on screen in Skylab, tagged with it and with the
 * cell in focus (what an answer's "Replace cell" will change).
 *
 * @param request The question.
 * @returns The thunk; it settles when the answer has ended.
 */
export function askSkylab(request: AssistantQuestion) {
  return async (dispatch: AppDispatch): Promise<void> => {
    const file = fileOnScreen()
    if (!file) return
    const focus = file.focus?.() ?? null
    const tag = { ...skylabTag(file.path), ...(focus && { cellId: focus.id }) }
    // The blocks this answer has proposed, so one rejected mid-answer isn't
    // proposed again by the next token.
    const proposed = new Set<string>()
    // The cells Nova is running, by the number it ran them by: the id is
    // looked up once, at the start, so the run stays with its cell.
    const running = new Map<number, string>()
    // A note has nothing to run, so it always asks.
    const run = runSettings()
    const autonomous = !!file.cells && run.mode === 'autonomous'
    // In Autonomous the whole answer is work on the notebook (it may edit or
    // run a cell at any moment), so the notebook reads as running for all of
    // it, in the rail, the files and the card (Patrick, at review: nothing
    // spun while Nova worked, only while a cell ran), and what it changes is
    // reviewed together once it ends: Keep all or Revert all (step 4).
    const session = autonomous ? existingSession(file.path) : undefined
    // A question asked the moment the notebook opens (Skylab's hand-off,
    // 2026-12-27) can beat its kernel: wait for it, or Nova couldn't run.
    const kernel = file.kernel?.() ?? (session ? await session.ensureKernel() : null)
    const release = session ? session.beginNovaAnswer() : () => {}
    try {
      await dispatch(
        streamAnswer(
          tag,
          request,
          (body, handlers) =>
            streamAskSkylab(
              {
                ...body,
                file: file.path,
                content: file.content(),
                focus: focus?.index,
                kernel: kernel ?? undefined,
                runMode: autonomous ? 'autonomous' : 'ask',
                budget: autonomous ? run.budget : undefined,
              },
              {
                ...handlers,
                onCellRun: (run) => showNovaRun(file.path, run, running),
                onCellEdit: (edit) => applyNovaEdit(file.path, edit),
              },
            ),
          // Each block is proposed the moment its fence closes, while Nova is
          // still writing (Patrick: not only once the answer ends).
          file.cells || file.note
            ? { onProse: (prose) => proposeAnswer(file.path, prose, proposed) }
            : {},
        ),
      )
    } finally {
      release()
    }
  }
}

/**
 * Show one step of a cell Nova runs in the notebook it ran in, on screen or
 * not: the notebook's session holds it (`notebook/session`, stage 5), so a
 * run Nova makes after the reader has left the notebook still lands, saved,
 * with the card on the paper's page saying it's running.
 *
 * @param path The notebook the answer was asked about.
 * @param run The step: the cell, by the number Nova ran it by, and the event.
 * @param running The answer's runs so far: number to cell id.
 */
export function showNovaRun(path: string, run: CellRunEvent, running: Map<number, string>): void {
  const cells = existingSession(path)?.autonomousCells
  if (!cells) return
  if (run.event.type === 'start') {
    // By id, so a cell the reader moved since still gets its run; by the
    // number only for a notebook that sent no ids.
    const cellId = byId(cells, run.cell_id) ?? cells.idAt(run.cell)
    if (!cellId) return
    running.set(run.cell, cellId)
  }
  const cellId = running.get(run.cell)
  if (cellId) cells.novaRun(cellId, run.event)
}

/**
 * Make an edit Nova made in Autonomous mode (Skylab stage 5) in the notebook
 * it was made to, on screen or not (its session's): at once, as an edit
 * the notebook's Undo takes back, never as a proposal. The cell numbers
 * match the server's copy because the edits arrive, and are made, in order.
 *
 * @param path The notebook the answer was asked about.
 * @param edit The edit: a cell's source written, or a cell added.
 */
export function applyNovaEdit(path: string, edit: CellEditEvent): void {
  const cells = existingSession(path)?.autonomousCells
  if (!cells) return
  if (edit.operation === 'write') {
    const cellId = byId(cells, edit.cell_id) ?? cells.idAt(edit.cell)
    if (cellId) cells.replace(cellId, edit.source)
    return
  }
  // An insert lands after the cell it follows, by id, and takes the id the
  // server gave it, so Nova's later runs and edits of it find it.
  const id = edit.cell_id || undefined
  const afterId =
    edit.after_id === '' ? null : (byId(cells, edit.after_id) ?? cells.idAt(edit.cell - 1))
  if (afterId === null || (afterId === undefined && edit.cell === 1)) {
    // First: Nova's after=0, the way into an empty notebook.
    cells.insertFirst(edit.source, edit.cell_type, id)
  } else if (afterId) cells.insertAfter(afterId, edit.source, edit.cell_type, id)
}

/**
 * A cell by its id, if the notebook still has it.
 *
 * @param cells The notebook's cells.
 * @param cellId The id an event carries, if any.
 * @returns The id, or undefined when absent or gone.
 */
function byId(cells: SkylabCells, cellId: string | null | undefined): string | undefined {
  return cellId && cells.source(cellId) !== undefined ? cellId : undefined
}

/**
 * Propose an answer's labelled changes in the file it was asked about, as
 * Windsurf does (v9.21.0): each waits inline there, red and green, until
 * accepted or rejected (`proposals`). Called as the answer streams: a block
 * is proposed once its fence closes (only closed fences are read), so
 * Accept and Reject show while Nova is still writing. A notebook's cells
 * are found by number then: `cell=n` replaces one, `new after=n` waits
 * after one, and a bare `new` at the end (Patrick: under the cell in focus,
 * a trained agent's rendering landed near the top); a run of them keeps its
 * order. A note's `append` and `note` blocks wait in turn. Only while that
 * file is on screen; otherwise, and for unlabelled blocks, the answer's
 * buttons propose them.
 *
 * @param path The notebook or note the question was asked about.
 * @param prose The answer so far.
 * @param proposed The blocks this answer has already proposed; added to.
 */
export function proposeAnswer(
  path: string,
  prose: string,
  proposed: Set<string> = new Set(),
): void {
  const file = fileOnScreen()
  if (file?.path !== path) return
  const fresh = (code: string) => {
    if (proposed.has(code)) return false
    proposed.add(code)
    return true
  }
  if (file.cells) {
    const cells = file.cells
    for (const edit of cellEdits(prose)) {
      if (edit.target?.kind === 'insert') {
        const { after } = edit.target
        const afterId = after ? (cells.idAt(after) ?? null) : null
        if (fresh(edit.code))
          propose(path, edit.code, { kind: 'new-cell', afterId, cellType: edit.cellType })
      } else if (edit.target?.kind === 'replace') {
        const cellId = cells.idAt(edit.target.number)
        const before = cellId ? cells.source(cellId) : undefined
        if (cellId && before !== undefined && before !== edit.code && fresh(edit.code))
          propose(path, edit.code, { kind: 'cell', cellId })
      }
    }
  } else if (file.note) {
    for (const edit of noteEdits(prose))
      if (edit.target && fresh(edit.text))
        propose(path, edit.text, { kind: 'note', mode: edit.target })
  }
}

/**
 * Skylab's view, while Skylab is the view on screen.
 *
 * @param open Whether Skylab is open.
 * @param provider The shell's provider, for the searches an answer makes.
 * @returns The view, or null when Skylab isn't open.
 */
export function useSkylabView(open: boolean, provider: Provider): AssistantView | null {
  const file = useFileOnScreen()
  // The places its answers name ("Section 4.2") link into the paper's
  // Reader while the file sits in a paper's folder.
  const openPlace = usePaperPlaces(file?.path ?? null)
  const { mode } = useRunSettings()
  return useMemo<AssistantView | null>(() => {
    if (!open) return null
    const tag = file ? skylabTag(file.path) : { ...skylabTag(''), title: 'Skylab' }
    const notebook = !!file?.cells
    // A note has nothing to run: the mode is a notebook's alone.
    const autonomous = notebook && mode === 'autonomous'
    return {
      tool: 'skylab',
      tag,
      provider,
      available: !!file,
      placeable: false,
      ask: askSkylab,
      notice: file ? createElement(EarlierChats, { path: file.path, name: tag.title }) : undefined,
      openPlace: openPlace ?? undefined,
      footer: file ? createElement(PendingBar, { path: file.path }) : undefined,
      barControl: notebook ? (popover) => createElement(RunModePicker, popover) : undefined,
      onShiftTab: notebook
        ? () => setRunSettings({ mode: autonomous ? 'ask' : 'autonomous' })
        : undefined,
      copy: {
        hint: autonomous
          ? 'Ask Nova about this notebook, or to build a step of the paper: it edits the ' +
            'notebook and runs the cells itself, fixing what fails, and each change shows ' +
            'as a step of its answer. When it’s done, Keep all or Revert all decides what stays. ' +
            'Shift+Tab switches back to Accept ' +
            'edits; ▷ in the bar also sets how much one answer may run.'
          : 'Ask Nova about this ' +
            (notebook ? 'notebook' : 'note') +
            ': why a cell fails, how a step of the paper becomes code, what an output means. ' +
            'Its changes wait in the ' +
            (notebook ? 'notebook' : 'note') +
            ', in red and green, until you accept or reject them, there or under its answer; ' +
            'nothing runs until you run it' +
            (notebook ? ' (Shift+Tab, or ▷ in the bar, lets Nova run cells itself).' : '.'),
        context: file
          ? `Asking about ${tag.title}` +
            (notebook
              ? `, from the cell you’re in · ${autonomous ? 'Autonomous' : 'Accept edits'} (⇧Tab)`
              : '')
          : 'Open a note or notebook to ask Nova about it',
        tip:
          'Nova reads the note or notebook as it stands on screen, and the paper or library ' +
          'source whose folder it’s in. Highlight a passage, a line of code or an output for Explain, Simplify or ' +
          'Chat. On an error, Fix with Nova asks why the cell failed. ' +
          (autonomous
            ? 'In Autonomous it edits and runs the notebook itself, within the budget set ' +
              'under ▷; when it’s done, Keep all or Revert all decides what stays (Undo takes one edit back). '
            : 'Its changes are proposals: Accept or Reject each in the file or under the ' +
              'answer, and Undo one accepted. ') +
          'A section, equation or figure of the paper it names is a link into the ' +
          'paper’s Reader (a library source’s opens its Reader). It talks in the chat you were last in (switch it under the title).',
        placeholder: file
          ? `Ask Nova about ${tag.title}…`
          : 'Open a note or notebook to ask Nova about it',
        className: 'skylab-assistant',
      },
    }
  }, [file, open, provider, openPlace, mode])
}
