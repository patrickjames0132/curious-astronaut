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
 * lose the file. Under the "Automatic" setting a finished answer's code is
 * made into the notebook's cells (`applyIfAutomatic`, `notebook/novaEdits`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useMemo } from 'react'
import { getSettings, streamAskSkylab, type NovaEdits, type Provider } from '../api'
import type { AssistantView } from '../assistant/views'
import { streamAnswer, type AssistantQuestion } from '../assistant/askAssistant'
import type { AppDispatch } from '../store'
import { skylabTag } from '../store/chats'
import {
  applyEdits,
  applyNoteEdits,
  codeEdits,
  noteEdits,
  rememberApplied,
} from './notebook/novaEdits'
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
          ? { onCompleted: (prose) => void applyIfAutomatic(file.path, prose, focus?.id ?? null) }
          : {},
      ),
    )
  }
}

/**
 * Under the "Automatic" setting (`skylab.nova_edits`), make a finished
 * answer's edits to the notebook or note it was asked about, each with an
 * Undo under its block (a note's: only the blocks labelled `append` or
 * `note`). Only while that notebook is still the one on screen; otherwise,
 * and under "Ask first", the blocks keep their buttons. Never runs a cell.
 *
 * @param path The notebook or note the question was asked about.
 * @param prose The finished answer.
 * @param focusId The cell it was asked from: where new cells go.
 * @returns Once the edits are made, or found not to be wanted.
 */
export async function applyIfAutomatic(
  path: string,
  prose: string,
  focusId: string | null,
): Promise<void> {
  const notebook = /\.ipynb$/i.test(path)
  const cellEdits = notebook ? codeEdits(prose) : []
  const textEdits = notebook ? [] : noteEdits(prose).filter((edit) => edit.target)
  if (!cellEdits.length && !textEdits.length) return
  let mode: NovaEdits = 'ask'
  try {
    mode = (await getSettings()).config.skylab?.nova_edits ?? 'ask'
  } catch {
    return
  }
  const file = fileOnScreen()
  if (mode !== 'auto' || file?.path !== path) return
  const made = file.cells
    ? applyEdits(file.cells, cellEdits, focusId)
    : file.note
      ? applyNoteEdits(file.note, textEdits)
      : []
  for (const { code, applied } of made) rememberApplied(path, code, applied)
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
          (notebook
            ? 'Code it suggests comes with Insert and Replace'
            : 'Notes it writes come with Add to note and Replace note') +
          ', shown as a change first (or made for you, with an Undo, under Settings › Nova’s ' +
          'edits in Skylab); nothing runs until you run it.',
        context: file
          ? `Asking about ${tag.title}${notebook ? ', from the cell you’re in' : ''}`
          : 'Open a note or notebook to ask Nova about it',
        tip:
          'Nova reads the note or notebook as it stands on screen, and the paper whose folder ' +
          'it’s in. On an error, Fix with Nova asks why the cell failed. It talks in the chat ' +
          'you were last in (switch it under the title).',
        placeholder: file
          ? `Ask Nova about ${tag.title}…`
          : 'Open a note or notebook to ask Nova about it',
        className: 'skylab-assistant',
      },
    }
  }, [file, open, provider])
}
