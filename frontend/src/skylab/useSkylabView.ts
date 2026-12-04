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

import { createElement, useEffect, useMemo, useState } from 'react'
import { streamAskSkylab, type Provider } from '../api'
import type { AssistantView } from '../assistant/views'
import { streamAnswer, type AssistantQuestion } from '../assistant/askAssistant'
import { useAppDispatch, type AppDispatch } from '../store'
import { skylabTag } from '../store/chats'
import { cellEdits, noteEdits } from './notebook/novaEdits'
import { propose } from './proposals'
import { EarlierChats, PendingBar } from './NovaAsides'
import { openPaperRef, paperOfFile } from './openPaperRef'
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
    // The blocks this answer has proposed, so one rejected mid-answer isn't
    // proposed again by the next token.
    const proposed = new Set<string>()
    await dispatch(
      streamAnswer(
        tag,
        request,
        (body, handlers) =>
          streamAskSkylab(
            { ...body, file: file.path, content: file.content(), focus: focus?.index },
            handlers,
          ),
        // Each block is proposed the moment its fence closes, while Nova is
        // still writing (Patrick: not only once the answer ends).
        file.cells || file.note
          ? { onProse: (prose) => proposeAnswer(file.path, prose, focus?.id ?? null, proposed) }
          : {},
      ),
    )
  }
}

/**
 * Propose an answer's labelled changes in the file it was asked about, as
 * Windsurf does (v9.21.0): each waits inline there, red and green, until
 * accepted or rejected (`proposals`). Called as the answer streams: a block
 * is proposed once its fence closes (only closed fences are read), so
 * Accept and Reject show while Nova is still writing. A notebook's `cell=n`
 * blocks are found by number then; its `new` blocks wait after the cell the
 * question was asked from, in order. A note's `append` and `note` blocks
 * wait in turn. Only while that file is on screen; otherwise, and for
 * unlabelled blocks, the answer's buttons propose them.
 *
 * @param path The notebook or note the question was asked about.
 * @param prose The answer so far.
 * @param focusId The cell it was asked from: where new cells go.
 * @param proposed The blocks this answer has already proposed; added to.
 */
export function proposeAnswer(
  path: string,
  prose: string,
  focusId: string | null,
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
    const afterId = focusId && cells.number(focusId) > 0 ? focusId : null
    for (const edit of cellEdits(prose)) {
      if (edit.target?.kind === 'insert') {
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
  const dispatch = useAppDispatch()
  // Whether the file sits in a paper's folder: then the places its answers
  // name ("Section 4.2") link into that paper's Reader.
  const path = file?.path ?? null
  const [paperFor, setPaperFor] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    let cancelled = false
    void paperOfFile(path).then((paper) => {
      if (!cancelled) setPaperFor(paper ? path : null)
    })
    return () => {
      cancelled = true
    }
  }, [path])
  const hasPaper = !!path && paperFor === path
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
      notice: file ? createElement(EarlierChats, { path: file.path, name: tag.title }) : undefined,
      openPlace:
        file && hasPaper
          ? (target: string, link?: { href: string; paper: string }) =>
              void dispatch(openPaperRef(file.path, target, link))
          : undefined,
      footer: file ? createElement(PendingBar, { path: file.path }) : undefined,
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
          'accepted. A section, equation or figure of the paper it names is a link into the ' +
          'paper’s Reader. It talks in the chat you were last in (switch it under the title).',
        placeholder: file
          ? `Ask Nova about ${tag.title}…`
          : 'Open a note or notebook to ask Nova about it',
        className: 'skylab-assistant',
      },
    }
  }, [file, open, provider, hasPaper, dispatch])
}
