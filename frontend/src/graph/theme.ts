/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Visual constants for the graph explorer: the relation color scheme shared by
 * nodes, edges, filter chips, badges, and the legend, plus layout geometry.
 *
 * Kept in one place so the canvas painting and the DOM chrome can never drift
 * out of sync on what "a reference" looks like.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useTheme } from '../ui/theme'
import type { EdgeType } from '../api'

/** The theme-dependent colors the canvas paints with. */
export interface CanvasInk {
  /** Node labels. */
  ink: string
  /** The softer pinned-node ring. */
  soft: string
  /** The solid detail-selection ring. */
  hard: string
  /** The canvas backdrop — force-graph paints it itself, so it can't be CSS. */
  background: string
  /** The outline round every paper's disc (black in both themes today). */
  outline: string
  /** The same outline on a dimmed disc. */
  outlineDim: string
  /** A knowledge-graph "needs" edge (v8.24.0): a neutral slate, a hue no
   *  node uses (violet is a concept's, teal a synthesis's). */
  knowledgeEdge: string
  /** The same edge where a focus has dimmed it: fainter, but still visible
   *  on either background, where `DIM_EDGE`'s grey all but vanished. */
  knowledgeEdgeDim: string
  /** The same edge lit by a focus that isn't its own (a hovered neighbour, a
   *  find): brighter. The open item's own edges take `SELECTION_RING`. */
  knowledgeEdgeLit: string
}

/**
 * The canvas's neutral inks for the active theme.
 *
 * The relation colors above are theme-independent (they carry meaning), but
 * labels and rings were hardcoded near-white — invisible on a light
 * background. Canvas painting is JS, so it can't inherit from a stylesheet:
 * this reads the computed `--canvas-*` custom properties instead, and
 * re-reads whenever the theme changes (the hook subscribes, so the component
 * re-renders and its painters close over fresh values).
 *
 * @returns The inks to paint labels and rings with.
 */
export function useCanvasInk(): CanvasInk {
  // Depend on the theme so a switch re-renders the caller; the values
  // themselves come from the CSS variables the theme just swapped.
  useTheme()
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    ink: read('--canvas-ink', 'rgba(231,236,245,0.9)'),
    soft: read('--canvas-ink-soft', 'rgba(242,244,248,0.55)'),
    hard: read('--canvas-ink-hard', '#f2f4f8'),
    background: read('--bg', '#0b1524'),
    outline: read('--node-outline', 'transparent'),
    outlineDim: read('--node-outline-dim', 'transparent'),
    knowledgeEdge: read('--knowledge-edge', 'rgba(148,163,184,0.38)'),
    knowledgeEdgeDim: read('--knowledge-edge-dim', 'rgba(148,163,184,0.16)'),
    knowledgeEdgeLit: read('--knowledge-edge-lit', 'rgba(203,213,225,0.8)'),
  }
}

/** Node fill per relation role — also used by filter chips and the legend.
 * (Detail-panel badges use BADGE_COLOR, which keeps a lighter green for
 * `citation` — see below.) */
export const REL_COLOR: Record<string, string> = {
  seed: '#ffd166', // gold — the paper you're exploring
  reference: '#6ea8fe', // blue — ancestors it cites
  citation: '#22c55e', // green — every paper that cites it, landmark or brand new
  // Grey — a node whose relations this build doesn't recognise. Not a relation
  // of its own: it's the catch-all that lets `primaryRel` stay total, and the
  // reason retiring a relation can never produce an uncoloured node. It also
  // renders the retired ones — `search` (v7.3.0) and `similar` (v7.5.0) —
  // should a session saved before those changes turn up, which is the honest
  // treatment for a paper whose relation the app no longer has a meaning for.
  // `latest` (v7.17.0) is the exception: it was merged rather than removed, so
  // a restore folds it into `citation` instead (see `foldRetiredRels`).
  unknown: '#8b93a7',
}

/**
 * The fill of a paper the reader (or the researcher) has expanded (v8.18.0):
 * pink, a hue no relation uses, so the paper an expansion grew from stands out
 * from the papers it brought, which wear their own relation's colour. Its own
 * relation still shows in the detail panel's badge.
 */
export const EXPANDED_COLOR = '#f472b6'

/**
 * The outline of a survey or review paper: orange, a hue no relation or other
 * marking uses (gold is the seed's, pink an expanded paper's). Not a relation
 * — a paper is a survey however it reached the graph — so it replaces the
 * disc's black outline and leaves the fill to the relation, which keeps a
 * survey's reference blue or citation green readable (Patrick asked for the
 * ring over a first cut's orange fill). The Surveys chip turns the ring on
 * and wears the colour itself.
 */
export const SURVEY_COLOR = '#fb923c'

/** Relation colours for the detail-panel badges. Mirrors REL_COLOR, but the
 * citing relation takes a lighter mid-green (#4ade80) than the graph's, which
 * reads better on the panel's surface. This pair is the one place the two
 * citer pools were ALREADY shown as a single "citation" badge, years before
 * v7.17.0 made that true of the whole app. */
export const BADGE_COLOR: Record<string, string> = {
  ...REL_COLOR,
  citation: '#4ade80',
}

/** Edge stroke per edge type (translucent versions of the node colors). */
export const EDGE_COLOR: Record<EdgeType, string> = {
  reference: 'rgba(110,168,254,0.30)',
  citation: 'rgba(34,197,94,0.30)',
}

/** Arrowheads per edge type (v8.22.0): the node colours at 0.8, so the
 * direction reads where the 0.30 line alone would blur into the web. */
export const ARROW_COLOR: Record<EdgeType, string> = {
  reference: 'rgba(110,168,254,0.8)',
  citation: 'rgba(34,197,94,0.8)',
}

/** Stroke for an edge whose type this build doesn't recognise — the edge twin
 * of `REL_COLOR.unknown`, and why a retired edge type can't draw an invisible
 * line on an old save. */
export const UNKNOWN_EDGE = 'rgba(139,147,167,0.22)'

/** Ring for a node hand-picked into the teacher's scope (the alt-drag marquee /
 * shift-click selection). Cyan — deliberately unlike the gold highlight, white
 * detail-selection, and pale-white pin rings, so a scoped node reads at a
 * glance while a selection is active. */
export const SELECTION_RING = '#22d3ee'

/** What Nova's answer drew on, on both graphs: a gold glow behind the node
 *  and a gold ring on its edge (the Citation Graph's since its first
 *  answers; the Knowledge Graph's since v9.71.0). */
export const ANSWER_GLOW = 'rgba(255,209,102,0.22)'
export const ANSWER_RING = '#ffd166'

/** Fill for nodes outside the current hover/highlight focus, where a node
 *  has no colour of its own to fade (the knowledge graph's find). */
export const DIM_NODE = 'rgba(120,130,150,0.18)'

/** How much of its colour a dimmed paper keeps. */
export const DIM_ALPHA = 0.22

/**
 * A paper's own colour, faded for when it sits outside the focus (v8.22.0,
 * Patrick): references stay faintly blue and citers faintly green behind a
 * focused neighbourhood, where a flat grey (`DIM_NODE`, until then) hid who
 * was which.
 *
 * @param hex A `#rrggbb` colour.
 * @returns The same colour at `DIM_ALPHA`.
 */
export function dimColor(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${DIM_ALPHA})`
}
/** Stroke for edges outside the current hover/highlight focus. */
export const DIM_EDGE = 'rgba(120,130,150,0.05)'

/**
 * Timeline layout: graph-x units per publication year. Wide enough that year
 * columns read as distinct; zoomToFit handles the overall scale.
 */
export const YEAR_SPACING = 120

/**
 * The relation types the user can filter by, in colour-priority order. `seed`
 * is always shown (no chip). Two relations used to sit alongside it here and
 * are gone entirely now: `search` (v7.3.0) and `similar` (v7.5.0), neither of
 * which can be created any more. A session saved before those changes still
 * carries them, and they fall through to `REL_COLOR.unknown` rather than to a
 * colour — and a chip — of their own.
 */
export const REL_TYPES = ['reference', 'citation'] as const

/**
 * The filter chips, in row order — the two relations plus the **seed**.
 *
 * Deliberately a different list from `REL_TYPES`, which is the set of
 * *relations* a neighbour can have: `primaryRel` handles the seed before it
 * consults that list, and the per-relation rank maps exclude it, so putting
 * 'seed' in `REL_TYPES` would quietly change both. The seed earned a chip in
 * v7.17.0 because a lecture now narrates exactly what is on screen — without
 * one, the seed was the single paper the reader could not scope out, and
 * "summarize these five citers" always came out as six papers.
 */
export const CHIP_TYPES = ['seed', ...REL_TYPES] as const

/** Display labels for the filter chips. */
export const REL_LABEL: Record<string, string> = {
  seed: 'Seed paper',
  reference: 'References',
  citation: 'Citations',
}
