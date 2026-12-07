/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The library's viewer (v9.31.0): a source's PDF, read in the app. Opened
 * from the Library modal's Open, or a question's tag in Nova's chat. The
 * library is global, not one exploration's, so it isn't a thread: it stands
 * in the shell's body, in front of whatever is open, with Nova docked beside
 * it as beside Skylab (Patrick's choice, 2026-12-04).
 *
 * It is the Reader's PDF view without the paper: the pages (`PdfView`, read
 * through the Reader's routes as `source:<id>`), zoom, the contents, and a
 * highlight's Explain, Simplify and Chat, asked about the page in Nova's
 * chat (`useSourceView`). What keys on a paper (citation cards, Knowledge
 * Graph and criticism notes, the lecture) isn't here.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  fetchPdfContents,
  fetchPdfPassage,
  pdfUrl,
  type PdfPlace,
  type Provider,
  type Source,
} from '../api'
import type { PassageQuote } from '../assistant/askAssistant'
import { readerMessage } from '../reader/askReader'
import { pdfPageId } from '../reader/links'
import PdfView from '../reader/PdfView'
import type { PdfOutlineEntry } from '../reader/pdf'
import { selectionSpan } from '../reader/pdfPlaces'
import { readerSelectionText, selectionSource } from '../reader/selectionText'
import { ZOOMS, zoomStep } from '../reader/zoom'
import SelectionMenu from '../selection/SelectionMenu'
import { useTextSelection } from '../selection/useTextSelection'
import { useAppDispatch } from '../store'
import { askSource, setSourceOnScreen, sourceRef } from './useSourceView'
import '../reader/reader.css'
import './viewer.css'

/** The highlight menu: what each button does, and says (as the Reader's). */
const MENU = [
  { action: 'explain', label: 'Explain', title: 'Ask Nova to explain this passage' },
  { action: 'simplify', label: 'Simplify', title: 'Ask Nova to say this in plain words' },
  { action: 'chat', label: 'Chat', title: 'Start a chat with Nova about this passage' },
] as const

/**
 * The page at the top of a scrolled pane of PDF pages.
 *
 * @param pane The scrolling pane.
 * @returns The 1-based page number (1 before any page is laid out).
 */
function pageInView(pane: HTMLElement): number {
  const top = pane.getBoundingClientRect().top + 40
  let current = 1
  for (const page of pane.querySelectorAll<HTMLElement>('.reader-pdf-page')) {
    if (page.getBoundingClientRect().top > top) break
    current = Number(page.dataset.sectionId?.slice('page:'.length)) || current
  }
  return current
}

/**
 * Render the viewer.
 *
 * @param props Component props.
 * @param props.source The source to show.
 * @param props.provider The shell's provider, for an answer's searches.
 * @param props.hidden Skylab stands in front: kept mounted (its place and
 *        zoom), but hidden, and Esc is Skylab's.
 * @param props.goTo A page to go to (a citation's), new with each `seq`:
 *        scrolled to smoothly when the PDF is already open, else once it is.
 * @param props.onClose Close the viewer (✕, or Esc).
 * @param props.onAssistant Open Nova's panel, with a passage attached to its
 *        bar (Chat).
 * @param props.children The shell's floating overlays (Nova's astronaut).
 * @returns The viewer.
 */
export default function SourceViewer({
  source,
  provider,
  hidden = false,
  goTo = null,
  onClose,
  onAssistant,
  children,
}: {
  source: Source
  provider: Provider
  hidden?: boolean
  goTo?: { page: number; seq: number } | null
  onClose: () => void
  onAssistant: (quote?: PassageQuote) => void
  children?: ReactNode
}) {
  const dispatch = useAppDispatch()
  const ref = sourceRef(source.id)
  const paneRef = useRef<HTMLDivElement>(null)
  const pdfRef = useRef<HTMLDivElement>(null)
  const [info, setInfo] = useState<{ pages: number; outline: PdfOutlineEntry[] } | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [contents, setContents] = useState<PdfOutlineEntry[]>([])
  const [contentsOpen, setContentsOpen] = useState(false)

  // The page in view, for the page box; typing in it holds a draft.
  const [page, setPage] = useState(1)
  const [pageDraft, setPageDraft] = useState<string | null>(null)

  // Another source starts afresh.
  const [shown, setShown] = useState(source.id)
  if (shown !== source.id) {
    setShown(source.id)
    setInfo(null)
    setFailure(null)
    setZoom(1)
    setContents([])
    setContentsOpen(false)
    setPage(1)
    setPageDraft(null)
  }

  // A citation's page: smooth over pages already on screen, a plain jump
  // into a PDF still opening (it would scroll from the top otherwise).
  const [seenJump, setSeenJump] = useState<number | null>(null)
  const [pendingJump, setPendingJump] = useState<{ page: number; smooth: boolean } | null>(null)
  if (goTo && goTo.seq !== seenJump) {
    setSeenJump(goTo.seq)
    setPendingJump({ page: goTo.page, smooth: !!info })
  }
  useEffect(() => {
    if (!pendingJump || !info) return
    const page = document.getElementById(pdfPageId(pendingJump.page))
    const pane = paneRef.current
    if (page && pane)
      pane.scrollTo({
        top: page.offsetTop - 16,
        behavior: pendingJump.smooth ? 'smooth' : 'auto',
      })
    setPendingJump(null)
  }, [pendingJump, info])

  // Nova reads the source on screen, at the page in view.
  useEffect(() => {
    setSourceOnScreen(source)
    return () => setSourceOnScreen(null)
  }, [source])
  const onScroll = () => {
    if (!paneRef.current) return
    const current = pageInView(paneRef.current)
    setSourceOnScreen(source, current)
    setPage(current)
  }
  /**
   * Go to a typed page at once (Patrick: no scrolling for this one),
   * clamped to the PDF's pages; anything not a number puts the box back.
   *
   * @param typed What was typed.
   */
  const goToPage = (typed: string) => {
    setPageDraft(null)
    const total = info?.pages ?? 0
    const wanted = Number.parseInt(typed, 10)
    if (!total || !Number.isFinite(wanted)) return
    const target = Math.min(Math.max(wanted, 1), total)
    const element = document.getElementById(pdfPageId(target))
    const pane = paneRef.current
    if (!element || !pane) return
    pane.scrollTo({ top: element.offsetTop - 16, behavior: 'auto' })
    setPage(target)
  }

  // The contents: the server's (the PDF's outline, else the headings found
  // in its text), else pdf.js's outline.
  useEffect(() => {
    const controller = new AbortController()
    fetchPdfContents(ref, provider, controller.signal)
      .then(setContents)
      .catch(() => {}) // a nicety: no contents, the PDF still reads
    return () => controller.abort()
  }, [ref, provider])
  const outline = contents.length ? contents : (info?.outline ?? [])

  // Esc closes the viewer, unless it's closing the contents first.
  useEffect(() => {
    if (hidden) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (contentsOpen) setContentsOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [contentsOpen, hidden, onClose])

  const { selection, clear: clearSelection } = useTextSelection(pdfRef, !!info, readerSelectionText)

  const jump = (entry: PdfOutlineEntry) => {
    setContentsOpen(false)
    const page = document.getElementById(pdfPageId(entry.page))
    const pane = paneRef.current
    if (!page || !pane) return
    const scale = Number(page.dataset.scale) || 1
    pane.scrollTo({ top: page.offsetTop + (entry.top ?? 0) * scale - 16 })
  }

  const pick = async (action: (typeof MENU)[number]['action'], browserPassage: string) => {
    const from = selectionSource().from
    const live = window.getSelection()
    const range = live?.rangeCount ? live.getRangeAt(0) : null
    const pages = pdfRef.current
    const span = range && pages ? selectionSpan(range, pages) : null
    clearSelection()
    // The words are the PDF's own, in reading order, where the server can
    // read them (as the Reader's are); the browser's reading stands in.
    let passage = browserPassage
    let places: PdfPlace[] | undefined
    if (span) {
      const read = await fetchPdfPassage(ref, provider, { span })
      if (read.text) passage = read.text
      if (read.places.length) places = read.places
    }
    const where = `${from} of ${source.title}`
    if (action === 'chat') {
      onAssistant({ text: passage, from: where, places })
      return
    }
    onAssistant()
    void dispatch(
      askSource({
        threadId: '',
        question: readerMessage(action, passage, where),
        provider,
        places,
      }),
    )
  }

  return (
    <section
      className="source-viewer"
      aria-label={`${source.title}, from your library`}
      hidden={hidden}
    >
      <header className="source-viewer-head">
        <span className="source-viewer-title" title={source.origin ?? source.title}>
          📄 {source.title}
        </span>
        {(info?.pages ?? source.pages) ? (
          <span className="source-viewer-meta">{info?.pages ?? source.pages} pages</span>
        ) : null}
        <span className="source-viewer-spacer" />
        {outline.length > 0 && (
          <div className="source-viewer-contents">
            <button
              type="button"
              className="source-viewer-button"
              aria-expanded={contentsOpen}
              onClick={() => setContentsOpen((open) => !open)}
            >
              Contents ▾
            </button>
            {contentsOpen && (
              <ol className="source-viewer-toc" aria-label="Contents">
                {outline.map((entry, index) => (
                  <li key={index} className={entry.level > 1 ? 'sub' : undefined}>
                    <button type="button" onClick={() => jump(entry)}>
                      <span>{entry.title}</span>
                      <span className="source-viewer-toc-page">{entry.page}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
        <button
          type="button"
          className="source-viewer-close"
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close the viewer"
        >
          ✕
        </button>
      </header>
      <div className="reader-main">
        <div
          className="reader-page reader-page-pdf source-viewer-page"
          ref={paneRef}
          onScroll={onScroll}
        >
          {failure ? (
            <div className="reader-status reader-unavailable">
              <h2>Couldn’t open this PDF</h2>
              <p>
                Its stored copy is missing or unreadable. Remove it from your library and add it
                again.
              </p>
            </div>
          ) : (
            <PdfView
              key={source.id}
              url={pdfUrl(ref, provider)}
              root={paneRef}
              textRef={pdfRef}
              onLoaded={setInfo}
              onFailed={setFailure}
              zoom={zoom}
            />
          )}
        </div>
        {!failure && (
          <div className="reader-bottom-bar">
            <div className="reader-controls">
              <div className="reader-zoom" role="group" aria-label="Zoom">
                <button
                  type="button"
                  onClick={() => setZoom(zoomStep(zoom, -1))}
                  disabled={zoom <= ZOOMS[0]}
                  title="Zoom out"
                  aria-label="Zoom out"
                >
                  −
                </button>
                <button
                  type="button"
                  className="reader-zoom-level"
                  onClick={() => setZoom(1)}
                  title="Fit the page to the width"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(zoomStep(zoom, 1))}
                  disabled={zoom >= ZOOMS[ZOOMS.length - 1]}
                  title="Zoom in"
                  aria-label="Zoom in"
                >
                  +
                </button>
              </div>
              {/* The page (Patrick): the one in view, and typed, the one to
                  go to, behind the line the Reader's zoom has. */}
              {info && (
                <label
                  className="source-viewer-pages"
                  title="Type a page and press Enter to go to it"
                >
                  <input
                    className="source-viewer-page-input"
                    type="text"
                    inputMode="numeric"
                    aria-label="Page"
                    value={pageDraft ?? String(page)}
                    size={Math.max(2, String(info.pages).length)}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setPageDraft(event.target.value.replace(/[^0-9]/g, ''))}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        goToPage(event.currentTarget.value)
                        event.currentTarget.blur()
                      } else if (event.key === 'Escape') {
                        // Puts the box back, not the viewer away.
                        event.preventDefault()
                        setPageDraft(null)
                        event.currentTarget.blur()
                      }
                    }}
                    onBlur={() => setPageDraft(null)}
                  />
                  <span className="source-viewer-page-total">/ {info.pages}</span>
                </label>
              )}
            </div>
          </div>
        )}
        {children}
      </div>
      {selection && (
        <SelectionMenu
          selection={selection}
          actions={MENU.map((item) => ({
            label: item.label,
            title: item.title,
            onPick: (passage) => void pick(item.action, passage),
          }))}
        />
      )}
    </section>
  )
}
