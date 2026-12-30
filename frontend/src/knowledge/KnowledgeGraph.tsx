/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge graph in 2D, on the same react-force-graph-2d engine as the
 * citation graph. Every item is a disc; an arrow points from an item to each
 * concept it needs. Visited and known items are greyed (a known one carries a
 * green ✓), an item not yet broken down wears a dashed ring — there is more beneath
 * it — and the open lesson's item gets the selection ring. Only the
 * neighbourhood in focus is named by default (`labelled` in `look.ts`), so a
 * growing course stays readable. A synthesis (v8.23.0) is a teal diamond, its
 * lines to its concepts and target dashed. While the find bar holds a query, the
 * items that don't match it dim and the matches keep their names (v8.20.0).
 * An item with part of its breakdown hidden wears a red count on its
 * top-right (v8.26.0); a double-click brings them back.
 *
 * The same canvas draws the **pyramid** (v8.42.0, `pyramid`): every item held
 * to its row (`pyramid.ts`), the paper on top, and what the course skips
 * because the reader knows what needs it faded, so the gap between the green
 * and the paper stands out. A line spanning several rows curves round what
 * stands between. A node dragged there pins as in 2D; Release sends it back
 * to its row. Since v9.79.0 the pyramid draws each item as a **card**
 * (`cards.ts`): a written lesson's lead image, title and one-line summary, or
 * the title alone, corner chevrons growing a cut summary; zoomed out past reading,
 * every card shrinks to its title. Since v9.82.0 the Graph view gives a node
 * whose lesson has a picture a **speech bubble** (`bubbles.ts`) above and to
 * its right, the picture inside, painted after every node so it sits on top,
 * and fading out as the view zooms far out.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2DImport from 'react-force-graph-2d'
import { useGroupDrag } from '../graph/hooks/useGroupDrag'
import { ANSWER_GLOW, ANSWER_RING, SELECTION_RING, useCanvasInk } from '../graph/theme'
import {
  HIDDEN_BADGE,
  SYNTHESIS_EDGE_DIM,
  badgeText,
  hiddenCounts,
  labelled,
  nodeLook,
  nodeRadius,
  shortLabel,
  dimLook,
  edgeColor,
  intoSkipped,
  linkLit,
  pyramidCurve,
  touches,
  useHierarchyForce,
  usePyramidForce,
  useGraphData,
  pinNode,
  releaseNodes,
  useFitButton,
  useNodeClicks,
  type CanvasLink,
  type CanvasNode,
} from './look'
import { breakdownBy, type KnowledgeMap } from './model'
import { pyramidLayout, skippedItems, unsettled, type PyramidOrder } from './pyramid'
import {
  CARD_IMAGE_HEIGHT,
  CARD_LINES,
  CARD_PAD,
  SUMMARY_FONT,
  TITLE_FONT,
  TOGGLE_ROW,
  cardImage,
  cardLayout,
  grownBy,
  partGrown,
  GROW_MS,
  type CardMotion,
  lessonLead,
  heightAt,
  onToggle,
  readableAt,
  traceCard,
  traceOpenCard,
  type CardLayout,
} from './cards'
import {
  BUBBLE_FADE_MS,
  bubbleAlpha,
  bubbleBox,
  courseWeights,
  paintBubble,
  placeBubbles,
  type Bubble,
  type BubbleMode,
} from './bubbles'
import { inBox, type BoxBounds } from '../ui/useBoxSelect'

// The lib's generic prop typings fight our accessor signatures, as on the
// citation graph (graph/canvas/GraphCanvas.tsx); render via an untyped alias.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ForceGraph2D = ForceGraph2DImport as any

/** The view's props. */
export interface KnowledgeGraphProps {
  map: KnowledgeMap
  width: number
  height: number
  /** Items whose breakdown is in flight. */
  expanding: ReadonlySet<string>
  /**
   * Centre the view on this item: a click on a node, Next lesson, a panel
   * link. `seq` changes on every request, so the same item can be centred
   * again after the reader has panned away from it.
   */
  focus: { id: string; seq: number } | null
  /** Bumped to fit the whole course in view. */
  fitSignal: number
  /** Items picked to check off together (shift-click, alt-drag). */
  selected: ReadonlySet<string>
  /** The lit items, everything else dimming (v8.23.0, the citation graph's
   *  focus: a find, the open item's links, the hovered item's): null for none. */
  lit: ReadonlySet<string> | null
  /** The item the focus is centred on, whose edges alone stay lit; null
   *  under a find or with no focus. */
  anchorId: string | null
  /** What Nova's answer drew on (v9.71.0): a gold glow and ring, as the
   *  Citation Graph marks an answer's papers. */
  answered?: ReadonlySet<string> | null
  /** The pointer moved onto an item, or off every one. */
  onHover?: (nodeId: string | null) => void
  onOpen: (nodeId: string) => void
  onExpand: (nodeId: string) => void
  /** Shift-click: add an item to the selection, or take it out. */
  onSelect: (nodeId: string) => void
  /** A slower second click on the open item: close its lesson (v8.23.0). */
  onClose: () => void
  /** Filled in by the view so the alt-drag box can hit-test its nodes. */
  engineRef?: { current: KnowledgeEngine | null }
  /** Which nodes are pinned, whenever a drag, an unpin or a Release changes
   *  it, or a pinned node leaves the course. */
  onPinned: (pinned: ReadonlySet<string>) => void
  /** Draw the pyramid instead of the force layout (2D only, v8.42.0). */
  pyramid?: boolean
  /** How the pyramid orders its rows (v9.94.0): by how foundational an item
   *  is (the default) or as a tree. */
  pyramidOrder?: PyramidOrder
  /** Which speech bubbles the Graph view shows (v9.82.0): Auto ('fit', the
   *  default), all, or none. */
  pictures?: BubbleMode
}

/** What a view offers the network: the nodes inside a box on screen, and Release. */
export interface KnowledgeEngine {
  nodesIn: (box: BoxBounds) => string[]
  /** Unpin every node and let the layout settle again. */
  release: () => void
  /** Pin a node where it is, or let it go when it's pinned (v10.37.1). */
  togglePin: (nodeId: string) => void
  /** Unpin just these nodes, and leave the rest where they were put (v10.37.0). */
  unpin: (nodeIds: readonly string[]) => void
}

/**
 * How many of an item's breakdown are hidden (v8.26.0, Patrick): a red count
 * on its top-right, as a notification's on its icon, ringed in the
 * background so it reads clear of the node.
 *
 * @param ctx The canvas.
 * @param count How many.
 * @param centreX The badge's centre x.
 * @param centreY Its centre y.
 * @param size Its radius.
 * @param scale The zoom, for a fixed-width ring.
 * @param dim The node is dimmed.
 * @param background The canvas's background, for the ring.
 */
function paintBadge(
  ctx: CanvasRenderingContext2D,
  count: number,
  centreX: number,
  centreY: number,
  size: number,
  scale: number,
  dim: boolean,
  background: string,
): void {
  ctx.globalAlpha = dim ? 0.35 : 1
  ctx.beginPath()
  ctx.arc(centreX, centreY, size, 0, 2 * Math.PI)
  ctx.fillStyle = HIDDEN_BADGE
  ctx.fill()
  ctx.lineWidth = 1.5 / scale
  ctx.strokeStyle = background
  ctx.stroke()
  ctx.font = `600 ${size * 1.25}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  ctx.fillText(badgeText(count), centreX, centreY + size * 0.08)
  ctx.globalAlpha = 1
}

/**
 * The card's expand or collapse mark: two chevrons on the y = -x diagonal,
 * no shafts (Patrick), pointing out to the corners (expand) or in to the
 * centre (collapse).
 *
 * @param ctx The canvas.
 * @param centreX The mark's centre x.
 * @param centreY Its centre y.
 * @param collapse Point the arrows in.
 * @param color Its ink.
 */
function paintResize(
  ctx: CanvasRenderingContext2D,
  centreX: number,
  centreY: number,
  collapse: boolean,
  color: string,
): void {
  const reach = 4.5
  const gap = 1.5
  const head = 3
  ctx.beginPath()
  for (const sign of [-1, 1]) {
    const outer = { x: centreX + sign * reach, y: centreY + sign * reach }
    const inner = { x: centreX + sign * gap, y: centreY + sign * gap }
    // Each chevron's tip where it points, its arms back along the axes.
    const tip = collapse ? inner : outer
    const back = collapse ? sign : -sign
    ctx.moveTo(tip.x + back * head, tip.y)
    ctx.lineTo(tip.x, tip.y)
    ctx.lineTo(tip.x, tip.y + back * head)
  }
  ctx.lineWidth = 1.3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.stroke()
}

/** How a card is to be drawn: its state's colours and marks. */
interface CardPaint {
  layout: CardLayout
  centreX: number
  centreY: number
  scale: number
  /** The item's own colour (violet, green, teal…), dimmed or not. */
  color: string
  dim: boolean
  /** Its outline's colour and whether it is a heavy one (open, picked, used). */
  outline: string
  heavy: boolean
  /** Nova's answer drew on it: the gold glow behind. */
  used: boolean
  /** Its breakdown or lesson is being written: the moving dashes. */
  busy: boolean
  /** Not broken down yet, so its row may not be its last (v10.40.2): its
   *  bottom edge is dashed. */
  open: boolean
  /** The lead image, once loaded. */
  image: HTMLImageElement | null
  ink: ReturnType<typeof useCanvasInk>
}

/**
 * Draw one card (v9.79.0): background, a wash of its colour, its lead image
 * across the top, title and summary, then its outline, and the busy dashes
 * on a ring of their own. Zoomed out past reading it is its image and
 * title alone.
 *
 * @param ctx The canvas.
 * @param paint What to draw.
 */
function paintCard(ctx: CanvasRenderingContext2D, paint: CardPaint): void {
  const { layout, centreX, centreY, scale, ink } = paint
  const { width } = layout
  // Zoomed out past reading, the card drops its summary (Patrick).
  const readable = readableAt(scale)
  const height = heightAt(layout, scale)
  const corner = 6
  const left = centreX - width / 2
  const top = centreY - height / 2
  if (paint.used) {
    ctx.beginPath()
    traceCard(ctx, centreX, centreY, width + 6, height + 6, corner + 3)
    ctx.fillStyle = ANSWER_GLOW
    ctx.fill()
  }
  ctx.beginPath()
  traceCard(ctx, centreX, centreY, width, height, corner)
  ctx.fillStyle = ink.background
  ctx.fill()
  ctx.globalAlpha = paint.dim ? 0.1 : 0.16
  ctx.fillStyle = paint.color
  ctx.fill()
  ctx.globalAlpha = paint.dim ? 0.4 : 1

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = ink.ink
  let cursor = top + CARD_PAD
  if (layout.image) {
    ctx.save()
    ctx.beginPath()
    traceCard(
      ctx,
      centreX,
      cursor + CARD_IMAGE_HEIGHT / 2,
      width - 2 * CARD_PAD,
      CARD_IMAGE_HEIGHT,
      3,
    )
    ctx.clip()
    if (paint.image) {
      // Cover the band, cropping what overflows, centred.
      const band = { width: width - 2 * CARD_PAD, height: CARD_IMAGE_HEIGHT }
      const fit = Math.max(
        band.width / paint.image.naturalWidth,
        band.height / paint.image.naturalHeight,
      )
      const drawnWidth = paint.image.naturalWidth * fit
      const drawnHeight = paint.image.naturalHeight * fit
      ctx.drawImage(
        paint.image,
        left + CARD_PAD + (band.width - drawnWidth) / 2,
        cursor + (band.height - drawnHeight) / 2,
        drawnWidth,
        drawnHeight,
      )
    } else {
      ctx.fillStyle = ink.outlineDim
      ctx.fillRect(left + CARD_PAD, cursor, width - 2 * CARD_PAD, CARD_IMAGE_HEIGHT)
    }
    ctx.restore()
    cursor += CARD_IMAGE_HEIGHT + CARD_PAD
  }
  ctx.fillStyle = ink.ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `600 ${TITLE_FONT}px sans-serif`
  for (const line of layout.title) {
    ctx.fillText(line, left + CARD_PAD, cursor)
    cursor += CARD_LINES.title
  }
  if (readable && layout.summary.length) {
    ctx.save()
    if (layout.moving) {
      // Part way: only the lines the card has room for yet, above its mark.
      ctx.beginPath()
      ctx.rect(left, cursor, width, top + height - CARD_PAD - TOGGLE_ROW - cursor)
      ctx.clip()
    }
    cursor += CARD_LINES.gap
    ctx.font = `${SUMMARY_FONT}px sans-serif`
    ctx.fillStyle = ink.soft
    for (const line of layout.summary) {
      ctx.fillText(line, left + CARD_PAD, cursor)
      cursor += CARD_LINES.summary
    }
    ctx.restore()
  }
  if (readable && layout.cut) {
    // Bottom-right, on the y = -x diagonal (Patrick): chevrons out to
    // grow the card to its whole summary, in to fold it back.
    paintResize(
      ctx,
      left + width - CARD_PAD - 5,
      // At the row's foot, clear of the summary above (Patrick).
      top + height - CARD_PAD - 4.5,
      layout.expanded,
      ink.soft,
    )
  }
  ctx.globalAlpha = 1

  ctx.beginPath()
  if (paint.open) traceOpenCard(ctx, centreX, centreY, width, height, corner)
  else traceCard(ctx, centreX, centreY, width, height, corner)
  ctx.lineWidth = (paint.heavy ? 2 : 1.2) / scale
  ctx.strokeStyle = paint.outline
  ctx.stroke()
  if (paint.open) {
    ctx.beginPath()
    ctx.moveTo(left + corner, top + height)
    ctx.lineTo(left + width - corner, top + height)
    ctx.lineWidth = 2 / scale
    ctx.setLineDash([5 / scale, 4 / scale])
    ctx.lineDashOffset = 0
    ctx.stroke()
    ctx.setLineDash([])
  }
  if (paint.busy) {
    const gap = 3 / scale
    ctx.beginPath()
    traceCard(ctx, centreX, centreY, width + 2 * gap, height + 2 * gap, corner + gap)
    ctx.lineWidth = 1.5 / scale
    ctx.strokeStyle = ink.soft
    ctx.setLineDash([3 / scale, 2.5 / scale])
    ctx.lineDashOffset = -performance.now() / 60 / scale
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/**
 * Trace a node's outline: a disc, or a diamond for a synthesis (v8.23.0), the
 * same size across so the two sit together. The caller fills and strokes.
 *
 * @param ctx The canvas.
 * @param diamond True for a synthesis.
 * @param centreX The node's x.
 * @param centreY The node's y.
 * @param radius Its radius (a diamond's half-width).
 */
function traceShape(
  ctx: CanvasRenderingContext2D,
  diamond: boolean,
  centreX: number,
  centreY: number,
  radius: number,
): void {
  if (!diamond) {
    ctx.arc(centreX, centreY, radius, 0, 2 * Math.PI)
    return
  }
  ctx.moveTo(centreX, centreY - radius)
  ctx.lineTo(centreX + radius, centreY)
  ctx.lineTo(centreX, centreY + radius)
  ctx.lineTo(centreX - radius, centreY)
  ctx.closePath()
}

/**
 * Render the 2D knowledge graph.
 *
 * @param props See {@link KnowledgeGraphProps}.
 * @returns The force-graph canvas.
 */
export default function KnowledgeGraph(props: KnowledgeGraphProps) {
  const { map, width, height, expanding, focus, fitSignal, lit, anchorId, answered } = props
  const { selected, onOpen, onExpand, onSelect, onClose, engineRef, onPinned, onHover } = props
  const pyramid = !!props.pyramid
  const pyramidOrder = props.pyramidOrder ?? 'foundations'
  const pictures = props.pictures ?? 'fit'
  const ink = useCanvasInk()
  const hidden = useMemo(() => hiddenCounts(map), [map])
  const [hoverId, setHoverId] = useState<string | null>(null)
  const graphData = useGraphData(map)
  // The pyramid's spots, and what it fades: the rows follow the course's
  // shape alone, the fading what the reader knows.
  const spots = useMemo(
    () => (pyramid ? pyramidLayout(map, pyramidOrder) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rows read nodes and edges only
    [pyramid, pyramidOrder, map.nodes, map.edges],
  )
  const skipped = useMemo(() => (pyramid ? skippedItems(map) : null), [pyramid, map])
  // An item with no place yet starts on its spot, so opening the pyramid
  // shows it built rather than flying in from the middle.
  const data = useMemo(() => {
    if (spots)
      for (const node of graphData.nodes) {
        const spot = spots.get(node.id)
        if (node.x === undefined && spot) Object.assign(node, spot)
      }
    return graphData
  }, [graphData, spots])
  const onNodeClick = useNodeClicks(map.openId, onOpen, onExpand, onSelect, onClose)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fgRef = useRef<any>(null)
  // The pyramid's cards (v9.79.0): measured on a canvas of their own, once
  // per card, and painted again as their lead images land.
  const measure = useMemo(
    () => (pyramid ? document.createElement('canvas').getContext('2d') : null),
    [pyramid],
  )
  // The Graph view's bubbles (v9.82.0): gathered as the nodes are drawn,
  // painted after them all, so no disc or line covers one.
  const bubbles = useRef<Bubble[]>([])
  // How much of the course rests on each item, for which bubbles fit.
  const weights = useMemo(
    () => courseWeights(map),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the weights read edges and nodes only
    [map.nodes, map.edges],
  )
  // Each bubble's fade (0 to 1), the ones placed last frame, when that
  // frame was, and whether a frame is already asked for to carry a fade on.
  const fades = useRef(new Map<string, number>())
  const placed = useRef(new Set<string>())
  const lastFrame = useRef(0)
  const fading = useRef(false)
  // Cards grown to their whole summary by their expand mark: a moment's view,
  // never saved.
  const [expandedCards, setExpandedCards] = useState<ReadonlySet<string>>(new Set())
  // The cards easing between folded and whole (2026-12-30, Patrick).
  const motions = useRef(new Map<string, CardMotion>())
  const layoutOf = (nodeId: string): CardLayout | null => {
    const item = map.nodes[nodeId]
    if (!measure || !item) return null
    const expanded = expandedCards.has(nodeId)
    const motion = motions.current.get(nodeId)
    if (!motion) return cardLayout(measure, item, expanded)
    return partGrown(
      cardLayout(measure, item),
      cardLayout(measure, item, true),
      grownBy(motion, expanded, performance.now()),
      expanded,
    )
  }
  // The zoom, for the engine's sizes: a card shrunk to its title zoomed out
  // is shorter, and the arrows into it end on its edge.
  const zoomRef = useRef(1)
  // A click on a card's expand mark grows or folds it rather than opening it.
  const clickNode = (node: CanvasNode, event?: MouseEvent) => {
    const card = layoutOf(node.id)
    const engine = fgRef.current
    if (card?.cut && event && engine && node.x !== undefined && node.y !== undefined) {
      const point = engine.screen2GraphCoords(event.offsetX, event.offsetY)
      if (readableAt(zoomRef.current) && onToggle(card, node.x, node.y, point.x, point.y)) {
        const now = performance.now()
        const from = grownBy(motions.current.get(node.id), expandedCards.has(node.id), now)
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
          motions.current.set(node.id, { from, start: now })
        setExpandedCards((previous) => {
          const next = new Set(previous)
          if (!next.delete(node.id)) next.add(node.id)
          return next
        })
        return
      }
    }
    onNodeClick(node, event)
  }
  const repaint = useCallback(() => {
    const engine = fgRef.current
    if (engine?.zoom) engine.zoom(engine.zoom())
  }, [])
  // A card growing or folding paints every frame until it is there, even with
  // the canvas paused.
  useEffect(() => {
    let frame = 0
    const paint = () => {
      const now = performance.now()
      for (const [nodeId, motion] of motions.current)
        if (now - motion.start >= GROW_MS) motions.current.delete(nodeId)
      repaint()
      if (motions.current.size) frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [expandedCards, repaint])
  const fitted = useRef(false)
  // A switch between Concepts and Contents (2026-12-28) is a new course to
  // look at: fit it again once it settles. The view stayed sized for the one
  // before, so a handful of concepts sat as a speck where a hundred sections
  // had been.
  const way = breakdownBy(map)
  const lastWay = useRef(way)
  useEffect(() => {
    if (lastWay.current === way) return
    if (lastWay.current) fitted.current = false
    lastWay.current = way
  }, [way])

  // Dragging a selected node carries the selection (v10.37.0), as on the
  // citation graph. Dimmed picks come too: the box picks them, and their
  // rings stay lit (v9.78.0).
  const { onNodeDrag, drop, releaseHeld, forgetHeld } = useGroupDrag<CanvasNode>({
    nodes: data.nodes,
    selectedIds: selected,
  })
  // Which nodes the reader pinned. Kept by id, not read off `fx`: a group
  // drag holds every other node still by its `fx` too.
  const pinned = useRef<ReadonlySet<string>>(new Set())
  const report = useCallback(
    (next: ReadonlySet<string>) => {
      pinned.current = next
      onPinned(next)
    },
    [onPinned],
  )
  // A pinned node that leaves the course (hidden, or the other breakdown's)
  // takes its pin with it: it comes back as a new object, unpinned.
  useEffect(() => {
    const here = new Set(data.nodes.map((node) => node.id))
    const left = [...pinned.current].filter((id) => here.has(id))
    if (left.length !== pinned.current.size) report(new Set(left))
  }, [data, report])

  // The alt-drag box reads the nodes on screen through this.
  useEffect(() => {
    if (!engineRef) return undefined
    const unpin = (nodeIds: readonly string[]) => {
      const freeing = new Set(nodeIds.filter((id) => pinned.current.has(id)))
      if (!freeing.size) return
      const freed = data.nodes.filter((node) => freeing.has(node.id))
      forgetHeld(freed)
      releaseNodes(freed)
      report(new Set([...pinned.current].filter((id) => !freeing.has(id))))
      fgRef.current?.d3ReheatSimulation()
    }
    engineRef.current = {
      nodesIn: (box) =>
        data.nodes
          .filter(
            (node) =>
              node.x !== undefined &&
              node.y !== undefined &&
              inBox(fgRef.current?.graph2ScreenCoords(node.x, node.y) ?? { x: -1, y: -1 }, box),
          )
          .map((node) => node.id),
      release: () => {
        forgetHeld()
        releaseNodes(data.nodes)
        report(new Set())
        fgRef.current?.d3ReheatSimulation()
      },
      unpin,
      togglePin: (nodeId) => {
        if (pinned.current.has(nodeId)) {
          unpin([nodeId])
          return
        }
        const node = data.nodes.find((item) => item.id === nodeId)
        if (!node) return
        // Held still after a group drag: this pin is its own, and stays.
        forgetHeld([node])
        pinNode(node)
        report(new Set([...pinned.current, nodeId]))
      },
    }
    return () => {
      engineRef.current = null
    }
  }, [engineRef, data, forgetHeld, report])

  // A little more room than the engine's default: labels sit under the discs
  // (the links' lengths are useHierarchyForce's).
  useEffect(() => {
    if (!pyramid) fgRef.current?.d3Force('charge')?.strength(-160)
  }, [pyramid])
  // The course keeps a tree: rings by depth, syntheses beside their parent;
  // or, in the pyramid, every item on its row.
  useHierarchyForce(fgRef, map, data, !pyramid)
  usePyramidForce(fgRef, data, spots)

  useFitButton(fitSignal, () => {
    if (data.nodes.length > 1) fgRef.current?.zoomToFit(400, 80)
  })

  // Pan (no zoom change) so the focused item sits in the middle of the canvas.
  useEffect(() => {
    if (!focus) return
    const node = data.nodes.find((item) => item.id === focus.id)
    if (node?.x !== undefined) fgRef.current?.centerAt(node.x, node.y, 600)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a new focus request only
  }, [focus])

  return (
    <ForceGraph2D
      ref={fgRef}
      width={width}
      height={height}
      graphData={data}
      backgroundColor={ink.background}
      nodeId="id"
      nodeLabel={(node: CanvasNode) => map.nodes[node.id]?.title ?? ''}
      nodeRelSize={1}
      nodeVal={(node: CanvasNode) => {
        const item = map.nodes[node.id]
        // A card's half-height, so a line from the row above or below ends
        // at its edge, the arrow on it.
        const card = layoutOf(node.id)
        if (card) return (heightAt(card, zoomRef.current) / 2) ** 2
        return item ? nodeRadius(map, item) ** 2 : 1
      }}
      onNodeClick={clickNode}
      onRenderFramePost={(ctx: CanvasRenderingContext2D, scale: number) => {
        const now = performance.now()
        const step = lastFrame.current ? Math.min(1, (now - lastFrame.current) / BUBBLE_FADE_MS) : 1
        lastFrame.current = now
        const drawn = bubbles.current
        bubbles.current = []
        // Auto: the most important few in view; All: every one.
        const engine = fgRef.current
        const corner = engine?.screen2GraphCoords?.(0, 0)
        const far = engine?.screen2GraphCoords?.(width, height)
        const view =
          corner && far ? { left: corner.x, top: corner.y, right: far.x, bottom: far.y } : null
        const wanted =
          pictures === 'fit'
            ? placeBubbles(
                drawn.map((bubble) => ({
                  id: bubble.id,
                  box: bubbleBox(bubble.nodeX, bubble.nodeY, bubble.radius),
                  live: bubble.live,
                  shown: placed.current.has(bubble.id),
                  known: bubble.known,
                  weight: weights.get(bubble.id) ?? 0,
                })),
                view,
              )
            : new Set(drawn.map((bubble) => bubble.id))
        placed.current = wanted
        const alpha = bubbleAlpha(scale)
        const seen = new Map<string, number>()
        let moving = false
        for (const bubble of drawn) {
          const target = wanted.has(bubble.id) ? 1 : 0
          const current = fades.current.get(bubble.id) ?? 0
          const next = current + Math.max(-step, Math.min(step, target - current))
          seen.set(bubble.id, next)
          if (next !== target) moving = true
          if (next > 0) paintBubble(ctx, bubble, scale, alpha * next, ink)
        }
        fades.current = seen
        // A fade carries on over the next frames, even with the canvas paused.
        if (moving && !fading.current) {
          fading.current = true
          requestAnimationFrame(() => {
            fading.current = false
            repaint()
          })
        }
      }}
      // `k` is d3-zoom's own name for the scale, not ours.
      // oxlint-disable-next-line id-length
      onZoom={(transform: { k: number }) => {
        zoomRef.current = transform.k
      }}
      onNodeHover={(node: CanvasNode | null) => {
        setHoverId(node ? node.id : null)
        onHover?.(node ? node.id : null)
      }}
      // A drag pins the node where it is dropped, and the rest of the
      // selection with it when it was one of them; Release unpins them all.
      onNodeDrag={onNodeDrag}
      onNodeDragEnd={(node: CanvasNode) => {
        const dropped = drop(node)
        dropped.forEach(pinNode)
        report(new Set([...pinned.current, ...dropped.map((item) => item.id)]))
      }}
      cooldownTicks={140}
      onEngineStop={() => {
        // Settled after a group drop: what was held still is let go.
        releaseHeld()
        // Not on a lone node: a new course shows only the paper while its
        // first breakdown is written, and fitting one disc zooms in as far
        // as the engine allows. That used up the one-shot fit, so the course
        // then grew around a camera parked deep inside the paper (fixed in
        // v8.16.0). The concepts' arrival reheats the sim, which stops again
        // and fits then.
        if (fitted.current || data.nodes.length < 2) return
        fitted.current = true
        fgRef.current?.zoomToFit(400, 80)
      }}
      // Keep repainting while something is being broken down, so its ring turns.
      autoPauseRedraw={expanding.size === 0}
      // Under a focus only the focused item's own edges stay lit, as on the
      // citation graph; the open item's lit edges take the selection blue.
      // A neutral slate, dimmed or brightened by the focus (`edgeColor`, v8.24.0).
      // In the pyramid, a line into a skipped item fades with it, unless a
      // focus is lighting things by its own rule.
      linkColor={(link: CanvasLink) =>
        !lit && skipped && intoSkipped(link, skipped)
          ? link.synthesis
            ? SYNTHESIS_EDGE_DIM
            : ink.knowledgeEdgeDim
          : edgeColor(link, lit, anchorId, map.openId, ink)
      }
      // A synthesis's lines are dashed: drawn, never a "needs" edge (v8.23.0).
      linkLineDash={(link: CanvasLink) => (link.synthesis ? [2, 1.5] : null)}
      linkCurvature={(link: CanvasLink) => (spots ? pyramidCurve(link, spots) : 0)}
      linkWidth={(link: CanvasLink) =>
        touches(link, map.openId) && linkLit(link, lit, anchorId) ? 1.4 : 0.8
      }
      linkDirectionalArrowLength={3.5}
      linkDirectionalArrowRelPos={1}
      nodeCanvasObject={(node: CanvasNode, ctx: CanvasRenderingContext2D, scale: number) => {
        const item = map.nodes[node.id]
        if (!item || node.x === undefined || node.y === undefined) return
        const radius = nodeRadius(map, item)
        const { color } = nodeLook(map, item)
        const nodeX = node.x
        const nodeY = node.y
        const picked = selected.has(item.id)
        // A focus decides what dims; with none, the pyramid fades what the
        // course skips.
        const faded = !lit && !!skipped?.has(item.id)
        const dim = lit ? !lit.has(item.id) : faded
        const used = !dim && !!answered?.has(item.id)

        const card = layoutOf(item.id)
        if (card) {
          const open = map.openId === item.id
          paintCard(ctx, {
            layout: card,
            centreX: nodeX,
            centreY: nodeY,
            scale,
            color: dim ? dimLook(map, item) : color,
            dim,
            outline: picked
              ? SELECTION_RING
              : used
                ? ANSWER_RING
                : open
                  ? ink.hard
                  : dim
                    ? dimLook(map, item)
                    : color,
            heavy: picked || used || open,
            used,
            busy: expanding.has(item.id),
            // Only where a row says how foundational an item is.
            open: pyramidOrder === 'foundations' && unsettled(map, item.id),
            image: card.image ? cardImage(card.image, repaint) : null,
            ink,
          })
          const count = hidden.get(item.id)
          if (count)
            paintBadge(
              ctx,
              count,
              nodeX + card.width / 2 - 2,
              nodeY - heightAt(card, scale) / 2 + 2,
              Math.max(6, 7 / scale),
              scale,
              dim,
              ink.background,
            )
          return
        }

        // Glow behind what Nova's answer drew on (v9.71.0), as on the
        // citation graph, but 3 wide rather than its 5: a course's nodes are
        // smaller and shown closer, so 5 read as a bigger halo (Patrick).
        if (used) {
          ctx.beginPath()
          traceShape(ctx, item.kind === 'synthesis', nodeX, nodeY, radius + 3)
          ctx.fillStyle = ANSWER_GLOW
          ctx.fill()
        }
        ctx.beginPath()
        traceShape(ctx, item.kind === 'synthesis', nodeX, nodeY, radius)
        // The background first (v8.24.0): every line is drawn centre to centre
        // beneath the nodes, and a dimmed node's fill is see-through, so its
        // edges showed running into the middle of it.
        ctx.fillStyle = ink.background
        ctx.fill()
        // A dimmed item keeps a trace of its own colour (v8.23.0).
        ctx.fillStyle = dim ? dimLook(map, item) : color
        ctx.fill()

        // One outline, on the disc's own edge, as on the citation graph:
        // black on every node, the canvas's hard ink (white on dark, near
        // black on light) on the open one, gold on what Nova's answer drew
        // on, the selection blue on picked ones.
        const busy = expanding.has(item.id)
        const open = map.openId === item.id
        ctx.lineWidth = (open || picked || used ? 2 : 1) / scale
        ctx.strokeStyle = picked
          ? SELECTION_RING
          : used
            ? ANSWER_RING
            : open
              ? ink.hard
              : dim
                ? ink.outlineDim
                : ink.outline
        ctx.stroke()
        // While its breakdown is in flight, or its lesson is being written
        // (v8.42.0), moving dashes circle it. On a ring of their own just
        // outside the outline since v9.78.0, in the soft ring ink: they were
        // the outline, in the selection blue, so picking a node being
        // written changed nothing you could see (Patrick).
        if (busy) {
          ctx.beginPath()
          traceShape(ctx, item.kind === 'synthesis', nodeX, nodeY, radius + 3 / scale)
          ctx.lineWidth = 1.5 / scale
          ctx.strokeStyle = ink.soft
          ctx.setLineDash([3 / scale, 2.5 / scale])
          ctx.lineDashOffset = -performance.now() / 60 / scale
          ctx.stroke()
          ctx.setLineDash([])
        }

        // How many of its breakdown are hidden (v8.26.0, `paintBadge`).
        const count = hidden.get(item.id)
        if (count) {
          // About a fixed size on screen, between half and most of the node.
          const badge = Math.min(radius * 0.8, Math.max(radius * 0.45, 6 / scale))
          paintBadge(
            ctx,
            count,
            nodeX + radius * 0.75,
            nodeY - radius * 0.75,
            badge,
            scale,
            dim,
            ink.background,
          )
        }

        // Its speech bubble (v9.82.0), when its lesson has a picture that
        // has loaded: until then, and for good if the link is dead, it is
        // no candidate, so it neither shows empty nor takes a place.
        const lead = lessonLead(item)
        const leadImage =
          lead && pictures !== 'none' && bubbleAlpha(scale) > 0 ? cardImage(lead, repaint) : null
        if (leadImage)
          bubbles.current.push({
            id: item.id,
            live: map.openId === item.id || hoverId === item.id || picked || used,
            known: map.known.includes(item.id),
            nodeX,
            nodeY,
            radius,
            color: dim ? dimLook(map, item) : color,
            dim: dim || faded,
            image: leadImage,
          })

        // Every name once zoomed in, as on the citation graph; zoomed out,
        // only the paper, the open item, picked items and the hovered one. A
        // focus (or a find) names what it lights at any zoom, and only that.
        if (lit ? dim : !labelled(map, item.id, hoverId, picked, scale)) return
        const fontSize = Math.max(11 / scale, 2.4)
        ctx.font = `${item.id === map.rootId ? '600 ' : ''}${fontSize}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillStyle = ink.ink
        if (faded) ctx.globalAlpha = 0.45
        ctx.fillText(shortLabel(item.title), nodeX, nodeY + radius + 3)
        ctx.globalAlpha = 1
      }}
      nodePointerAreaPaint={(node: CanvasNode, color: string, ctx: CanvasRenderingContext2D) => {
        const item = map.nodes[node.id]
        if (!item || node.x === undefined || node.y === undefined) return
        ctx.fillStyle = color
        ctx.beginPath()
        const card = layoutOf(node.id)
        if (card)
          traceCard(ctx, node.x, node.y, card.width + 4, heightAt(card, zoomRef.current) + 4, 6)
        else ctx.arc(node.x, node.y, nodeRadius(map, item) + 3, 0, 2 * Math.PI)
        ctx.fill()
      }}
    />
  )
}
