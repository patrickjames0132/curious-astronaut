/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The pyramid's cards (v9.79.0, Patrick): in the pyramid each item is a
 * rounded card, not a disc. A written lesson's card carries its lead image,
 * its title and a one-line summary (the tutor's own, `KnowledgeNode.summary`,
 * or for a lesson written before, its opening sentence); an item whose
 * lesson isn't written yet is its title alone. Zoomed out past reading, a
 * card drops its summary and shrinks to its image and title (2026-12-30,
 * Patrick; to its title alone before, which lost the pictures); its lines follow its edges, since
 * the engine reads its size at the zoom it is drawn at.
 *
 * A summary longer than the card's three lines is cut with an ellipsis, and
 * an expand mark at the card's bottom-right (two chevrons pointing out on
 * the y = -x diagonal) grows it to the whole summary, and its collapse mark
 * (pointing in) folds it back
 * (v9.79.0, Patrick). It eases between the two (`grownBy`, `partGrown`,
 * 2026-12-30).
 *
 * Here live the card's measured layout (size, wrapped lines) and the lead
 * images' cache, pure apart from the canvas they measure with;
 * `KnowledgeGraph` draws them.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { splitLead } from '../figures/split'
import { lessonText, splitLesson, withoutImageMarks, type KnowledgeNode } from './model'

/** A card's width, in graph units. */
export const CARD_WIDTH = 150
/** Its inner padding. */
export const CARD_PAD = 8
/** The lead image's band, across the card's top. */
export const CARD_IMAGE_HEIGHT = 64
/** The title's font size, and its line height. */
export const TITLE_FONT = 11
const TITLE_LINE = 13.5
/** The summary's font size, and its line height. */
export const SUMMARY_FONT = 8.5
const SUMMARY_LINE = 11
/** The most lines each may take; the last is cut with an ellipsis. */
const TITLE_LINES = 2
const SUMMARY_LINES = 3
/** The most an expanded card shows of a summary. */
const SUMMARY_LINES_EXPANDED = 12
/** The row under a cut summary holding its expand mark. */
export const TOGGLE_ROW = 16
/** The gap between the title and the summary under it. */
const SUMMARY_GAP = 4
/** The smallest the summary may read on screen, in pixels, before the card
 *  drops it (7 at first, Patrick: zoom out a little further). */
export const READABLE_PX = 5

/** A card laid out: its size, the lines to draw, and its lead image. */
export interface CardLayout {
  width: number
  height: number
  /** Its height without its summary, zoomed out past reading. */
  smallHeight: number
  /** Its summary runs past the card's three lines: the expand mark is drawn. */
  cut: boolean
  /** Shown whole, the mark turned to collapse it. */
  expanded: boolean
  /** On its way between folded and whole: its summary is clipped to it. */
  moving?: boolean
  title: string[]
  summary: string[]
  /** The lead image's URL, when the lesson has one. */
  image?: string
}

/**
 * A card's summary: the tutor's one-liner, or for a lesson written before
 * v9.79.0 its opening sentence, unless that holds LaTeX the canvas can't
 * render. Empty until the lesson is written.
 *
 * @param node The item.
 * @returns The summary, or ''.
 */
export function cardSummary(node: KnowledgeNode): string {
  if (!node.lesson) return ''
  if (node.summary) return node.summary
  const body = withoutImageMarks(splitLesson(lessonText(node) ?? '').body)
  const opening = body
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .find((paragraph) => paragraph && !paragraph.startsWith('#'))
  const sentence = opening?.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? opening ?? ''
  if (sentence.includes('$') || sentence.includes('\\')) return ''
  return sentence.replace(/[*_`]/g, '').trim()
}

/**
 * Wrap text to a width in the context's current font, at most `most` lines,
 * the last cut with an ellipsis when the text runs on.
 *
 * @param ctx The canvas, its font set.
 * @param text The text.
 * @param width The width to fit.
 * @param most The most lines.
 * @returns The lines.
 */
export function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  most: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const [index, word] of words.entries()) {
    const tried = line ? `${line} ${word}` : word
    if (ctx.measureText(tried).width <= width || !line) {
      line = tried
      continue
    }
    lines.push(line)
    line = word
    if (lines.length === most) {
      const rest = [line, ...words.slice(index + 1)].join(' ')
      lines[most - 1] = ellipsized(ctx, `${lines[most - 1]} ${rest}`, width)
      return lines
    }
  }
  if (line) lines.push(line)
  return lines.map((each) =>
    ctx.measureText(each).width > width ? ellipsized(ctx, each, width) : each,
  )
}

/**
 * Cut a line to a width, ending it with an ellipsis.
 *
 * @param ctx The canvas, its font set.
 * @param text The line.
 * @param width The width to fit.
 * @returns The cut line.
 */
function ellipsized(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

/**
 * The picture a written lesson leads with: its lead image, or for a lesson
 * from before leads (v8.32.0) its first. Cards and the Graph view's bubbles
 * (v9.82.0) both show it.
 *
 * @param node The item.
 * @returns The image's URL, or undefined with no lesson or no picture.
 */
export function lessonLead(node: KnowledgeNode): string | undefined {
  if (!node.lesson) return undefined
  return (splitLead(node.images).lead ?? node.images?.[0])?.image
}

/** Layouts by what they show: a card is measured once, not every frame. */
const LAYOUTS = new Map<string, CardLayout>()

/**
 * Lay a card out. Its size depends only on what it shows, never on the zoom,
 * so the lines into it always end at its edge.
 *
 * @param ctx A canvas to measure text with.
 * @param node The item.
 * @param expanded Show its whole summary.
 * @returns Its layout.
 */
export function cardLayout(
  ctx: CanvasRenderingContext2D,
  node: KnowledgeNode,
  expanded = false,
): CardLayout {
  const summaryText = cardSummary(node)
  const image = lessonLead(node)
  const key = `${node.title}\u0000${summaryText}\u0000${image ?? ''}\u0000${expanded}`
  const known = LAYOUTS.get(key)
  if (known) return known
  const inner = CARD_WIDTH - 2 * CARD_PAD
  const font = ctx.font
  ctx.font = `600 ${TITLE_FONT}px sans-serif`
  const title = wrapLines(ctx, node.title, inner, TITLE_LINES)
  ctx.font = `${SUMMARY_FONT}px sans-serif`
  const whole = summaryText ? wrapLines(ctx, summaryText, inner, SUMMARY_LINES_EXPANDED) : []
  const cut = whole.length > SUMMARY_LINES
  const summary = cut && !expanded ? wrapLines(ctx, summaryText, inner, SUMMARY_LINES) : whole
  ctx.font = font
  const smallHeight =
    CARD_PAD + (image ? CARD_IMAGE_HEIGHT + CARD_PAD : 0) + title.length * TITLE_LINE + CARD_PAD
  const height =
    smallHeight +
    (summary.length ? SUMMARY_GAP + summary.length * SUMMARY_LINE : 0) +
    (cut ? TOGGLE_ROW : 0)
  const layout = {
    width: CARD_WIDTH,
    height,
    smallHeight,
    title,
    summary,
    cut,
    expanded: cut && expanded,
    ...(image && { image }),
  }
  LAYOUTS.set(key, layout)
  return layout
}

/** How long a card takes to grow or fold, in ms. */
export const GROW_MS = 260

/** A card on its way to whole or folded: how grown it was when its mark was
 *  clicked (0 folded, 1 whole; between when clicked mid-way), and when. */
export interface CardMotion {
  from: number
  start: number
}

/**
 * How grown a card is now, easing out toward where it is going.
 *
 * @param motion Its motion, if its mark was clicked.
 * @param expanded Where it is going: whole, or folded.
 * @param now The time, on the motion's clock.
 * @returns 0 folded to 1 whole.
 */
export function grownBy(motion: CardMotion | undefined, expanded: boolean, now: number): number {
  const target = expanded ? 1 : 0
  if (!motion) return target
  const passed = Math.min(1, Math.max(0, (now - motion.start) / GROW_MS))
  return target + (motion.from - target) * (1 - passed) ** 3
}

/**
 * A card part way between folded and whole: the whole summary, in a card of
 * the height between, so its lines come into view as it grows.
 *
 * @param folded Its folded layout.
 * @param whole Its whole layout.
 * @param grown How grown it is, 0 to 1.
 * @param expanded Where it is going, for its mark.
 * @returns The layout to draw.
 */
export function partGrown(
  folded: CardLayout,
  whole: CardLayout,
  grown: number,
  expanded: boolean,
): CardLayout {
  if (grown <= 0) return folded
  if (grown >= 1) return whole
  const height = folded.height + (whole.height - folded.height) * grown
  return { ...whole, height, expanded, moving: true }
}

/** The tallest a folded card can be: an image, two lines of title, three of
 *  summary and the expand mark's row. The pyramid spaces its rows by it; an
 *  expanded card may reach past, over what lies around it, until folded. */
export const CARD_MAX_HEIGHT =
  CARD_PAD +
  CARD_IMAGE_HEIGHT +
  CARD_PAD +
  TITLE_LINES * TITLE_LINE +
  SUMMARY_GAP +
  SUMMARY_LINES * SUMMARY_LINE +
  TOGGLE_ROW +
  CARD_PAD

/**
 * Whether the summary reads at a zoom; below, cards drop it.
 *
 * @param scale The zoom.
 * @returns True when it reads.
 */
export function readableAt(scale: number): boolean {
  return SUMMARY_FONT * scale >= READABLE_PX
}

/**
 * A card's height drawn at a zoom: whole, or without its summary.
 *
 * @param layout The card.
 * @param scale The zoom.
 * @returns Its height.
 */
export function heightAt(layout: CardLayout, scale: number): number {
  return readableAt(scale) ? layout.height : layout.smallHeight
}

/**
 * Whether a point (graph units) is on a card's expand mark, at its
 * bottom-right.
 *
 * @param layout The card.
 * @param centreX Its centre's x.
 * @param centreY Its centre's y.
 * @param pointX The point's x.
 * @param pointY The point's y.
 * @returns True on the mark.
 */
export function onToggle(
  layout: CardLayout,
  centreX: number,
  centreY: number,
  pointX: number,
  pointY: number,
): boolean {
  if (!layout.cut) return false
  const right = centreX + layout.width / 2
  const bottom = centreY + layout.height / 2
  return (
    pointX <= right &&
    pointX >= right - CARD_PAD - 18 &&
    pointY >= bottom - CARD_PAD - TOGGLE_ROW - 2 &&
    pointY <= bottom
  )
}

/** Line heights, for the drawing. */
export const CARD_LINES = { title: TITLE_LINE, summary: SUMMARY_LINE, gap: SUMMARY_GAP }

/** Lead images by URL, loaded once for every card that shows them. */
const IMAGES = new Map<string, HTMLImageElement>()

/**
 * A lead image, ready to draw, or null while it loads (or if it failed).
 * The first ask starts the load; `onLoad` runs when it lands, so the canvas
 * can paint again.
 *
 * @param url The image's URL.
 * @param onLoad Called once it has loaded.
 * @returns The image, once it is ready.
 */
export function cardImage(url: string, onLoad: () => void): HTMLImageElement | null {
  let image = IMAGES.get(url)
  if (!image) {
    image = new Image()
    image.addEventListener('load', onLoad, { once: true })
    image.src = url
    IMAGES.set(url, image)
  }
  return image.complete && image.naturalWidth > 0 ? image : null
}

/**
 * Trace a rounded rectangle centred on a point.
 *
 * @param ctx The canvas.
 * @param centreX Its centre's x.
 * @param centreY Its centre's y.
 * @param width Its width.
 * @param height Its height.
 * @param radius Its corners' radius.
 */
export function traceCard(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  centreY: number,
  width: number,
  height: number,
  radius: number,
): void {
  const left = centreX - width / 2
  const top = centreY - height / 2
  ctx.moveTo(left + radius, top)
  ctx.arcTo(left + width, top, left + width, top + height, radius)
  ctx.arcTo(left + width, top + height, left, top + height, radius)
  ctx.arcTo(left, top + height, left, top, radius)
  ctx.arcTo(left, top, left + width, top, radius)
  ctx.closePath()
}

/**
 * Trace a card's outline without its bottom edge (v10.40.2), which a concept
 * not broken down yet has dashed instead.
 *
 * @param ctx The canvas.
 * @param centreX Its centre's x.
 * @param centreY Its centre's y.
 * @param width Its width.
 * @param height Its height.
 * @param radius Its corners' radius.
 */
export function traceOpenCard(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  centreY: number,
  width: number,
  height: number,
  radius: number,
): void {
  const left = centreX - width / 2
  const top = centreY - height / 2
  ctx.moveTo(left + radius, top + height)
  ctx.arcTo(left, top + height, left, top, radius)
  ctx.arcTo(left, top, left + width, top, radius)
  ctx.arcTo(left + width, top, left + width, top + height, radius)
  ctx.arcTo(left + width, top + height, left, top + height, radius)
}
