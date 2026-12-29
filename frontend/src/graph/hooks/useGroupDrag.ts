/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The group drag, shared by the Citation Graph (`usePinning`, v8.18.0) and
 * the Knowledge Graph (`knowledge/KnowledgeGraph`, v10.37.0): dragging one of
 * the selected nodes moves the whole selection with it, by the same offset
 * each step, the way selected shapes move together in a slide editor.
 * Dragging a node outside the selection moves just that node.
 *
 * Every other node is held still for the length of the drag, and on past the
 * drop until the layout settles (`releaseHeld`, on engine stop): until then
 * the links towed every node linked to the selection along behind it. Letting
 * go on the drop itself still did, since the drag leaves the sim hot
 * (v8.22.0).
 *
 * What a drop pins, and how, is the caller's: this only says what was dropped.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useCallback, useRef } from 'react'
import type { DragStep } from '../model'

/** A node as the force engine holds it: its place, and its pin if it has one. */
export interface DragNode {
  id: string
  // The force engine's own field names.
  /* oxlint-disable id-length */
  x?: number
  y?: number
  /* oxlint-enable id-length */
  fx?: number
  fy?: number
}

/** Arguments for {@link useGroupDrag}. */
export interface UseGroupDragArgs<Item extends DragNode> {
  /** The live node objects the engine moves; null before there is a graph. */
  nodes: Item[] | null
  /** The selection: dragging one of them moves them all. */
  selectedIds: ReadonlySet<string>
  /** The nodes on show when a focus hides the rest from a drag, else null: a
   *  ref, because the Citation Graph works its focus out after its pins. */
  visibleIds?: { current: ReadonlySet<string> | null }
  /** Move only the heights: the Timeline's x belongs to its date columns. */
  heightOnly?: boolean
}

/** What {@link useGroupDrag} returns. */
export interface GroupDragApi<Item extends DragNode> {
  /** Drag-step handler: carry the rest of the selection along. */
  onNodeDrag: (node: Item, translate: DragStep) => void
  /** End a drag: what was dropped, the dragged node first, for the caller to pin. */
  drop: (node: Item) => Item[]
  /** Give the nodes held still back their own pins, on engine stop. */
  releaseHeld: () => void
  /** Forget what some nodes (or all, with none given) had pinned before they
   *  were held, so an unpin isn't undone when the layout settles. */
  forgetHeld: (nodes?: Item[]) => void
}

/**
 * Carry a selection along with whichever of its nodes is dragged.
 *
 * @param args What can move, and what is selected.
 * @param args.nodes The live node objects.
 * @param args.selectedIds The selection.
 * @param args.visibleIds The nodes on show under a focus, if it limits a drag.
 * @param args.heightOnly Move only the heights.
 * @returns The drag handlers.
 */
export function useGroupDrag<Item extends DragNode>({
  nodes,
  selectedIds,
  visibleIds,
  heightOnly = false,
}: UseGroupDragArgs<Item>): GroupDragApi<Item> {
  /** The rest of a dragged node's group: the other selected nodes on show,
   *  when it's selected; none otherwise. */
  const companionsOf = useCallback(
    (node: Item): Item[] =>
      nodes && selectedIds.has(node.id)
        ? nodes.filter(
            (other) =>
              other.id !== node.id &&
              selectedIds.has(other.id) &&
              (!visibleIds?.current || visibleIds.current.has(other.id)),
          )
        : [],
    [nodes, selectedIds, visibleIds],
  )

  // The nodes held still during a group drag, with the pins they had before,
  // to give back once the layout settles after the drop. Null otherwise.
  const heldStill = useRef<Map<Item, { fx?: number; fy?: number }> | null>(null)
  // The node under the pointer during a drag (every step reports it).
  const dragging = useRef<Item | null>(null)

  const releaseHeld = useCallback(() => {
    // The engine can stop mid-drag while the pointer rests: still holding.
    if (dragging.current) return
    for (const [other, pins] of heldStill.current ?? []) {
      other.fx = pins.fx
      other.fy = pins.fy
    }
    heldStill.current = null
  }, [])

  const forgetHeld = useCallback((freed?: Item[]) => {
    if (!freed) heldStill.current = null
    else for (const node of freed) heldStill.current?.delete(node)
  }, [])

  const onNodeDrag = useCallback(
    (node: Item, translate: DragStep) => {
      const companions = companionsOf(node)
      // A drag before the last drop has settled: its nodes go back first, so
      // this drag holds still exactly what it doesn't carry.
      if (companions.length && !dragging.current) releaseHeld()
      dragging.current = node
      if (companions.length && nodes && !heldStill.current) {
        const moving = new Set([node, ...companions])
        heldStill.current = new Map()
        for (const other of nodes) {
          if (moving.has(other) || typeof other.x !== 'number') continue
          heldStill.current.set(other, { fx: other.fx, fy: other.fy })
          other.fx = other.x
          other.fy = other.y
        }
      }
      for (const other of companions) {
        if (typeof other.x !== 'number' || typeof other.y !== 'number') continue
        // Held where the drag puts them, like the dragged node.
        other.y += translate.y
        other.fy = other.y
        if (!heightOnly) {
          other.x += translate.x
          other.fx = other.x
        }
      }
    },
    [companionsOf, nodes, heightOnly, releaseHeld],
  )

  const drop = useCallback(
    (node: Item) => {
      // Everything held still stays held until the layout settles
      // (`releaseHeld`, on engine stop); only the dropped nodes are pinned.
      dragging.current = null
      const dropped = [node, ...companionsOf(node)]
      // A node dropped while still held from an earlier drag keeps this
      // drop's pin, not the old one the release would give back.
      forgetHeld(dropped)
      return dropped
    },
    [companionsOf, forgetHeld],
  )

  return { onNodeDrag, drop, releaseHeld, forgetHeld }
}
