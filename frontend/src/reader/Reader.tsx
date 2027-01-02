/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Reader card: the paper itself, from its HTML render (arXiv's own, else
 * ar5iv's), with a table of
 * contents that follows the reading. Opened from the thread's card home like
 * the two graphs. v1's first slice is the reading view; citation hover cards,
 * Knowledge Graph margin notes and highlight-and-explain build on it (see the
 * OnePager's "Reader card" item).
 *
 * **A library source's Reader too** (2026-12-22): on a source's thread
 * (`store/explorations`'s `threadSourceId`) it reads the source's PDF, by
 * `source:<id>`, with what keys on a paper left out: the text and its
 * citation cards, the Text/PDF switch, an attached PDF, the concept and
 * criticism notes, and the lecture. It replaced the library's viewer, so
 * the library has the Reader's PDF view rather than a copy of it; the
 * viewer's page box (`12 / 340`) came with it, for every PDF.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  fetchAttachment,
  fetchCited,
  fetchDocument,
  fetchPdfContents,
  fetchPdfFigures,
  fetchPdfPassage,
  pdfUrl,
  type AnswerFigure,
  type Attachment,
  type CriticisedPaper,
  type PdfFigure,
  type PdfPlace,
  type PaperDetails,
  type ReaderBibEntry,
  type ReaderDocument,
  type ReaderSection,
  type ReaderUnavailable,
} from '../api'
import type { PassageQuote } from '../assistant/askAssistant'
import Lightbox from '../figures/Lightbox'
import { chosenFigure, interactiveMessage } from '../figures/interactive'
import { courseOrder, nameKey } from '../knowledge/model'
import SelectionMenu from '../selection/SelectionMenu'
import InfoTip from '../ui/InfoTip'
import UploadGlyph from '../ui/UploadGlyph'
import { pillAnchor, useTextSelection } from '../selection/useTextSelection'
import { useAppDispatch, useAppSelector } from '../store'
import { passagesCleared } from '../store/highlight'
import { selectConversation } from '../store/transcript'
import {
  knowledgeKnownToggled,
  knowledgeOpened,
  threadReaderPlaceSet,
  threadReaderViewSet,
  threadReturnSet,
  threadSourceId,
  type ReaderPlace,
  type ReaderView,
  type ThreadRecord,
} from '../store/explorations'
import { graphFocusRequested, openPaper, openTool } from '../store/workspace'
import AuthorList from '../ui/AuthorList'
import ContentsRail, {
  useContentsRail,
  useTourRail,
  usePinnedEntry,
  type ContentsEntry,
} from '../contents/ContentsRail'
import { Blocks, Inlines } from './ReaderBody'
import CitationCard, { type CitationActions } from './CitationCard'
import ConceptCard from './ConceptCard'
import ConceptNote from './ConceptNote'
import CriticismCard from './CriticismCard'
import CriticismNote, { criticismOf, type CriticismLight } from './CriticismNote'
import { useCriticismNotes, useCriticismPdfNotes } from './useCriticismNotes'
import { focusCriticism } from '../criticisms/focus'
import { useToolNav } from '../tools/toolNav'
import { conceptOf, pdfContentsNotes, textNotesInPdf, useConceptNotes } from './useConceptNotes'
import { useAnchoredCard } from './useAnchoredCard'
import { useMarginNotes } from './useMarginNotes'
import { READER_JUMP_EVENT, resolvePaperRef, takeReaderJump } from './paperRefs'
import { tripScrolledAway } from '../skylab/readerTrip'
import { boxesOf, findPassage, indexText, scrollToRange, type LitBox } from './passages'
import { glide as glideTo } from './glide'
import ScrollNav, { useAtTop } from '../tools/ScrollNav'
import { selectionSpan } from './pdfPlaces'
import {
  boxOnScreen,
  boxPlace,
  PDF_FRAMES,
  TEXT_FRAMES,
  useBoxDraw,
  type DrawnBox,
} from './useBoxDraw'
import { labelElements, labelsInRange, labelsOf, readBox } from './textBox'
import { usePdfPassages, type PdfLight } from './usePdfPassages'
import PdfView, { type PdfMarginNote } from './PdfView'
import type { PdfOutlineEntry } from './pdf'
import {
  askReader,
  BOXED_AREA,
  documentRef,
  guideReader,
  readerMessage,
  setReadingSection,
} from './askReader'
import {
  PDF_TEXT_DRAWN,
  ReaderLinksContext,
  pdfPageId,
  plainText,
  readerDomId,
  type CardControls,
} from './links'
import { readerSelectionText, selectionSource } from './selectionText'
import './reader.css'
import { trackBusy } from '../tools/busy'
import { loadLibrary, selectLibrary } from '../store/library'
import { useAttachPdf } from './useAttachPdf'
import { ZOOMS, zoomStep } from './zoom'
import { useFeatureReady } from '../setup/readiness'

/** The keys that scroll a page, when not typing (v9.21.0). */
const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '])

/** Sections deeper than this (paragraph headings) stay out of the contents. */
const CONTENTS_DEPTH = 3

/** Room left above a PDF heading a jump lands on, as the text view's
 *  `scroll-padding-top` leaves above its headings. */
const HEADING_ROOM = 24

/**
 * Papers being read in, by ref. Module-level so leaving the Reader mid-load
 * lets the request finish (the card home spins for it, `tools/busy.ts`) and
 * coming back joins it instead of asking again. Only while in flight: a
 * settled read is forgotten, so "Try again" asks afresh.
 */
const READING = new Map<string, Promise<ReaderDocument>>()

/**
 * Read a paper's document in, once at a time.
 *
 * @param ref The paper's document ref (`documentRef`).
 * @returns The document, or why there isn't one; never a throw.
 */
function readDocument(ref: string): Promise<ReaderDocument> {
  const known = READING.get(ref)
  if (known) return known
  const request = trackBusy(
    `reader:${ref}:`,
    fetchDocument(ref).catch((error: unknown): ReaderDocument => {
      console.warn('[reader] document fetch failed', error)
      return { available: false, reason: 'error' }
    }),
  )
  READING.set(ref, request)
  void request.finally(() => READING.delete(ref))
  return request
}

/** Where the last jump landed, marked until the reader moves on. */
let landed: { element: Element; release: () => void } | null = null

/**
 * Mark where a jump landed (`.landed`), until the reader presses anywhere
 * or hits Esc, or the next jump lands.
 *
 * @param element The jump's target.
 */
function markLanded(element: Element) {
  landed?.release()
  element.classList.add('landed')
  const release = () => {
    element.classList.remove('landed')
    document.removeEventListener('pointerdown', release, true)
    document.removeEventListener('keydown', onKey, true)
    if (landed?.element === element) landed = null
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') release()
  }
  // The press that made the jump is over by now: the next one releases it.
  document.addEventListener('pointerdown', release, true)
  document.addEventListener('keydown', onKey, true)
  landed = { element, release }
}

/**
 * A box's rectangle as the style that draws it in its frame.
 *
 * @param rect `[x0, y0, x1, y1]` in the frame's pixels.
 * @returns Its position and size.
 */
function boxStyle(rect: number[]) {
  return { left: rect[0], top: rect[1], width: rect[2] - rect[0], height: rect[3] - rect[1] }
}

/** Room the PDF view leaves beside its pages for the Knowledge Graph notes:
 *  their 200px column and the gap before it (`reader.css`). */
const PDF_NOTES_ROOM = 232

/**
 * The scale a PDF page is drawn at (PdfView's `data-scale`).
 *
 * @param page The page's element.
 * @returns CSS pixels per PDF point.
 */
function pdfScale(page: HTMLElement): number {
  return Number(page.dataset.scale) || 1
}

/** Whether the contents rail is open, remembered like the app's other panels. */
const CONTENTS_KEY = 'ca.readerContentsOpen'
/** The contents' dragged width, remembered the same way. */
const CONTENTS_WIDTH_KEY = 'ca.readerContentsWidth'

/** Why the Text button is off, by reason: a paper with only its PDF. */
const NO_TEXT: Record<ReaderUnavailable, string> = {
  not_arxiv: 'No text: this paper isn’t on arXiv, so it has no HTML version',
  no_render: 'No text: arXiv couldn’t convert this paper’s LaTeX to HTML',
  error: 'No text right now: arXiv’s HTML didn’t answer',
}

/** Not on arXiv, said when the paper's abstract page is linked: the
 *  publisher's page there is often where the PDF can be had. */
const NOT_ARXIV_WITH_ABSTRACT =
  'This paper isn’t on arXiv, Semantic Scholar, or OpenAlex. Its abstract page may let you ' +
  'download it; then, you can upload it here to read it.'

/** What to say when a paper has nothing to read, by reason. */
const UNAVAILABLE: Record<ReaderUnavailable, { title: string; body: string }> = {
  not_arxiv: {
    title: 'Paper Unavailable',
    body:
      'This paper isn’t on arXiv, Semantic Scholar, or OpenAlex. If you have the PDF, upload ' +
      'it here to read it.',
  },
  no_render: {
    title: 'No HTML render for this paper',
    body:
      'Neither arXiv’s HTML render nor ar5iv could convert this paper’s LaTeX, and its PDF ' +
      'couldn’t be opened here. It may still open on arXiv.',
  },
  error: {
    title: 'Couldn’t reach arXiv’s HTML',
    body:
      'Neither arXiv’s HTML render nor ar5iv answered, and the PDF couldn’t be opened. ' +
      'Try again in a moment.',
  },
}

/**
 * Where a passage in a section is from, as the assistant's messages say it.
 *
 * @param section The section.
 * @returns E.g. "section 3.2, Attention", or "the part on Encoder" for an
 *          unnumbered paragraph heading.
 */
function passageFrom(section: ReaderSection): string {
  const title = plainText(section.title)
    .replace(/[:.]\s*$/, '')
    .trim()
  if (section.number) return `section ${section.number}, ${title}`
  return title ? `the part on ${title}` : 'the paper'
}

/** What opens a citation card: a citation in the text, or an entry in the
 *  reference list. A press on one is its own toggle, not a press elsewhere. */
const CITE_TRIGGERS = '.reader-cite, .reader-references li'

/**
 * One entry in the reference list, clickable like a citation in the text:
 * its `[13]` previews the cited paper's card on hover, and a click anywhere
 * on the entry pins it, anchored to the label. A click on one of the entry's
 * own links (a DOI, an arXiv id) still follows the link, and one that ends a
 * text selection leaves it for the highlight menu. A second click unpins.
 *
 * @param props Component props.
 * @param props.entry The bibliography entry.
 * @param props.cite The citation card's controls.
 * @returns The entry.
 */
function ReferenceEntry({ entry, cite }: { entry: ReaderBibEntry; cite: CardControls }) {
  const labelRef = useRef<HTMLAnchorElement>(null)
  return (
    <li
      id={readerDomId(entry.id)}
      className="reader-reference"
      onClick={(event) => {
        // Its own links (and a citation inside it) handle their own clicks.
        const link = event.target instanceof Element ? event.target.closest('a') : null
        if (link && link !== labelRef.current) return
        if (!link && !window.getSelection()?.isCollapsed) return
        event.preventDefault()
        if (labelRef.current) cite.pin(entry.id, labelRef.current)
      }}
    >
      <a
        ref={labelRef}
        className="reader-cite reader-reference-label"
        href={`#${readerDomId(entry.id)}`}
        aria-haspopup="dialog"
        aria-expanded={cite.open === entry.id}
        onPointerEnter={(event) => cite.hover(entry.id, event.currentTarget)}
        onPointerLeave={() => cite.leave()}
      >
        [{entry.label}]
      </a>
      <span>
        <Inlines inlines={entry.text} />
      </span>
    </li>
  )
}

/** The Reader's highlight menu: what each button does, and says. */
const MENU = [
  {
    action: 'explain',
    label: 'Explain',
    title: 'Ask Nova to explain this passage',
  },
  {
    action: 'simplify',
    label: 'Simplify',
    title: 'Ask Nova to say this in plain words',
  },
  {
    action: 'chat',
    label: 'Chat',
    title: 'Start a chat with Nova about this passage',
  },
] as const

/** Where the Reader keeps whether its bar's zoom and 📎 are unfolded. */
const TOOLS_KEY = 'ca.readerToolsOpen'

/**
 * Whether the bar's zoom and 📎 were left unfolded (they start folded).
 *
 * @returns Whether they're unfolded.
 */
function readToolsOpen(): boolean {
  try {
    return localStorage.getItem(TOOLS_KEY) === 'open'
  } catch {
    return false
  }
}

/**
 * Remember whether the bar's zoom and 📎 are unfolded.
 *
 * @param open Whether they are.
 */
function writeToolsOpen(open: boolean) {
  try {
    if (open) localStorage.setItem(TOOLS_KEY, 'open')
    else localStorage.removeItem(TOOLS_KEY)
  } catch {
    // Private mode: the bar just forgets.
  }
}

/**
 * Render the Reader for a paper thread.
 *
 * @param props Component props.
 * @param props.thread The active paper thread.
 * @param props.onAssistant Open the Reader's assistant (a highlight's
 *        Explain or Simplify), with a passage attached to its bar (Chat).
 * @param props.children The shell's floating overlays (the ↑ back to the
 *        cards, loading, errors), placed over the reading pane.
 * @param props.tourStage The guided tour's staging: `'contents'` opens a
 *        folded contents rail, folded again once the walk moves on.
 * @param props.goTo A PDF page to go to (a citation's), new with each `seq`:
 *        glided to when the pages are open, else jumped to once they are.
 * @param props.onEscape Esc with nothing else to let go of (a box, a lit
 *        passage, a selection, an enlarged figure): a library source's
 *        Reader goes up to its card home. Leave it out while hidden.
 * @returns The Reader.
 */
export default function Reader({
  thread,
  onAssistant,
  children,
  tourStage,
  goTo = null,
  onEscape,
}: {
  thread: ThreadRecord
  onAssistant?: (quote?: PassageQuote) => void
  children?: ReactNode
  tourStage?: string
  goTo?: { page: number; seq: number } | null
  onEscape?: () => void
}) {
  const dispatch = useAppDispatch()
  // Moves this Reader's own thread: the active one's, or a library source's
  // in front of it (`tools/toolNav`, 2026-12-22).
  const navigate = useToolNav()
  const ref = documentRef(thread)
  // A library source's thread reads its PDF alone (2026-12-22).
  const sourceId = threadSourceId(thread)
  const provider = thread.data.provider ?? 's2'
  const articleRef = useRef<HTMLElement>(null)
  const pdfRef = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<ReaderDocument | null>(null)
  // The PDF view (v8.40.0): what it found once open, or why it couldn't open.
  const [pdfInfo, setPdfInfo] = useState<{ pages: number; outline: PdfOutlineEntry[] } | null>(null)
  const [pdfFailure, setPdfFailure] = useState<string | null>(null)
  const [pdfPage, setPdfPage] = useState(1)
  // The PDF view's zoom, a multiple of fitting the width (v8.44.0).
  const [zoom, setZoom] = useState(1)
  // Whether the zoom and 📎 are unfolded from the bar (v10.0.0), remembered.
  const [toolsOpen, setToolsOpenState] = useState(() => readToolsOpen())
  const setToolsOpen = (open: boolean) => {
    setToolsOpenState(open)
    writeToolsOpen(open)
  }
  // A new paper starts the PDF view afresh: the last paper's zoom, page
  // count, and, above all, its failure to open don't carry over (a stale
  // failure kept the next paper's PDF from ever being asked for).
  const [zoomedRef, setZoomedRef] = useState(ref)
  if (zoomedRef !== ref) {
    setZoomedRef(ref)
    setZoom(1)
    setPdfInfo(null)
    setPdfFailure(null)
  }
  const [attempt, setAttempt] = useState(0)
  const pageRef = useRef<HTMLDivElement>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [enlarged, setEnlarged] = useState<AnswerFigure | null>(null)
  // The contents rail (`contents/`): open or folded, its width, and the
  // glide the reading pane plays as it slides.
  const rail = useContentsRail(CONTENTS_KEY, CONTENTS_WIDTH_KEY)
  // The tour's Contents stop opens a folded rail, and folds it again after.
  useTourRail(rail, tourStage === 'contents')

  useEffect(() => {
    // A library source has no text to read, only its PDF.
    if (!ref || sourceId) {
      setDoc({ available: false, reason: 'not_arxiv' })
      return
    }
    // Not aborted on leaving: the request finishes for the card home's
    // spinner and the next visit (`readDocument`); this mount just stops
    // listening.
    let cancelled = false
    setDoc(null)
    void readDocument(ref).then((document) => {
      if (!cancelled) setDoc(document)
    })
    return () => {
      cancelled = true
    }
  }, [ref, sourceId, attempt])

  // The PDF the reader attached to this paper (v9.27.0): undefined while
  // asking, so the PDF view waits for the answer rather than opening the
  // paper's own PDF and then reopening theirs. Its id goes in the PDF's URL.
  const [attached, setAttached] = useState<Attachment | null | undefined>(undefined)
  useEffect(() => {
    // A library source is its own PDF: nothing is attached to it.
    setAttached(ref && !sourceId ? undefined : null)
    if (!ref || sourceId) return
    const controller = new AbortController()
    void fetchAttachment(ref, controller.signal).then((attachment) => {
      if (!controller.signal.aborted) setAttached(attachment)
    })
    return () => controller.abort()
  }, [ref, sourceId])

  // Text or PDF: the thread's choice when there's a text to choose; the PDF
  // when the paper has no HTML render. A remembered PDF choice opens at once,
  // without waiting for the text to answer.
  const view: ReaderView | null = !doc
    ? thread.readerView === 'pdf'
      ? 'pdf'
      : null
    : doc.available
      ? (thread.readerView ?? 'text')
      : 'pdf'
  const chooseView = (next: ReaderView) => {
    setPdfFailure(null)
    dispatch(threadReaderViewSet({ id: thread.id, view: next }))
  }

  // Slide between the views (v8.40.0): the arriving view comes in from the
  // side its button is on (PDF from the right, Text from the left), as the
  // cards' scroll does; only on a switch, never on arrival.
  const [shownView, setShownView] = useState(view)
  const [slide, setSlide] = useState<'from-right' | 'from-left' | null>(null)
  if (view !== shownView) {
    setShownView(view)
    setSlide(shownView && view ? (view === 'pdf' ? 'from-right' : 'from-left') : null)
  }

  // The PDF's table of contents (v8.40.0): its outline, else the headings the
  // server finds in its text, since many PDFs carry no outline. pdf.js's own
  // outline stands in when the server can't read PDFs (no `pdf` extra).
  const [pdfContents, setPdfContents] = useState<PdfOutlineEntry[]>([])
  useEffect(() => {
    if (view !== 'pdf' || !ref || attached === undefined) return
    const controller = new AbortController()
    fetchPdfContents(ref, provider, controller.signal)
      .then(setPdfContents)
      .catch(() => {}) // a nicety: no contents, the PDF still reads
    return () => controller.abort()
  }, [view, ref, provider, attached])

  // The PDF's figures (v10.15.0), each wearing ✦ on its page; asked only
  // with Nova to ask, and again when another copy of the PDF is attached.
  const [pdfFigures, setPdfFigures] = useState<PdfFigure[]>([])
  const asksNova = useFeatureReady('nova')
  useEffect(() => {
    setPdfFigures([])
    if (view !== 'pdf' || !ref || attached === undefined || !asksNova) return
    const controller = new AbortController()
    void fetchPdfFigures(ref, provider, controller.signal).then((found) => {
      if (!controller.signal.aborted) setPdfFigures(found)
    })
    return () => controller.abort()
  }, [view, ref, provider, attached, asksNova])

  const sections = useMemo(() => (doc?.available ? doc.sections : []), [doc])
  const outline = useMemo(
    () => (pdfContents.length ? pdfContents : (pdfInfo?.outline ?? [])),
    [pdfContents, pdfInfo],
  )
  const outlinePlaces = useRef(new Map<string, PdfOutlineEntry>())
  const contents = useMemo(() => {
    if (view === 'pdf') {
      outlinePlaces.current = new Map(outline.map((entry, index) => [`outline-${index}`, entry]))
      return outline.map((entry, index): ReaderSection => {
        // "3.2 Attention" → the number in the rail's number column.
        const numbered = /^((?:\d{1,2}|[A-H])(?:\.\d{1,2}){0,2})\s+(.+)$/.exec(entry.title)
        return {
          id: `outline-${index}`,
          level: entry.level,
          number: numbered?.[1] ?? '',
          title: [{ kind: 'text', text: numbered?.[2] ?? entry.title }],
          blocks: [],
        }
      })
    }
    return sections.filter((section) => section.level <= CONTENTS_DEPTH && section.title.length > 0)
  }, [view, outline, sections])
  const bibliography = useMemo(
    () => new Map((doc?.available ? doc.bibliography : []).map((entry) => [entry.id, entry])),
    [doc],
  )

  const jump = useCallback((target: string) => {
    const place = outlinePlaces.current.get(target)
    const element = document.getElementById(place ? pdfPageId(place.page) : readerDomId(target))
    const pane = pageRef.current
    if (!element || !pane) return
    // To the target's top, with the room above a heading gets (in the PDF,
    // at a heading's own place on its page when known), measured afresh as
    // the page settles (`glide`: figures loading above it moved it, and
    // jumps landed short).
    glideTo(pane, () => {
      const offset = element.getBoundingClientRect().top - pane.getBoundingClientRect().top
      const within = place?.top !== undefined ? place.top * pdfScale(element) : 0
      return pane.scrollTop + offset + within - HEADING_ROOM
    })
    if (place?.top !== undefined) return
    // Mark where a jump landed, so a reference in a long list is easy to
    // find; it stays until the reader presses anywhere or hits Esc (Patrick:
    // it faded before the eye found it).
    markLanded(element)
  }, [])

  // A place Nova named in an answer about a Skylab file (v9.21.0,
  // `paperRefs`): taken once the text is in, or at once if it already was.
  const readerPaperId = thread.paper?.id ?? thread.data.graph_ref?.seed.id
  useEffect(() => {
    if (!doc?.available) return
    const sections = doc.sections
    const take = () => {
      const target = takeReaderJump(readerPaperId)
      const id = target ? resolvePaperRef(sections, target) : null
      if (id) jump(id)
    }
    take()
    window.addEventListener(READER_JUMP_EVENT, take)
    return () => window.removeEventListener(READER_JUMP_EVENT, take)
  }, [doc, readerPaperId, jump])

  // Scrolling the page yourself, after a Skylab link landed it somewhere
  // (v9.21.0): Back to Skylab gives way to Back to top. The reader's own
  // scrolling only, not the jump's glide: a wheel, a touch, the keys, or a
  // press on the scrollbar.
  const readerThreadId = thread.id
  // The same for a tool's way back (Back to Knowledge Graph from a lesson's
  // section, 2026-12-27): it shows where the link landed the page until the
  // reader scrolls by hand, and a new way back starts over.
  const [scrolledAway, setScrolledAway] = useState(false)
  const returnTo = thread.returnTo
  useLayoutEffect(() => setScrolledAway(false), [returnTo])
  useEffect(() => {
    // On the document, checked against the page when it happens: the page
    // isn't there yet when this runs, until the paper's text is in.
    const inPage = (target: EventTarget | null) =>
      target instanceof Node && !!pageRef.current?.contains(target)
    const away = () => {
      tripScrolledAway(readerThreadId)
      setScrolledAway(true)
    }
    const onScroll = (event: Event) => {
      if (inPage(event.target)) away()
    }
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))
      const shown = pageRef.current?.offsetParent != null
      if (!typing && shown && SCROLL_KEYS.has(event.key)) away()
    }
    const onPress = (event: PointerEvent) => {
      // A press on the page's own scrollbar, past its content's width.
      const pane = pageRef.current
      if (pane && event.target === pane && event.offsetX >= pane.clientWidth) away()
    }
    document.addEventListener('wheel', onScroll, { passive: true, capture: true })
    document.addEventListener('touchmove', onScroll, { passive: true, capture: true })
    document.addEventListener('pointerdown', onPress, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('wheel', onScroll, { capture: true })
      document.removeEventListener('touchmove', onScroll, { capture: true })
      document.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [readerThreadId])

  // The citation cards (v8.43.0): the bibliography matched to the papers it
  // names, once the text is in; a card shows an entry's own text meanwhile.
  const [cited, setCited] = useState<Record<string, PaperDetails>>({})
  const [matching, setMatching] = useState(false)
  const textAvailable = !!doc?.available
  useEffect(() => {
    setCited({})
    if (!textAvailable || !ref) return
    const controller = new AbortController()
    setMatching(true)
    fetchCited(ref, provider, controller.signal)
      .then(setCited)
      .catch(() => {}) // a nicety: the cards show the entries' own text
      .finally(() => {
        if (!controller.signal.aborted) setMatching(false)
      })
    return () => controller.abort()
  }, [textAvailable, ref, provider])
  const citationCard = useAnchoredCard(pageRef, CITE_TRIGGERS)
  const closeCard = citationCard.close
  // Layout effects, not effects, for this reset and its siblings below (the
  // concept and criticism cards, the pinned contents entry). The view goes
  // from null to the text in the same render that shows the text, and a
  // plain effect runs after the browser paints. On a busy machine, a click
  // in that gap opened a card that the late reset then shut (the Reader test
  // that flaked on CI, one run in a hundred under load). A layout effect runs
  // before the browser can deliver any input.
  useLayoutEffect(() => closeCard(), [view, ref, closeCard])
  const graph = useAppSelector((state) => state.workspace.graph)
  const citationActions = useMemo<CitationActions>(
    () => ({
      open: (paper) => {
        closeCard()
        void dispatch(openPaper({ seed: paper.id, provider }))
      },
      read: (paper) => {
        closeCard()
        void dispatch(openPaper({ seed: paper.id, provider })).then(() =>
          dispatch(openTool('reader')),
        )
      },
      showInGraph: (paper) => {
        closeCard()
        dispatch(graphFocusRequested(paper.id))
        // The Citation Graph then offers the way back here, as a lesson
        // opened from a concept card does (Patrick).
        dispatch(threadReturnSet({ id: thread.id, returnTo: { tool: 'reader', from: 'graph' } }))
        void dispatch(openTool('graph'))
      },
      goToReference: (entryId) => {
        closeCard()
        jump(entryId)
      },
    }),
    [closeCard, dispatch, provider, jump],
  )
  // The Knowledge Graph notes (v8.44.0): the course's concepts beside the
  // sections that build on them, in course order; nothing without a course.
  const { notes, map: course } = useConceptNotes(
    thread.knowledge,
    textAvailable && ref ? { paper: ref, source: 'text' } : null,
  )
  // A paper with only its PDF is placed in the PDF's own contents; the PDF
  // view of a paper with a text moves the text's notes to the PDF's
  // headings, so both views say the same and nothing is asked twice.
  const pdfOnly = !!doc && !doc.available && view === 'pdf' && !!ref
  const { notes: pdfOwnNotes } = useConceptNotes(
    thread.knowledge,
    pdfOnly && ref ? { paper: ref, source: 'pdf', provider } : null,
  )
  // The course's order as if nothing were known: a check-off prunes what the
  // known item needs from the real teaching order, which would move chips
  // around as they're ticked (Patrick saw MDPs jump to the front and back).
  const courseRank = useMemo(
    () =>
      new Map(
        (course ? courseOrder({ ...course, known: [] }) : []).map((id, index) => [id, index]),
      ),
    [course],
  )
  const ranked = (ids: string[]) =>
    [...ids].sort(
      (first, second) => (courseRank.get(first) ?? Infinity) - (courseRank.get(second) ?? Infinity),
    )
  const conceptCard = useAnchoredCard(pageRef, '.reader-concept')
  // The criticism notes (v8.54.0): the Criticisms card's criticisms beside
  // the passages they are about, pinned by the reviewer; nothing until that
  // card has been gathered (Patrick). Pinned in the text's sections, or in
  // the PDF's contents for a paper with only its PDF; the PDF view finds the
  // passages in the PDF's own words either way.
  const seed = thread.data.graph_ref?.seed
  const criticisedId = thread.paper?.id ?? seed?.id
  const criticisedArxiv = thread.paper?.arxiv_id ?? seed?.arxiv_id ?? null
  const criticisedPaper = useMemo<CriticisedPaper | null>(
    () =>
      criticisedId
        ? {
            id: criticisedId,
            arxiv_id: criticisedArxiv,
            title: thread.paper?.title ?? seed?.title ?? null,
            authors: thread.paper?.authors ?? null,
            year: thread.paper?.year ?? null,
            url: thread.paper?.url ?? null,
          }
        : null,
    // The paper by its id: the thread's objects change identity on saves.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [criticisedId, criticisedArxiv],
  )
  const criticismSource = textAvailable ? 'text' : doc && !doc.available ? 'pdf' : null
  const { criticisms, notes: criticismNotes } = useCriticismNotes(
    criticisedPaper,
    ref && criticismSource ? { document: ref, source: criticismSource, provider } : null,
  )
  const criticismsBySection = useMemo(() => {
    const bySection = new Map<string, typeof criticismNotes>()
    if (criticismSource !== 'text') return bySection
    for (const note of criticismNotes)
      bySection.set(note.section, [...(bySection.get(note.section) ?? []), note])
    return bySection
  }, [criticismNotes, criticismSource])
  const criticismPdfNotes = useCriticismPdfNotes(
    view === 'pdf' && ref ? { ref, provider } : null,
    criticismNotes,
  )
  const criticismCard = useAnchoredCard(pageRef, '.reader-criticism')
  // The passages criticism notes want lit, in sage, by note: a note asks
  // while it's hovered or focused or its card is open. The newest shows, so
  // a pinned card's passage comes back when a note hovered over it lets go,
  // and a card closing can't put out another note's passage.
  const [criticismLights, setCriticismLights] = useState<[string, CriticismLight][]>([])
  const lightCriticism = useCallback(
    (slot: string, light: CriticismLight | null) =>
      setCriticismLights((current) => {
        const rest = current.filter(([key]) => key !== slot)
        if (light) return [...rest, [slot, light]]
        return rest.length === current.length ? current : rest
      }),
    [],
  )
  const criticismLight = criticismLights.at(-1)?.[1] ?? null
  // **Give Lecture** (v8.50.0): a lecture on the whole paper, from the
  // Reader Assistant, each step lit in the paper as it's taught. By the
  // paper's title, outside the assistant (Patrick): under it in the text, and
  // in the PDF's margin with a line to it.
  const paperTitle = thread.paper?.title ?? thread.data.graph_ref?.seed.title ?? thread.title
  // Since v9.0.0 the lecture streams into the dock's chat, which any view's
  // question supersedes, so the button waits while that chat is answering.
  const lecturing = useAppSelector((state) => !!selectConversation(state).running.length)
  // No AI model, no Nova (v9.45.0): the lecture button and the highlight
  // menus, all hers, stand aside, and the help says where to add one.
  const nova = useFeatureReady('nova')
  // No lecture on a library source: it's a paper's (`guideReader`).
  const lectures = nova && !sourceId
  const lectureButton = lectures ? (
    <button
      type="button"
      className="reader-lecture"
      data-tour="reader-lecture"
      disabled={lecturing || !ref}
      onClick={() => {
        onAssistant?.()
        void dispatch(guideReader({ threadId: thread.id, provider }))
      }}
      title="Nova lectures on the whole paper, each step lit in the paper as it’s taught"
    >
      Give Lecture On Paper
    </button>
  ) : null
  // Where the PDF sets the title on its first page, in points, found in its
  // text layer by the title's words once it's drawn: the lecture's margin
  // note sits level with it.
  const [titleTop, setTitleTop] = useState<number | null>(null)
  useEffect(() => {
    setTitleTop(null)
    const pane = pageRef.current
    if (view !== 'pdf' || !pane) return
    const words = new Set(
      paperTitle
        .split(/\s+/)
        .map((word) => nameKey(word))
        .filter((word) => word.length > 2),
    )
    const find = () => {
      const page = pane.querySelector<HTMLElement>('.reader-pdf-page')
      const spans = page ? Array.from(page.querySelectorAll('.textLayer span')) : []
      if (!page || !spans.length) return
      const origin = page.getBoundingClientRect().top
      const scale = Number(page.dataset.scale) || 1
      for (const span of spans) {
        const shared = (span.textContent ?? '')
          .split(/\s+/)
          .filter((word) => words.has(nameKey(word))).length
        if (shared >= Math.min(2, words.size)) {
          setTitleTop((span.getBoundingClientRect().top - origin) / scale)
          return
        }
      }
    }
    find()
    pane.addEventListener(PDF_TEXT_DRAWN, find)
    return () => pane.removeEventListener(PDF_TEXT_DRAWN, find)
  }, [view, paperTitle])
  const lectureNote = useMemo<PdfMarginNote | null>(
    () =>
      lectures && view === 'pdf' && titleTop !== null
        ? {
            key: 'lecture',
            page: 1,
            top: Math.max(0, titleTop - 4),
            title: paperTitle,
            node: (
              // A margin note like the Knowledge Graph's, so it is stacked
              // with them and drawn a line to its heading, the title.
              <div className="reader-concepts reader-lecture-note">
                <svg className="reader-concepts-link" aria-hidden="true">
                  <path />
                </svg>
                {lectureButton}
              </div>
            ),
          }
        : null,
    // `lectureButton` follows `lecturing` and `ref`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [lectures, view, titleTop, paperTitle, lecturing, ref],
  )
  const conceptNotes = useMemo<PdfMarginNote[]>(() => {
    if (view !== 'pdf' || !course) return []
    const placed = textAvailable
      ? textNotesInPdf(notes, sections, outline)
      : pdfContentsNotes(pdfOwnNotes, pdfContents)
    return placed.map((note, index) => ({
      key: `${note.page}:${index}`,
      page: note.page,
      top: note.top,
      title: note.title,
      node: (
        <ConceptNote
          slot={`pdf:${note.page}:${index}`}
          ids={ranked(note.ids)}
          map={course}
          card={conceptCard.controls}
        />
      ),
    }))
    // `ranked` follows `courseRank`, which follows `course`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    view,
    course,
    textAvailable,
    notes,
    sections,
    outline,
    pdfOwnNotes,
    pdfContents,
    conceptCard.controls,
  ])
  const criticismMargin = useMemo<PdfMarginNote[]>(
    () =>
      view !== 'pdf'
        ? []
        : criticismPdfNotes.map((note) => {
            const [place] = note.places
            return {
              key: `criticism:${note.key}`,
              page: place.page,
              top: Math.max(0, (place.rects[0]?.[1] ?? 0) - 4),
              title: '',
              node: (
                <CriticismNote
                  slot={`pdf:${note.key}`}
                  numbers={note.numbers}
                  criticisms={criticisms}
                  quote={note.quote}
                  places={note.places}
                  card={criticismCard.controls}
                  onLight={lightCriticism}
                />
              ),
            }
          }),
    [view, criticismPdfNotes, criticisms, criticismCard.controls, lightCriticism],
  )
  const pdfNotes = useMemo(
    () => [...(lectureNote ? [lectureNote] : []), ...conceptNotes, ...criticismMargin],
    [lectureNote, conceptNotes, criticismMargin],
  )
  const closeConcept = conceptCard.close
  useLayoutEffect(() => closeConcept(), [view, ref, closeConcept])
  const closeCriticism = criticismCard.close
  useLayoutEffect(() => {
    closeCriticism()
    setCriticismLights([])
  }, [view, ref, closeCriticism])
  // Stacked so they never overlap, each tied to its heading by a curve.
  useMarginNotes(
    pageRef,
    view === 'pdf'
      ? pdfNotes.map((note) => note.key).join(',')
      : view === 'text'
        ? [...(course ? [...notes.keys()] : []), ...criticismNotes.map((note) => note.key)].join(
            ',',
          )
        : '',
  )
  const openCriticism = criticismCard.card
  const openCriticismNumber = openCriticism ? criticismOf(openCriticism.id) : null
  // A hovered note's passage in the text, as boxes behind it like a lit
  // answer's; in the PDF, as places the pages draw.
  // A criticism's passage, lit in the text: measured again whenever the
  // column reflows, as an answer's passages are (the card opening, the notes
  // moving into the margin, the contents folding). Measured once, it stayed
  // where the words had been, half a line low and off to the side (Patrick,
  // 2026-12-22).
  const [criticismBoxes, setCriticismBoxes] = useState<LitBox[]>([])
  useLayoutEffect(() => {
    const article = articleRef.current
    if (!criticismLight || !('ranges' in criticismLight) || !article) {
      setCriticismBoxes([])
      return
    }
    const { ranges } = criticismLight
    const measure = () => setCriticismBoxes(boxesOf(ranges, article))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(article)
    return () => observer.disconnect()
  }, [criticismLight])
  const criticismPlaces =
    criticismLight && 'places' in criticismLight ? criticismLight.places : undefined
  const openConcept = conceptCard.card
  // The card's id is the chip's (its note and its concept): the concept alone.
  const openConceptId = openConcept ? conceptOf(openConcept.id) : null

  const openCard = citationCard.card
  const cardEntry = openCard ? bibliography.get(openCard.id) : undefined
  const cardPaper = openCard ? cited[openCard.id] : undefined
  // ✦ on a figure (v10.15.0, Patrick: "extend the interactive icon to
  // figures in the reader as well"): one of the paper's own, credited to
  // it, or a concept card's. Nova has the visualizer rebuild it in the
  // chat, the figure's picture sent along, as ✦ does on any figure card.
  const makeInteractive = useCallback(
    (figure: AnswerFigure) => {
      onAssistant?.()
      void dispatch(
        askReader({
          threadId: thread.id,
          question: interactiveMessage(figure),
          provider,
          figure: chosenFigure(figure),
        }),
      )
    },
    [dispatch, onAssistant, provider, thread.id],
  )
  const links = useMemo(
    () => ({
      bibliography,
      cite: citationCard.controls,
      jump,
      enlarge: setEnlarged,
      // The paper's own figures carry no credit of their own: it's this paper.
      interactive: nova
        ? (figure: AnswerFigure) =>
            makeInteractive({ ...figure, title: figure.title ?? paperTitle })
        : undefined,
    }),
    [bibliography, citationCard.controls, jump, nova, makeInteractive, paperTitle],
  )

  // A contents entry clicked stays the active one until the reader scrolls
  // by hand.
  const [pinnedId, setPinnedId] = usePinnedEntry(pageRef)
  // Whether the pane is at the top of the paper: the button over it is the
  // ↑ to the cards there, and Back to top anywhere below.
  const atTop = useAtTop(pageRef, view)
  useLayoutEffect(() => setPinnedId(null), [view, setPinnedId])

  // The contents follow the reading: the active entry is the last heading
  // that has scrolled past the top third of the page.
  useEffect(() => {
    const page = pageRef.current
    if (!page || contents.length === 0 || view === 'pdf') return
    const update = () => {
      const line = page.getBoundingClientRect().top + page.clientHeight / 3
      let current: string | null = contents[0].id
      for (const section of contents) {
        const heading = document.getElementById(readerDomId(section.id))
        if (heading && heading.getBoundingClientRect().top <= line) current = section.id
        else if (heading) break
      }
      setActiveId(current)
    }
    update()
    page.addEventListener('scroll', update, { passive: true })
    return () => page.removeEventListener('scroll', update)
  }, [contents, view])

  // In the PDF view: the page in view is the last whose top has passed the
  // top third of the pane, and the outline's active entry is the last one
  // whose heading has — its place on its page when known, else its page's
  // top (several sections can start on one page).
  const [outlineActive, setOutlineActive] = useState<string | null>(null)
  useEffect(() => {
    const pane = pageRef.current
    if (!pane || view !== 'pdf' || !pdfInfo) return
    const update = () => {
      const line = pane.getBoundingClientRect().top + pane.clientHeight / 3
      const pages = Array.from(pane.querySelectorAll<HTMLElement>('.reader-pdf-page'))
      let current = 1
      for (const element of pages) {
        if (element.getBoundingClientRect().top <= line)
          current = Number(element.dataset.sectionId?.slice('page:'.length)) || current
        else break
      }
      setPdfPage(current)
      let active: string | null = null
      outline.forEach((entry, index) => {
        const element = pages[entry.page - 1]
        if (!element) return
        const top = element.getBoundingClientRect().top + (entry.top ?? 0) * pdfScale(element)
        if (top <= line) active = `outline-${index}`
      })
      setOutlineActive(active)
    }
    update()
    pane.addEventListener('scroll', update, { passive: true })
    return () => pane.removeEventListener('scroll', update)
  }, [view, pdfInfo, outline])
  // A citation's page (a library source's `[Sn, p.N]`, 2026-12-22): glided
  // to over pages already open, a plain jump into a PDF still opening (it
  // would glide from the top otherwise).
  const [seenJump, setSeenJump] = useState<number | null>(null)
  const [pendingJump, setPendingJump] = useState<{ page: number; smooth: boolean } | null>(null)
  if (goTo && goTo.seq !== seenJump) {
    setSeenJump(goTo.seq)
    setPendingJump({ page: goTo.page, smooth: !!pdfInfo })
  }
  useEffect(() => {
    if (!pendingJump || !pdfInfo || view !== 'pdf') return
    const element = document.getElementById(pdfPageId(pendingJump.page))
    const pane = pageRef.current
    if (element && pane)
      pane.scrollTo({
        top: element.offsetTop - 16,
        behavior: pendingJump.smooth ? 'smooth' : 'auto',
      })
    setPendingJump(null)
  }, [pendingJump, pdfInfo, view])
  // The page box (the library viewer's, for every PDF since 2026-12-22): the
  // page in view, and typed, the one to go to; a draft while typing.
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  /**
   * Go to a typed page at once (Patrick: no glide for this one), clamped to
   * the PDF's pages; anything not a number puts the box back.
   *
   * @param typed What was typed.
   */
  const goToPage = (typed: string) => {
    setPageDraft(null)
    const total = pdfInfo?.pages ?? 0
    const wanted = Number.parseInt(typed, 10)
    if (!total || !Number.isFinite(wanted)) return
    const target = Math.min(Math.max(wanted, 1), total)
    const element = document.getElementById(pdfPageId(target))
    const pane = pageRef.current
    if (!element || !pane) return
    pane.scrollTo({ top: element.offsetTop - 16, behavior: 'auto' })
    setPdfPage(target)
  }
  const shownActiveId = pinnedId ?? (view === 'pdf' ? outlineActive : activeId)
  const railEntries = useMemo(
    () =>
      contents.map(
        (section): ContentsEntry => ({
          id: section.id,
          level: section.level,
          number: section.number,
          title: <Inlines inlines={section.title} />,
          label: plainText(section.title),
        }),
      ),
    [contents],
  )

  // Where the reader is (v8.44.0): the section or page at the top of the
  // pane and how far into it, kept as they scroll and saved on the thread
  // when the Reader closes, so it reopens there (Patrick: coming back from a
  // lesson in the Knowledge Graph meant finding the place again by hand).
  const place = useRef<ReaderPlace | null>(null)
  useEffect(() => {
    const pane = pageRef.current
    if (!pane || !view) return
    let frame = 0
    const track = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const top = pane.getBoundingClientRect().top
        let found: { at: string; fraction: number } | null = null
        for (const element of Array.from(pane.querySelectorAll<HTMLElement>('[data-section-id]'))) {
          const box = element.getBoundingClientRect()
          if (box.top > top + 1) break
          found = {
            at: element.dataset.sectionId ?? '',
            fraction: box.height ? (top - box.top) / box.height : 0,
          }
        }
        place.current = found?.at ? { view, ...found } : null
      })
    }
    pane.addEventListener('scroll', track, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      pane.removeEventListener('scroll', track)
    }
  }, [view])
  const threadId = thread.id
  useEffect(
    () => () => {
      if (place.current) dispatch(threadReaderPlaceSet({ id: threadId, place: place.current }))
    },
    [dispatch, threadId],
  )
  // Back to that place once, when its view is laid out: the text once the
  // document is in, the PDF once its pages are sized.
  const restored = useRef(false)
  const saved = thread.readerPlace
  const laidOut = view === 'text' ? !!doc?.available : view === 'pdf' ? !!pdfInfo : false
  useEffect(() => {
    if (restored.current || !laidOut) return
    restored.current = true
    const pane = pageRef.current
    if (!pane || !saved || saved.view !== view) return
    const frame = requestAnimationFrame(() => {
      const element = Array.from(pane.querySelectorAll<HTMLElement>('[data-section-id]')).find(
        (candidate) => candidate.dataset.sectionId === saved.at,
      )
      if (!element) return
      const box = element.getBoundingClientRect()
      pane.scrollTop += box.top - pane.getBoundingClientRect().top + saved.fraction * box.height
    })
    return () => cancelAnimationFrame(frame)
  }, [laidOut, saved, view])

  // The assistant opens on the section in view, or the page in the PDF view
  // (askReader's own note of it).
  useEffect(() => {
    setReadingSection(thread.id, view === 'pdf' ? `page:${pdfPage}` : activeId)
  }, [thread.id, view, pdfPage, activeId])

  // The highlight menu (v8.38.0): Explain and Simplify ask the Reader's
  // assistant about the passage, opening it; Chat attaches the passage to its
  // bar. Formulas are read as their LaTeX (`selectionText`).
  const { selection, clear: clearSelection } = useTextSelection(
    view === 'pdf' ? pdfRef : articleRef,
    view === 'pdf' ? !!pdfInfo : !!doc?.available,
    readerSelectionText,
  )

  // An answer's passages, lit (v8.45.0, stage 6): the Reader Assistant sets
  // them (an answer finishing, an answer or a quote clicked); here they're
  // found in the text and lit, and gone to when asked. The PDF view lights
  // places instead, where the passage was highlighted and where the server
  // finds the quotes (`usePdfPassages`). They stay lit until something else
  // is chosen: another answer, the same one again, Esc, or a passage the
  // reader highlights themselves (Patrick).
  const litPassages = useAppSelector((state) => state.highlight?.passages)
  const lit = litPassages?.threadId === thread.id ? litPassages : null
  const passageScroll = lit?.scroll ?? 0
  const pdfLight = useMemo<PdfLight | null>(
    () =>
      lit && (lit.passage || lit.places.length || lit.labels.length || lit.quotes.length)
        ? { passage: lit.passage, places: lit.places, labels: lit.labels, quotes: lit.quotes }
        : null,
    [lit],
  )
  const pdfPaper = useMemo(() => (ref ? { ref, provider } : null), [ref, provider])
  const { lit: pdfLit, missing: pdfMissing } = usePdfPassages(
    view === 'pdf' ? pdfPaper : null,
    pageRef,
    pdfLight,
    passageScroll,
  )
  const seenPassageScroll = useRef(passageScroll)
  const [textLit, setTextLit] = useState<LitBox[]>([])
  // Part of a passage asked in the PDF that the text has nowhere (v8.48.0):
  // the reader is told, and offered the PDF (Patrick).
  const [textMissing, setTextMissing] = useState(false)
  // The view a missing part can be found in, when there is one to go to.
  const otherView: ReaderView | null =
    view === 'text' && textMissing && ref && !pdfFailure
      ? 'pdf'
      : view === 'pdf' && pdfMissing && doc?.available
        ? 'text'
        : null
  // The view the text's light was last shown in: arriving from the PDF view
  // with something lit goes to it (Patrick).
  const litView = useRef(view)
  useEffect(() => {
    const article = articleRef.current
    const pane = pageRef.current
    const arrived = litView.current !== view
    litView.current = view
    setTextMissing(false)
    if (view !== 'text' || !doc?.available || !article || !pane || !lit) {
      setTextLit([])
      return
    }
    // The passage by its labels, whole (v8.48.0: "Figure 1", "(6)", which a
    // passage asked in the PDF carries too), then by its words; then the
    // answer's quotes.
    const index = indexText(article)
    const labelled = labelElements(article, lit.labels)
    const labelRanges = labelled.elements.map((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return range
    })
    const passageRanges = lit.passage ? findPassage(article, index, lit.passage) : []
    const ranges = [
      ...labelRanges,
      ...passageRanges,
      ...lit.quotes.flatMap((quote) => findPassage(article, index, quote)),
    ]
    // Asked in the PDF (it has places there), and part of it has no place here.
    setTextMissing(
      lit.places.length > 0 &&
        (labelled.missing > 0 || (!passageRanges.length && !labelRanges.length)),
    )
    // Measured again whenever the column reflows (a resize, the contents
    // folding, the notes moving into the margin).
    const measure = () => setTextLit(ranges.length ? boxesOf(ranges, article) : [])
    measure()
    const asked = passageScroll !== seenPassageScroll.current
    seenPassageScroll.current = passageScroll
    if ((asked || arrived) && ranges[0]) scrollToRange(pane, ranges[0])
    if (!ranges.length || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(article)
    return () => observer.disconnect()
  }, [view, doc, lit, passageScroll])
  const anyPassages = !!pdfLight
  useEffect(() => {
    if (!anyPassages) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch(passagesCleared())
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [anyPassages, dispatch])
  // Only a new selection lets them go: one still standing when an answer to
  // it finishes (Explain, say) mustn't put out what that answer lit.
  const passagesLitNow = useRef(anyPassages)
  passagesLitNow.current = anyPassages
  useEffect(() => {
    if (selection && passagesLitNow.current) dispatch(passagesCleared())
  }, [selection, dispatch])

  /**
   * Ask about a passage, or attach it to the assistant's bar (Chat).
   *
   * @param action Which of the menu's actions.
   * @param passage Its words.
   * @param from Where it is from, as a phrase.
   * @param places Where it sits in the PDF, when it's from there.
   * @param figures Figures boxed in the text, by their images' sources
   *   (v8.48.0): the model sees them.
   * @param labels The labels it covers (v8.48.0), for the other view to
   *   light it by.
   */
  const send = (
    action: (typeof MENU)[number]['action'] | 'interactive',
    passage: string,
    from: string,
    places: PdfPlace[] | undefined,
    figures?: string[],
    labels?: string[],
  ) => {
    const pictured = figures?.length ? figures : undefined
    const labelled = labels?.length ? labels : undefined
    // In a library source, the page says which source it's from too, as the
    // library's viewer said it: the chat holds questions on many.
    const where = sourceId ? `${from} of ${thread.title}` : from
    if (action === 'chat') {
      onAssistant?.({ text: passage, from: where, places, figures: pictured, labels: labelled })
      return
    }
    onAssistant?.()
    void dispatch(
      askReader({
        threadId: thread.id,
        question: readerMessage(action, passage, where),
        provider,
        places,
        figures: pictured,
        labels: labelled,
      }),
    )
  }

  // A box drawn with ⌥-drag (`useBoxDraw`), for an equation, a figure or a
  // table. Over the PDF (v8.46.0) it's a place: its words are read as soon
  // as it's drawn, and it's asked about like a highlight, pictured. Over the
  // text (v8.48.0) it takes the whole elements it touches, snapping to
  // them, each read in its best form, a figure sent as its image
  // (`textBox.ts`).
  const boxFrames = view === 'pdf' ? PDF_FRAMES : TEXT_FRAMES
  const {
    box,
    moved: boxMoved,
    clear: clearBox,
  } = useBoxDraw(
    pageRef,
    (view === 'pdf' && !!ref && !pdfFailure) || (view === 'text' && !!doc?.available),
    boxFrames,
  )
  const boxRead = useRef<Promise<{ text: string; labels: string[]; pictured: boolean }> | null>(
    null,
  )
  // Whether the PDF box holds a picture (v10.11.0), once its read is back:
  // only then does its menu offer ✦, to rebuild it as an interactive visual.
  const [boxPictured, setBoxPictured] = useState<DrawnBox | null>(null)
  const boxDone = box?.done ? box : null
  // What a box over the text took; null for one that touched nothing.
  const textBoxed = useMemo(() => {
    const article = articleRef.current
    return boxDone && view === 'text' && article ? readBox(article, boxDone.rect) : null
  }, [boxDone, view])
  useEffect(() => {
    if (boxDone && view === 'text' && !textBoxed) clearBox()
  }, [boxDone, view, textBoxed, clearBox])
  useEffect(() => {
    const read =
      boxDone && view === 'pdf' && ref
        ? fetchPdfPassage(ref, provider, { places: [boxPlace(boxDone)] })
        : null
    boxRead.current = read
    setBoxPictured(null)
    void read?.then((done) => {
      if (done.pictured && boxRead.current === read) setBoxPictured(boxDone)
    })
    if (boxDone && passagesLitNow.current) dispatch(passagesCleared())
  }, [boxDone, view, ref, provider, dispatch])
  const boxMenu = useMemo(() => {
    const pane = pageRef.current
    const shown = textBoxed && boxDone ? { ...boxDone, rect: textBoxed.rect } : boxDone
    const onScreen = shown && pane ? boxOnScreen(pane, boxFrames, shown) : null
    return onScreen ? { text: '', ...pillAnchor(onScreen) } : null
    // boxMoved: the page scrolled under the box, so its menu moves too.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [boxDone, textBoxed, boxFrames, boxMoved])
  // ✦ on the box (v10.11.0): over a picture in the PDF, or a box over the
  // text that took a figure.
  const boxHasFigure =
    !!boxDone && (textBoxed ? textBoxed.figures.length > 0 : boxPictured === boxDone)
  const pickBox = async (action: (typeof MENU)[number]['action'] | 'interactive') => {
    if (!boxDone) return
    if (textBoxed) {
      const holder = textBoxed.elements[0].closest<HTMLElement>('[data-passage-from]')
      clearBox()
      if (holder?.dataset.sectionId) setReadingSection(thread.id, holder.dataset.sectionId)
      send(
        action,
        textBoxed.text || BOXED_AREA,
        holder?.dataset.passageFrom ?? 'the paper',
        undefined,
        textBoxed.figures,
        labelsOf(textBoxed.elements),
      )
      return
    }
    const read = await boxRead.current
    clearBox()
    setReadingSection(thread.id, `page:${boxDone.page}`)
    // A figure has no words: the picture is the passage.
    send(
      action,
      read?.text || BOXED_AREA,
      `page ${boxDone.page}`,
      [boxPlace(boxDone)],
      undefined,
      read?.labels,
    )
  }

  const pick = async (action: (typeof MENU)[number]['action'], browserPassage: string) => {
    // Where it's from, and where it sits on the page, must be read while the
    // text is still selected.
    const source = selectionSource()
    const live = window.getSelection()
    const range = live?.rangeCount ? live.getRangeAt(0) : null
    const pages = pdfRef.current
    const span = view === 'pdf' && range && pages ? selectionSpan(range, pages) : null
    // In the text, the equations and figures it reaches, by label (v8.48.0).
    const article = articleRef.current
    let labels = view === 'text' && range && article ? labelsInRange(range, article) : []
    clearSelection()
    if (source.sectionId) setReadingSection(thread.id, source.sectionId)
    // In the PDF view, the words are the PDF's own from where the drag began
    // to where it ended, in reading order (v8.45.0), and their places are
    // what the answer lights again; the browser's reading of pdf.js's text
    // layer only stands in when that read fails.
    let passage = browserPassage
    let where: PdfPlace[] | undefined
    if (span && ref) {
      const read = await fetchPdfPassage(ref, provider, { span })
      if (read.text) passage = read.text
      if (read.places.length) where = read.places
      labels = read.labels
    }
    send(action, passage, source.from, where, undefined, labels)
  }

  // **Esc lets go of one thing at a time** (the library viewer's rule, kept
  // for a source's Reader): a selection, a drawn box, a lit passage or an
  // enlarged figure first, each by its own listener, and only then
  // `onEscape`. What's up is read when the key comes, in the capture phase,
  // ahead of those listeners and of the re-render their letting go causes:
  // a real keypress runs React between listeners, so state read in a later
  // one had already moved on (the viewer's first fix closed with the box).
  const escUp = useRef(false)
  escUp.current = !!selection || !!boxDone || anyPassages || !!enlarged
  useEffect(() => {
    if (!onEscape) return
    let holding = false
    const onCapture = (event: KeyboardEvent) => {
      if (event.key === 'Escape') holding = escUp.current
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || holding || event.defaultPrevented) return
      // Typing (Nova's bar, a field): Esc is the field's.
      const target = event.target
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      if (!typing) onEscape()
    }
    window.addEventListener('keydown', onCapture, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onCapture, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [onEscape])

  const paper = thread.paper
  const title = doc?.available && doc.title.length > 0 ? doc.title : null
  const fallbackTitle = paper?.title ?? thread.data.graph_ref?.seed.title ?? thread.title
  const arxivId = paper?.arxiv_id ?? thread.data.graph_ref?.seed.arxiv_id
  // Your own PDF of the paper (v9.27.0): offered where the Reader has
  // nothing to show, and from the controls to replace the PDF it shows.
  // Since v9.30.0 it isn't put in the library unless the reader adds it.
  const libraryAvailable = useAppSelector(selectLibrary).available
  const attach = useAttachPdf(
    ref ? { ref, title: fallbackTitle } : null,
    attached,
    libraryAvailable,
    {
      onAttached: (attachment) => {
        const replaced = attachment.id !== attached?.id
        setAttached(attachment)
        if (attachment.in_library) void dispatch(loadLibrary())
        if (!replaced) return // the same PDF, now in the library too
        setPdfInfo(null)
        setPdfFailure(null)
        if (view !== 'pdf') chooseView('pdf')
      },
      onRemoved: () => {
        setAttached(null)
        setPdfInfo(null)
        setPdfFailure(null)
      },
    },
  )
  const attachLine = attach.status && (
    <p className="reader-lit-note reader-attach-note" role="status">
      {attach.status}
    </p>
  )
  const attachButton = (
    <button
      type="button"
      className="reader-retry reader-upload"
      onClick={attach.pick}
      disabled={attach.busy}
    >
      <UploadGlyph />
      Upload PDF
    </button>
  )

  // The zoom shows in the PDF view only (it folds away in the text).
  const zoomShown = view === 'pdf' && !pdfFailure
  let body: ReactNode
  if (view === 'pdf' && ref && !pdfFailure && attached === undefined) {
    body = (
      <div className="reader-status">
        <span className="spin" /> Reading the paper…
      </div>
    )
  } else if (view === 'pdf' && ref && !pdfFailure) {
    body = (
      <PdfView
        key={`${ref}:${attached?.id ?? ''}`}
        url={pdfUrl(ref, provider, attached?.id)}
        busyKey={`reader:${ref}:pdf`}
        root={pageRef}
        textRef={pdfRef}
        onLoaded={setPdfInfo}
        onFailed={setPdfFailure}
        notes={pdfNotes}
        // Room for the margin always: the lecture's note is there from the
        // moment the title is found, and the pages mustn't shift for it. A
        // library source has no notes, so its pages take the room.
        // A source's PDF has no notes until it has a course (2026-12-22).
        margin={sourceId && !course ? 0 : PDF_NOTES_ROOM}
        zoom={zoom}
        box={view === 'pdf' ? box : null}
        lit={pdfLit}
        marked={criticismPlaces}
        figures={pdfFigures}
        onFigure={
          nova
            ? (figure) =>
                makeInteractive({
                  image: figure.image,
                  label: figure.label,
                  title: paperTitle,
                  caption: '',
                })
            : undefined
        }
      />
    )
  } else if (sourceId) {
    // A library source's PDF wouldn't open: nothing else to offer.
    body = (
      <div className="reader-status reader-unavailable">
        <h2>Couldn’t open this PDF</h2>
        <p>
          Its stored copy is missing or unreadable. Remove it from your library and add it again.
        </p>
      </div>
    )
  } else if (view === 'pdf' && doc?.available) {
    // The reader chose the PDF and it wouldn't open: say so, and offer the text.
    body = (
      <div className="reader-status reader-unavailable">
        <h2>Couldn’t open the PDF</h2>
        <p>
          This paper’s PDF couldn’t be downloaded or opened here. Its text is still readable, or
          upload your own copy of the PDF.
        </p>
        <div className="reader-actions">
          <button type="button" className="reader-retry" onClick={() => chooseView('text')}>
            Show the text
          </button>
          {ref && attachButton}
        </div>
        {attachLine}
      </div>
    )
  } else if (!doc) {
    body = (
      <div className="reader-status">
        <span className="spin" /> Reading the paper…
      </div>
    )
  } else if (!doc.available) {
    const message = UNAVAILABLE[doc.reason]
    body = (
      <div className="reader-status reader-unavailable">
        <h2>{message.title}</h2>
        <p>{doc.reason === 'not_arxiv' && paper?.url ? NOT_ARXIV_WITH_ABSTRACT : message.body}</p>
        <div className="reader-actions">
          {doc.reason === 'error' && (
            <button
              type="button"
              className="reader-retry"
              onClick={() => {
                setPdfFailure(null)
                setAttempt((count) => count + 1)
              }}
            >
              Try again
            </button>
          )}
          {doc.reason === 'no_render' && arxivId && (
            <a
              className="reader-retry"
              href={`https://arxiv.org/pdf/${arxivId}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              Open the PDF on arXiv
            </a>
          )}
          {/* Nothing to read here, but the paper's own page has its abstract
            (v9.24.0, Patrick): a DOI, a Semantic Scholar or OpenAlex page. */}
          {doc.reason === 'not_arxiv' && paper?.url && (
            <a className="reader-retry" href={paper.url} target="_blank" rel="noreferrer noopener">
              Open Abstract ↗
            </a>
          )}
          {ref && attachButton}
        </div>
        {attachLine}
      </div>
    )
  } else {
    body = (
      <ReaderLinksContext.Provider value={links}>
        <article
          className={`reader-article${(course && notes.size) || criticismsBySection.size ? ' has-notes' : ''}`}
          ref={articleRef}
        >
          {view === 'text' && box && (
            // While drawn, the box as dragged; once let go, snapped to what
            // it took.
            <div
              className="reader-text-box"
              aria-hidden="true"
              style={boxStyle(textBoxed?.rect ?? box.rect)}
            />
          )}
          {textLit.map((box, index) => (
            <div key={index} className="reader-text-lit" aria-hidden="true" style={box} />
          ))}
          {criticismBoxes.map((box, index) => (
            <div
              key={`criticism:${index}`}
              className="reader-text-lit is-criticism"
              aria-hidden="true"
              style={box}
            />
          ))}
          <header className="reader-header">
            <h1>{title ? <Inlines inlines={title} /> : fallbackTitle}</h1>
            {paper?.authors && (
              <p className="reader-meta">
                <AuthorList key={thread.id} authors={paper.authors} />
                {paper.year ? ` · ${paper.year}` : ''}
              </p>
            )}
            {lectureButton}
          </header>
          {doc.abstract.length > 0 && (
            <section className="reader-abstract" data-passage-from="the abstract">
              <h2>Abstract</h2>
              <Blocks blocks={doc.abstract} />
            </section>
          )}
          {doc.sections.map((section) => {
            const level = Math.min(section.level, 4)
            const Heading = (['h2', 'h3', 'h4', 'h5'] as const)[level - 1]
            return (
              <section
                key={section.id}
                className={`reader-section reader-level-${level}`}
                data-section-id={section.id}
                data-passage-from={passageFrom(section)}
              >
                {section.title.length > 0 && (
                  <Heading id={readerDomId(section.id)} className="reader-section-title">
                    {section.number && (
                      <span className="reader-section-number">{section.number}</span>
                    )}
                    <Inlines inlines={section.title} />
                  </Heading>
                )}
                {course && notes.has(section.id) && (
                  <ConceptNote
                    slot={section.id}
                    ids={ranked(notes.get(section.id) ?? [])}
                    map={course}
                    card={conceptCard.controls}
                  />
                )}
                {criticismsBySection.get(section.id)?.map((note) => (
                  <CriticismNote
                    key={note.key}
                    slot={note.key}
                    numbers={note.numbers}
                    criticisms={criticisms}
                    quote={note.quote}
                    card={criticismCard.controls}
                    onLight={lightCriticism}
                  />
                ))}
                <Blocks blocks={section.blocks} />
              </section>
            )
          })}
          {doc.bibliography.length > 0 && (
            <section className="reader-references" data-passage-from="the references">
              <h2 id={readerDomId('bib')}>References</h2>
              <ol>
                {doc.bibliography.map((entry) => (
                  <ReferenceEntry key={entry.id} entry={entry} cite={citationCard.controls} />
                ))}
              </ol>
            </section>
          )}
          <footer className="reader-credit">
            Text from{' '}
            <a
              href={doc.source?.url ?? `https://arxiv.org/html/${arxivId ?? ref ?? ''}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {doc.source?.name === 'ar5iv' ? 'ar5iv' : 'arXiv’s HTML'}
            </a>
            , a render of the paper’s LaTeX.
          </footer>
        </article>
      </ReaderLinksContext.Provider>
    )
  }

  return (
    <div
      className="reader"
      style={{ '--contents-width': `${rail.panel.width}px` } as CSSProperties}
    >
      {attach.input}
      {contents.length > 0 && (
        <ContentsRail
          rail={rail}
          entries={railEntries}
          activeId={shownActiveId}
          onPick={(id) => {
            setPinnedId(id)
            jump(id)
          }}
          id="reader-contents"
          tour="reader-contents"
        />
      )}
      {/* The shell's overlays go over the reading pane, not the whole
          Reader, so the ↑ back centres over the text, not the contents. */}
      <div
        className={`reader-main${rail.glide ? ` glide-${rail.glide}` : ''}`}
        onAnimationEnd={(event) => rail.onGlideEnd(event.animationName)}
      >
        {children}
        {/* One button over the paper, two jobs: Back to top scrolled down,
            the ↑ to the cards at the top (`tools/ScrollNav`). */}
        <ScrollNav
          atTop={atTop}
          thread={thread}
          tool="reader"
          paperTitle={thread.title}
          topTitle={`Back to the top of the ${threadSourceId(thread) ? 'document' : 'paper'}`}
          scrolledAway={scrolledAway}
          onTop={() => {
            setPinnedId(null)
            const pane = pageRef.current
            if (pane) glideTo(pane, () => 0)
          }}
        />
        <div
          key={view ?? 'loading'}
          className={`reader-page${view === 'pdf' ? ' reader-page-pdf' : ''}${slide ? ` ${slide}` : ''}`}
          ref={pageRef}
          data-tour="reader-page"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setSlide(null)
          }}
        >
          {body}
          {openCard && cardEntry && view === 'text' && (
            <CitationCard
              entry={cardEntry}
              paper={cardPaper}
              matching={matching}
              provider={provider}
              inGraph={graph ? graph.nodes.some((node) => node.id === cardPaper?.id) : null}
              pinned={openCard.pinned}
              inList={!!openCard.anchor.closest('.reader-references')}
              placement={openCard.placement}
              actions={citationActions}
              onClose={citationCard.close}
              onPointerEnter={citationCard.keep}
              onPointerLeave={citationCard.release}
            />
          )}
          {openCriticism && openCriticismNumber && criticisms[openCriticismNumber - 1] && (
            <CriticismCard
              number={openCriticismNumber}
              criticism={criticisms[openCriticismNumber - 1]}
              pinned={openCriticism.pinned}
              placement={openCriticism.placement}
              onOpen={() => {
                closeCriticism()
                if (criticisedId) focusCriticism(criticisedId, openCriticismNumber)
                // The Criticisms card then offers the way back here.
                dispatch(
                  threadReturnSet({
                    id: thread.id,
                    returnTo: { tool: 'reader', from: 'reviews' },
                  }),
                )
                void dispatch(openTool('reviews'))
              }}
              onClose={closeCriticism}
              onPointerEnter={criticismCard.keep}
              onPointerLeave={criticismCard.release}
            />
          )}
          {openConcept && openConceptId && course && (
            <ConceptCard
              id={openConceptId}
              map={course}
              pinned={openConcept.pinned}
              placement={openConcept.placement}
              onToggleKnown={() =>
                dispatch(knowledgeKnownToggled({ threadId: thread.id, nodeId: openConceptId }))
              }
              onOpen={() => {
                closeConcept()
                dispatch(knowledgeOpened({ threadId: thread.id, nodeId: openConceptId }))
                // The Knowledge Graph then offers the way back here.
                dispatch(
                  threadReturnSet({
                    id: thread.id,
                    returnTo: { tool: 'reader', from: 'knowledge' },
                  }),
                )
                navigate('knowledge')
              }}
              onClose={closeConcept}
              onEnlarge={setEnlarged}
              onInteractive={nova ? makeInteractive : undefined}
              onPointerEnter={conceptCard.keep}
              onPointerLeave={conceptCard.release}
            />
          )}
        </div>
        {/* Text or PDF (v8.40.0), remembered on the thread. Shown even when
            there's no text (Patrick), its Text button saying why; hidden only
            when neither the text nor the PDF could be had. */}
        {doc && !(pdfFailure && !doc.available) && (
          <div className="reader-bottom-bar">
            {/* Part of what an answer lit has no place in this view
                (v8.48.0): said, with the other view a click away (Patrick).
                The view switch goes to it there. */}
            {attachLine}
            {otherView && !attachLine && (
              <p className="reader-lit-note" role="status">
                Part of this passage isn’t in the {view === 'pdf' ? 'PDF' : 'text'}
                <button type="button" onClick={() => chooseView(otherView)}>
                  Show in {otherView === 'pdf' ? 'PDF' : 'text'}
                </button>
              </p>
            )}
            <div className="reader-controls" data-tour="reader-view-switch">
              {/* A library source is its PDF alone: no switch to offer. */}
              {!sourceId && (
                <div
                  className={`reader-view-switch${view === 'pdf' ? ' on-pdf' : ''}`}
                  role="group"
                  aria-label="Show the paper as"
                >
                  <span className="reader-view-thumb" aria-hidden="true" />
                  <button
                    type="button"
                    aria-pressed={view === 'text'}
                    // Not `disabled`: some browsers show no tooltip on a disabled button.
                    aria-disabled={!doc.available}
                    onClick={() => doc.available && chooseView('text')}
                    title={
                      doc.available
                        ? 'Read the paper’s text: typeset equations, live citations'
                        : NO_TEXT[doc.reason]
                    }
                    aria-label="Text"
                  >
                    {/* Marks, not words (Patrick: the bar grew too long). */}
                    <svg className="reader-view-icon" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 4h10M3 7h10M3 10h10M3 13h6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === 'pdf'}
                    onClick={() => chooseView('pdf')}
                    title="Read the paper as its PDF: the original layout"
                    aria-label="PDF"
                  >
                    <svg className="reader-view-icon" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M4 1.75h5.25L12.5 5v9.25H4z" />
                      <path d="M9 1.75V5.25h3.5" />
                    </svg>
                  </button>
                </div>
              )}
              {/* Zoom (v8.44.0, Patrick): a small window shrank the PDF past
                  reading. Steps around fitting the width; the percentage goes
                  back to fitting. Always there, so switching to the PDF can
                  grow it out from the switch, left to right, and switching
                  back fold it away; out of reach while folded. */}
              <div
                className={`reader-zoom-fold${zoomShown ? ' open' : ''}${sourceId ? ' is-first' : ''}`}
                inert={!zoomShown}
                aria-hidden={!zoomShown}
              >
                <div className="reader-zoom">
                  {/* The page (the library viewer's, Patrick): the one in view,
                      and typed, the one to go to, behind the zoom's line. */}
                  {pdfInfo && (
                    <label
                      className="reader-page-box"
                      title="Type a page and press Enter to go to it"
                    >
                      <input
                        className="reader-page-input"
                        type="text"
                        inputMode="numeric"
                        aria-label="Page"
                        value={pageDraft ?? String(pdfPage)}
                        // As wide as the digits in it, so "1 / 10" sits as
                        // centred as "87 / 968" (Patrick: a box sized for
                        // the last page left a gap before a short one).
                        style={{
                          width: `calc(${Math.max(1, (pageDraft ?? String(pdfPage)).length)}ch + 8px)`,
                        }}
                        onFocus={(event) => event.currentTarget.select()}
                        onChange={(event) =>
                          setPageDraft(event.target.value.replace(/[^0-9]/g, ''))
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            goToPage(event.currentTarget.value)
                            event.currentTarget.blur()
                          } else if (event.key === 'Escape') {
                            // Puts the box back, not the Reader away.
                            event.preventDefault()
                            setPageDraft(null)
                            event.currentTarget.blur()
                          }
                        }}
                        onBlur={() => setPageDraft(null)}
                      />
                      <span className="reader-page-total">/ {pdfInfo.pages}</span>
                    </label>
                  )}
                  {/* Zoom and your own PDF fold away to the side, behind a
                      chevron (Patrick: the bar had grown too long), and the
                      Reader remembers which way they were left. The page
                      stays out: it's what's read most. */}
                  <div
                    className={`reader-tools-fold${toolsOpen ? ' open' : ''}`}
                    inert={!toolsOpen}
                    aria-hidden={!toolsOpen}
                  >
                    <div className="reader-tools">
                      <div className="reader-zoom-steps" role="group" aria-label="Zoom">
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
                      {/* Your own PDF (v9.27.0): the paper's copy replaced
                          with one you have, a better scan or the publisher's. */}
                      {ref && !sourceId && (
                        <button
                          type="button"
                          className="reader-attach"
                          onClick={attached ? attach.manage : attach.pick}
                          disabled={attach.busy}
                          title={
                            attached
                              ? `Reading your PDF, “${attached.filename}”. Replace it, add it to your library, or remove it`
                              : 'Upload your own copy of this paper’s PDF to read instead'
                          }
                          aria-label="Upload PDF"
                        >
                          📎
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="reader-tools-toggle"
                    aria-expanded={toolsOpen}
                    aria-label={toolsOpen ? 'Fewer tools' : 'More tools'}
                    title={
                      toolsOpen
                        ? 'Fold the zoom away'
                        : sourceId
                          ? 'Zoom'
                          : 'Zoom, and read your own copy of the PDF'
                    }
                    onClick={() => setToolsOpen(!toolsOpen)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m6 3 5 5-5 5" />
                    </svg>
                  </button>
                </div>
              </div>
              {/* The controls, said (v8.46.0): ⌥-drag has no button of its
                  own (Patrick), so it's explained here. */}
              <InfoTip label="How to use the reader" className="reader-controls-help">
                {nova ? (
                  <p>
                    Select text, a word, a sentence or an equation, for Explain, Simplify or Chat.
                  </p>
                ) : (
                  <p>
                    Add an AI model in Settings → Agents → Model Providers, and selecting text
                    offers Explain, Simplify or Chat with Nova.
                  </p>
                )}
                {view === 'pdf' ? (
                  <>
                    {nova && (
                      <p>
                        Hold ⌥ (Alt) and drag to draw a box over an equation, a figure or a table,
                        and ask about it the same way: Nova sees a picture of it. Over a figure, ✦
                        has Nova rebuild it as an interactive visual in the chat; so does ✦ in the
                        corner of a figure the PDF names in a caption.
                      </p>
                    )}
                    <p>
                      Type a page in the box and press Enter to go to it. The › beside it unfolds
                      the zoom: − and + zoom, and the percentage fits the page to the width.
                    </p>
                    {!sourceId && (
                      <p>
                        📎, unfolded with the zoom, reads your own copy of the PDF instead. Click it
                        again to add that copy to your library, replace it or remove it.
                      </p>
                    )}
                  </>
                ) : (
                  nova && (
                    <p>
                      Hold ⌥ (Alt) and drag a box over equations, figures or tables to ask about
                      them whole: Nova gets their LaTeX, and sees the figures. Over a figure, ✦ has
                      Nova rebuild it as an interactive visual in the chat; so does ✦ in the corner
                      of any figure in the text.
                    </p>
                  )
                )}
              </InfoTip>
            </div>
          </div>
        )}
      </div>
      {nova && selection && (
        <SelectionMenu
          selection={selection}
          actions={MENU.map((item) => ({
            label: item.label,
            title: item.title,
            onPick: (passage) => void pick(item.action, passage),
          }))}
        />
      )}
      {nova && boxMenu && !selection && (
        <SelectionMenu
          selection={boxMenu}
          label="Boxed area"
          actions={[
            ...(boxHasFigure
              ? [
                  {
                    label: '✦',
                    title:
                      'Make it interactive: Nova rebuilds this figure as a visual you can play with, in the chat (about a minute)',
                    onPick: () => void pickBox('interactive'),
                    star: true,
                  },
                ]
              : []),
            ...MENU.map((item) => ({
              label: item.label,
              title: item.title,
              onPick: () => void pickBox(item.action),
            })),
          ]}
        />
      )}
      <Lightbox figure={enlarged} onClose={() => setEnlarged(null)} />
    </div>
  )
}
