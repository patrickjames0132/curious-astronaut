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
 * lose the file. A finished answer's changes wait in the file as proposals,
 * to accept or reject (`proposeAnswer`, `proposals`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useMemo } from 'react'
import { streamAskSkylab, type Provider } from '../api'
import type { AssistantView } from '../assistant/views'
import { streamAnswer, type AssistantQuestion } from '../assistant/askAssistant'
import type { AppDispatch } from '../store'
import { skylabTag } from '../store/chats'
import { cellEdits, noteEdits } from './notebook/novaEdits'
import { propose } from './proposals'
import { fileOnScreen, useFileOnScreen } from './onScreen'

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
    await dispatch(
      streamAnswer(
        tag,
        request,
        (body, handlers) =>
          streamAskSkylab(
            { ...body, file: file.path, content: file.content(), focus: focus?.index },
            handlers,
          ),
        file.cells || file.note
          ? { onCompleted: (prose) => proposeAnswer(file.path, prose, focus?.id ?? null) }
          : {},
      ),
    )
  }
}

/**
 * Propose a finished answer's labelled changes in the file it was asked
 * about, as Windsurf does (v9.21.0): each waits inline there, red and green,
 * until accepted or rejected (`proposals`). A notebook's `cell=n` blocks are
 * found by number now, before any is accepted; its `new` blocks wait after
 * the cell the question was asked from, in order. A note's `append` and
 * `note` blocks wait in turn. Only while that file is still on screen;
 * otherwise, and for unlabelled blocks, the answer's buttons propose them.
 *
 * @param path The notebook or note the question was asked about.
 * @param prose The finished answer.
 * @param focusId The cell it was asked from: where new cells go.
 */
export function proposeAnswer(path: string, prose: string, focusId: string | null): void {
  const file = fileOnScreen()
  if (file?.path !== path) return
  if (file.cells) {
    const cells = file.cells
    const afterId = focusId && cells.number(focusId) > 0 ? focusId : null
    for (const edit of cellEdits(prose)) {
      if (edit.target?.kind === 'insert')
        propose(path, edit.code, { kind: 'new-cell', afterId, cellType: edit.cellType })
      else if (edit.target?.kind === 'replace') {
        const cellId = cells.idAt(edit.target.number)
        const before = cellId ? cells.source(cellId) : undefined
        if (cellId && before !== undefined && before !== edit.code)
          propose(path, edit.code, { kind: 'cell', cellId })
      }
    }
  } else if (file.note) {
    for (const edit of noteEdits(prose))
      if (edit.target) propose(path, edit.text, { kind: 'note', mode: edit.target })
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
  return useMemo<AssistantView | null>(() => {
    if (!open) return null
    const tag = file ? skylabTag(file.path) : { ...skylabTag(''), title: 'Skylab' }
    const notebook = !!file?.cells
    return {
      tool: 'skylab',
      tag,
      provider,
      available: !!file,
      placeable: false,
      ask: askSkylab,
      copy: {
        hint:
          'Ask Nova about this ' +
          (notebook ? 'notebook' : 'note') +
          ': why a cell fails, how a step of the paper becomes code, what an output means. ' +
          'Its changes wait in the ' +
          (notebook ? 'notebook' : 'note') +
          ', in red and green, until you accept or reject them, there or under its answer; ' +
          'nothing runs until you run it.',
        context: file
          ? `Asking about ${tag.title}${notebook ? ', from the cell you’re in' : ''}`
          : 'Open a note or notebook to ask Nova about it',
        tip:
          'Nova reads the note or notebook as it stands on screen, and the paper whose folder ' +
          'it’s in. On an error, Fix with Nova asks why the cell failed. Its changes are ' +
          'proposals: Accept or Reject each in the file or under the answer, and Undo one ' +
          'accepted. It talks in the chat you were last in (switch it under the title).',
        placeholder: file
          ? `Ask Nova about ${tag.title}…`
          : 'Open a note or notebook to ask Nova about it',
        className: 'skylab-assistant',
      },
    }
  }, [file, open, provider])
}
