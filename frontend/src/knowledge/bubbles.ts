/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Graph view's speech bubbles (v9.82.0, Patrick's sketch): a node whose
 * lesson has a picture wears a small bubble above and to its right, the
 * lesson's lead image inside, its tail pointing down-left to the disc. They
 * fade out as the view zooms far out.
 *
 * How many show depends on the zoom (Patrick: more zoomed in, fewer
 * zoomed out; the first cut, one on every node, was clutter). In the
 * default **Auto** mode at most seven show among what is in view
 * (`BUBBLE_LIMIT`), besides what the reader is doing, so zoomed in on a few
 * nodes all of them have theirs. A lesson whose picture never loads (a dead
 * link) has no bubble at all, nor a place in the count. They are chosen by importance, one that
 * would overlap a bubble already placed left out: what the reader is doing
 * first (the open, hovered, picked and Nova-lit items), then the bubble
 * already showing (so a settling graph doesn't make them flicker), then
 * what they haven't checked off, then how much of the course rests on the
 * item (`courseWeights`). Each fades in and out rather than popping. The
 * course controls' **Image bubbles** row picks Auto, All or None (Auto, not
 * "Fit": the controls' Fit already fits the course in view). The pyramid
 * has its cards instead (`cards.ts`).
 *
 * Here live the bubble's geometry and its fade, pure, and its painting;
 * `KnowledgeGraph` collects the bubbles while it draws the nodes and paints
 * them after, over every disc and line.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { traceCard } from './cards'
import type { KnowledgeMap } from './model'

/** A bubble's size, in graph units: a small picture, 4:3. */
export const BUBBLE_WIDTH = 40
export const BUBBLE_HEIGHT = 30
/** Its inner padding around the picture. */
const BUBBLE_PAD = 3
/** The gap between the disc's edge and the bubble's corner. */
const BUBBLE_GAP = 7
/** The on-screen widths, in pixels, between which a bubble fades in. */
export const FADE_FROM_PX = 22
export const FADE_TO_PX = 38

/** A bubble's place: its box, and its tail's base and tip. */
export interface BubbleBox {
  left: number
  top: number
  width: number
  height: number
  /** Where the tail leaves the bubble's bottom edge, as two x's. */
  tailFrom: number
  tailTo: number
  /** Its tip, just off the disc's top-right edge. */
  tipX: number
  tipY: number
}

/**
 * Where a node's bubble goes: above and to the right of its disc, the tail
 * pointing down-left to its edge.
 *
 * @param nodeX The node's x.
 * @param nodeY Its y.
 * @param radius Its disc's radius.
 * @returns The bubble's box and tail.
 */
export function bubbleBox(nodeX: number, nodeY: number, radius: number): BubbleBox {
  // The disc's top-right edge, on the diagonal.
  const edge = radius * Math.SQRT1_2
  const left = nodeX + edge + BUBBLE_GAP * 0.6
  const bottom = nodeY - edge - BUBBLE_GAP
  return {
    left,
    top: bottom - BUBBLE_HEIGHT,
    width: BUBBLE_WIDTH,
    height: BUBBLE_HEIGHT,
    tailFrom: left + 4,
    tailTo: left + 11,
    tipX: nodeX + edge + 1,
    tipY: nodeY - edge - 1,
  }
}

/**
 * How visible bubbles are at a zoom: whole when one reads on screen, gone
 * when it would be a speck, fading between.
 *
 * @param scale The zoom.
 * @returns From 0 (hidden) to 1.
 */
export function bubbleAlpha(scale: number): number {
  const width = BUBBLE_WIDTH * scale
  return Math.min(1, Math.max(0, (width - FADE_FROM_PX) / (FADE_TO_PX - FADE_FROM_PX)))
}

/** Which bubbles show (the course controls' Image bubbles row): 'fit' is its
 *  Auto, what has room. */
export type BubbleMode = 'fit' | 'all' | 'none'

/**
 * How much of the course rests on each item: how many items need it,
 * directly or through others. A foundation half the course builds on
 * outranks a leaf one thing needs.
 *
 * @param map The course.
 * @returns Each item's count of dependents.
 */
export function courseWeights(map: KnowledgeMap): Map<string, number> {
  const needers = new Map<string, string[]>()
  for (const edge of map.edges) {
    const list = needers.get(edge.to) ?? []
    list.push(edge.from)
    needers.set(edge.to, list)
  }
  const weights = new Map<string, number>()
  for (const nodeId of Object.keys(map.nodes)) {
    const seen = new Set<string>()
    const stack = [...(needers.get(nodeId) ?? [])]
    while (stack.length) {
      const next = stack.pop() as string
      if (seen.has(next) || next === nodeId) continue
      seen.add(next)
      stack.push(...(needers.get(next) ?? []))
    }
    weights.set(nodeId, seen.size)
  }
  return weights
}

/** A bubble the placement weighs. */
export interface Candidate {
  id: string
  box: BubbleBox
  /** What the reader is doing: open, hovered, picked or lit by Nova. */
  live: boolean
  /** It showed last frame, so it keeps its place unless something live
   *  needs the room. */
  shown: boolean
  /** Checked off as known: ranked below what is still to learn. */
  known: boolean
  /** How much of the course rests on it (`courseWeights`). */
  weight: number
}

/** The most bubbles Auto shows on screen at once, besides the live ones
 *  (Patrick: "no more than 5 bubbles on screen or something", then 10, then
 *  7 once tried). Counted over what is in view, so zoomed in on a few nodes
 *  every one has its bubble, and zoomed out on the whole course only the
 *  seven that matter most. Room alone barely thinned them: a course has
 *  space for a bubble on nearly every node, and that was the clutter. A
 *  count the reader set lasted one round: a fixed number can't suit both a
 *  small course and a large one, so the follow-up ticket weighs the
 *  course's size and an even spread instead. */
export const BUBBLE_LIMIT = 7

/** What is in view, in graph units. */
export interface ViewBox {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * Whether a bubble is (at least partly) in view.
 *
 * @param box The bubble.
 * @param view What is in view.
 * @returns True when some of it shows.
 */
function inView(box: BubbleBox, view: ViewBox): boolean {
  return (
    box.left < view.right &&
    box.left + box.width > view.left &&
    box.top < view.bottom &&
    box.top + box.height > view.top
  )
}

/** The breathing room kept between two placed bubbles, in graph units. */
const BUBBLE_MARGIN = 3

/**
 * Whether two bubbles would touch, room kept.
 *
 * @param first One bubble.
 * @param second The other.
 * @returns True when they overlap.
 */
function overlaps(first: BubbleBox, second: BubbleBox): boolean {
  return (
    first.left < second.left + second.width + BUBBLE_MARGIN &&
    second.left < first.left + first.width + BUBBLE_MARGIN &&
    first.top < second.top + second.height + BUBBLE_MARGIN &&
    second.top < first.top + first.height + BUBBLE_MARGIN
  )
}

/**
 * The bubbles Auto shows: of those in view, in order of importance, each
 * placed unless it would overlap one already placed, up to `limit` besides
 * the live ones (which always show). Zoomed in, the few nodes in view all
 * get theirs; zoomed out, only the most important of the course.
 *
 * @param candidates Every bubble that could show.
 * @param view What is in view, or null to count every bubble.
 * @param limit The most to show besides the live ones.
 * @returns The ids of those that show.
 */
export function placeBubbles(
  candidates: Candidate[],
  view: ViewBox | null = null,
  limit: number = BUBBLE_LIMIT,
): Set<string> {
  const order = [...candidates].sort(
    (first, second) =>
      Number(second.live) - Number(first.live) ||
      Number(second.shown) - Number(first.shown) ||
      Number(first.known) - Number(second.known) ||
      second.weight - first.weight ||
      first.id.localeCompare(second.id),
  )
  const placed: BubbleBox[] = []
  const chosen = new Set<string>()
  let counted = 0
  for (const candidate of order) {
    if (view && !inView(candidate.box, view)) continue
    if (!candidate.live && counted >= limit) continue
    if (placed.some((box) => overlaps(box, candidate.box))) continue
    placed.push(candidate.box)
    chosen.add(candidate.id)
    if (!candidate.live) counted += 1
  }
  return chosen
}

/** How long a bubble takes to fade in or out, in ms. */
export const BUBBLE_FADE_MS = 180

/** One bubble to paint, as the node pass collected it. */
export interface Bubble {
  /** Its item's id. */
  id: string
  /** What the reader is doing with it (see `Candidate.live`). */
  live: boolean
  /** Checked off as known. */
  known: boolean
  nodeX: number
  nodeY: number
  radius: number
  /** The node's own colour, for the outline. */
  color: string
  /** The node is dimmed (a find or a focus elsewhere). */
  dim: boolean
  /** The picture, loaded: a lesson's bubble waits for it, and one whose
   *  picture never loads (a dead link) never shows. */
  image: HTMLImageElement
}

/**
 * Paint one bubble: the outline and tail in the node's colour over the
 * canvas's background, the picture cover-fit inside.
 *
 * @param ctx The canvas.
 * @param bubble What to paint.
 * @param scale The zoom.
 * @param alpha The bubbles' fade at this zoom.
 * @param ink The canvas's colours.
 * @param ink.background The canvas's background.
 */
export function paintBubble(
  ctx: CanvasRenderingContext2D,
  bubble: Bubble,
  scale: number,
  alpha: number,
  ink: { background: string },
): void {
  const box = bubbleBox(bubble.nodeX, bubble.nodeY, bubble.radius)
  ctx.globalAlpha = alpha * (bubble.dim ? 0.35 : 1)
  // The tail first, then the body over its base, so they read as one shape.
  ctx.beginPath()
  ctx.moveTo(box.tailFrom, box.top + box.height - 0.5)
  ctx.lineTo(box.tipX, box.tipY)
  ctx.lineTo(box.tailTo, box.top + box.height - 0.5)
  ctx.closePath()
  ctx.fillStyle = ink.background
  ctx.fill()
  ctx.lineWidth = 1.2 / scale
  ctx.strokeStyle = bubble.color
  ctx.stroke()
  ctx.beginPath()
  traceCard(ctx, box.left + box.width / 2, box.top + box.height / 2, box.width, box.height, 5)
  ctx.fill()
  ctx.stroke()
  // Cover the tail's base where it meets the body.
  ctx.beginPath()
  ctx.moveTo(box.tailFrom + 0.6 / scale, box.top + box.height - 0.4)
  ctx.lineTo(box.tailTo - 0.6 / scale, box.top + box.height - 0.4)
  ctx.lineWidth = 1.6 / scale
  ctx.strokeStyle = ink.background
  ctx.stroke()

  const inner = {
    left: box.left + BUBBLE_PAD,
    top: box.top + BUBBLE_PAD,
    width: box.width - 2 * BUBBLE_PAD,
    height: box.height - 2 * BUBBLE_PAD,
  }
  ctx.save()
  ctx.beginPath()
  traceCard(
    ctx,
    inner.left + inner.width / 2,
    inner.top + inner.height / 2,
    inner.width,
    inner.height,
    3,
  )
  ctx.clip()
  const fit = Math.max(
    inner.width / bubble.image.naturalWidth,
    inner.height / bubble.image.naturalHeight,
  )
  const drawnWidth = bubble.image.naturalWidth * fit
  const drawnHeight = bubble.image.naturalHeight * fit
  ctx.drawImage(
    bubble.image,
    inner.left + (inner.width - drawnWidth) / 2,
    inner.top + (inner.height - drawnHeight) / 2,
    drawnWidth,
    drawnHeight,
  )
  ctx.restore()
  ctx.globalAlpha = 1
}
