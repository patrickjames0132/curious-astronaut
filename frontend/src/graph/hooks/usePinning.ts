/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Pin state for the explorer: which nodes the user has fixed in place, plus
 * the drag / toggle / release handlers that set and clear fx/fy on the live
 * simulation nodes.
 *
 * Timeline-aware throughout: in Timeline mode a node's x always stays pinned
 * to its date column — dragging only sets its height, and releasing restores
 * the column pin rather than freeing the node entirely.
 *
 * **Group drag (v8.18.0's polish):** dragging a paper in the hand-picked
 * selection (the cyan rings) moves the whole selection with it, by the same
 * offset each step, and drops every one of them pinned where it lands: the
 * way a set of selected shapes moves together in a slide editor. A selection
 * is the set the reader acts on, and moving it is one more action on it.
 * Dragging a paper outside the selection moves just that paper.
 *
 * Only the selection moves. While a focus is held, a selected paper outside
 * it is dimmed and its ring hidden, so it stays behind (`visibleIds`). The
 * drag itself, and holding every other paper still through it, is
 * `useGroupDrag`, shared with the Knowledge Graph since v10.37.0.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useEffect, useState } from 'react'
import type { Base, DragStep, VNode } from '../model'
import { useGroupDrag } from './useGroupDrag'

/** Arguments for {@link usePinning}. */
export interface UsePinningArgs {
  /** The stable per-graph dataset whose node objects carry the fx/fy pins. */
  base: Base | null
  /** The current layout mode (release semantics differ in Timeline). */
  layout: 'force' | 'timeline'
  /** A node's date-column x (from useTimeline), for Timeline-mode re-pinning. */
  nodeTimelineX: (node: { year: number | null; month?: number | null }) => number
  /** The ForceGraph2D ref, to reheat the sim after releasing pins. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fgRef: { current: any }
  /** The hand-picked selection: dragging one of them moves them all. */
  selectedIds: Set<string>
  /** The papers on show when a focus is held (the rest are dimmed), else
   *  null: a group drag carries only the selected papers among them. A ref,
   *  because the explorer works the focus out after the pins it depends on. */
  visibleIds: { current: Set<string> | null }
}

/** What {@link usePinning} returns for GraphExplorer to wire up. */
export interface PinningApi {
  /** Ids of the nodes the user has pinned. */
  pinned: Set<string>
  /** Clear pin STATE only (layout switches re-pin the nodes themselves). */
  clearPins: () => void
  /** Drag-step handler: carry the rest of the selection along with a
   *  selected paper (`translate` is the step's offset in graph units). */
  onNodeDrag: (node: VNode, translate: DragStep) => void
  /** Drag-release handler: pin the node where it was dropped (and the rest
   *  of the selection, when it was one of them). */
  onNodeDragEnd: (node: VNode) => void
  /** Let go of the papers a group drag held still: on engine stop, once the
   *  layout has settled after the drop. */
  releaseHeld: () => void
  /** Pin a node at its current position, or release it if already pinned. */
  togglePin: (id: string) => void
  /** Unpin just these nodes, those of them that are pinned (v10.37.0). */
  unpin: (ids: Iterable<string>) => void
  /** Unpin every node (keeps Timeline date columns when in Timeline). */
  releaseAll: () => void
}

/**
 * Own the pinned-node state and the fx/fy mutations behind it.
 *
 * Pin state resets whenever a new graph loads (the fresh node objects carry
 * no pins).
 *
 * @returns The pinned-id set + the pin/unpin/release handlers.
 */
export function usePinning({
  base,
  layout,
  nodeTimelineX,
  fgRef,
  selectedIds,
  visibleIds,
}: UsePinningArgs): PinningApi {
  const [pinned, setPinned] = useState<Set<string>>(new Set())

  // A new graph starts unpinned.
  useEffect(() => {
    setPinned(new Set())
  }, [base])

  const clearPins = useCallback(() => setPinned(new Set()), [])

  const { onNodeDrag, drop, releaseHeld, forgetHeld } = useGroupDrag<VNode>({
    nodes: base?.nodes ?? null,
    selectedIds,
    visibleIds,
    // In Timeline only the height moves: x belongs to the date column.
    heightOnly: layout === 'timeline',
  })

  const onNodeDragEnd = useCallback(
    (node: VNode) => {
      const dropped = drop(node)
      for (const paper of dropped) {
        if (layout === 'timeline') {
          // Keep the paper at its date column; the drag only sets its height.
          paper.fx = nodeTimelineX(paper)
          paper.fy = paper.y
        } else {
          paper.fx = paper.x
          paper.fy = paper.y
        }
      }
      setPinned((prev) => {
        const next = new Set(prev)
        for (const paper of dropped) next.add(paper.id)
        return next
      })
    },
    [drop, layout, nodeTimelineX],
  )

  const unpin = useCallback(
    (ids: Iterable<string>) => {
      const freeing = new Set([...ids].filter((id) => pinned.has(id)))
      if (!base || !freeing.size) return
      const papers = base.nodes.filter((node) => freeing.has(node.id))
      forgetHeld(papers)
      for (const paper of papers) {
        // In Timeline, keep the date-column x-pin; in Force, fully release.
        paper.fx = layout === 'timeline' ? nodeTimelineX(paper) : undefined
        paper.fy = undefined
      }
      setPinned((prev) => new Set([...prev].filter((id) => !freeing.has(id))))
      fgRef.current?.d3ReheatSimulation?.()
    },
    [base, pinned, layout, nodeTimelineX, fgRef, forgetHeld],
  )

  const togglePin = useCallback(
    (id: string) => {
      if (pinned.has(id)) {
        unpin([id])
        return
      }
      const node = base?.nodes.find((candidate) => candidate.id === id)
      if (!node) return
      // Held still after a group drag: this pin is its own, and stays.
      forgetHeld([node])
      node.fx = node.x
      node.fy = node.y
      setPinned((prev) => new Set(prev).add(id))
    },
    [base, pinned, unpin, forgetHeld],
  )

  const releaseAll = useCallback(() => {
    forgetHeld()
    base?.nodes.forEach((node) => {
      // Clearing user pins keeps the timeline structure (re-pin x by date).
      node.fx = base && layout === 'timeline' ? nodeTimelineX(node) : undefined
      node.fy = undefined
    })
    setPinned(new Set())
    // Deliberately NOT resetting the fitDone latch: Release re-settles the
    // layout under the user's current camera. Re-arming it made the engine
    // stop re-run zoomToFit, yanking the zoom out to the whole graph —
    // exactly the "reheat without camera yank" rule discoveries follow.
    fgRef.current?.d3ReheatSimulation?.()
  }, [base, layout, nodeTimelineX, fgRef, forgetHeld])

  return {
    pinned,
    clearPins,
    onNodeDrag,
    onNodeDragEnd,
    releaseHeld,
    togglePin,
    unpin,
    releaseAll,
  }
}
