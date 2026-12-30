/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge graph's controls, folded into a sliders button in the
 * top-left corner exactly as the citation graph's are (and styled by the same
 * `.ctrl-icon` / `.controls` rules, so the two canvases share one corner
 * button): Break down by Concepts / Contents (2026-12-28, the paper's
 * breakdown, per course; gone for a document with no contents), Graph /
 * Pyramid (v8.42.0, the Graph named 2D until v9.79.0; a
 * 3D view sat between them until v9.68.0), the pyramid's Order
 * (Foundations / Tree, v9.94.0) or the Graph's Image bubbles, the citation graph's action row
 * (Release · Fit · Clear; no Refresh, since nothing here is refetched).
 * The gesture hints it held until v9.81.0 live behind the canvas's
 * bottom-center ⓘ now (`graph/controls/GraphHelp`). Folded by default, so
 * the canvas is the reader's. Until v8.17.0 it also showed the course's progress and a Next lesson button; the
 * lesson panel's footer keeps Next lesson.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import SlidersGlyph from '../ui/SlidersGlyph'
import { usePresence } from '../ui/usePresence'
import { type BubbleMode } from './bubbles'
import { type PyramidOrder } from './pyramid'
import type { BreakdownBy } from './model'

/** The course's two views: the force layout, or the pyramid. */
export type KnowledgeView = '2d' | 'pyramid'

/** The pyramid's Order row (v9.94.0), with what each does. */
const ORDERS: { order: PyramidOrder; label: string; title: string }[] = [
  {
    order: 'foundations',
    label: 'Foundations',
    title:
      'Stack by how foundational each concept is: what needs nothing on the bottom row, the paper on top, an arrow up the side. A dashed bottom edge means not broken down yet, so it may move up',
  },
  {
    order: 'tree',
    label: 'Tree',
    title:
      'Raise each concept to just under what needs it: shorter lines, but a row no longer says how foundational it is',
  },
]

/** The Break down by row's choices (2026-12-28), with what each does. */
const BREAKDOWNS: { by: BreakdownBy; label: string; title: string }[] = [
  {
    by: 'concepts',
    label: 'Concepts',
    title: 'Break the paper down into the concepts it needs',
  },
  {
    by: 'contents',
    label: 'Contents',
    title:
      'Lay the document out by its own chapters and sections, read from its table of contents; break down a section with none inside it for the concepts it needs',
  },
]

/** The Image bubbles row's choices, with what each does. */
const PICTURE_MODES: { mode: BubbleMode; label: string; title: string }[] = [
  {
    mode: 'fit',
    label: 'Auto',
    title: 'Show the most important lesson images in view, up to seven: zoom in for the rest',
  },
  { mode: 'all', label: 'All', title: 'Show every lesson’s image in a bubble beside its node' },
  { mode: 'none', label: 'None', title: 'Show no lesson images on the graph' },
]

/**
 * Render the folding controls.
 *
 * @param props Component props.
 * @param props.by How the paper is broken down (2026-12-28).
 * @param props.onBy Break it down the other way; absent when the document
 *   has no contents, so the row goes.
 * @param props.switching The switch can't be used now: the paper is being
 *   broken down.
 * @param props.switchFailed Why the last switch didn't happen, if it didn't.
 * @param props.view The view on screen.
 * @param props.onView Switch views.
 * @param props.order How the pyramid orders its rows (v9.94.0).
 * @param props.onOrder Change that; absent by Contents, always a Tree
 *   (v10.40.2), so the row goes.
 * @param props.pictures Which speech bubbles the Graph view shows (v9.82.0).
 * @param props.onPictures Change that.
 * @param props.onFit Fit the whole course in view.
 * @param props.pinnedCount Nodes pinned by dragging.
 * @param props.onRelease Unpin them all.
 * @param props.selectedCount Nodes picked to check off.
 * @param props.onClear Drop the selection.
 * @param props.stagedOpen The guided tour is on the controls stop: open the
 *   panel, and fold it away again after if the tour was what opened it.
 * @returns The button, or the open panel.
 */
export default function KnowledgeControls({
  by,
  onBy,
  switching = false,
  switchFailed = null,
  view,
  onView,
  order,
  onOrder,
  pictures,
  onPictures,
  onFit,
  pinnedCount,
  onRelease,
  selectedCount,
  onClear,
  stagedOpen,
}: {
  by?: BreakdownBy
  onBy?: (by: BreakdownBy) => void
  switching?: boolean
  switchFailed?: string | null
  view: KnowledgeView
  onView: (view: KnowledgeView) => void
  order: PyramidOrder
  onOrder?: (order: PyramidOrder) => void
  pictures: BubbleMode
  onPictures: (mode: BubbleMode) => void
  onFit: () => void
  pinnedCount: number
  onRelease: () => void
  selectedCount: number
  onClear: () => void
  stagedOpen?: boolean
}) {
  const [collapsed, setCollapsed] = useState(true)
  // The tour's 'controls' stage opens a folded panel and folds it again once
  // the walk moves on, only if the tour was what opened it (the Citation
  // Graph's controls do the same).
  const tourExpanded = useRef(false)
  const collapsedNow = useRef(collapsed)
  collapsedNow.current = collapsed
  useEffect(() => {
    if (stagedOpen) {
      if (collapsedNow.current) tourExpanded.current = true
      setCollapsed(false)
    } else if (tourExpanded.current) {
      tourExpanded.current = false
      setCollapsed(true)
    }
  }, [stagedOpen])
  const panel = usePresence(!collapsed)

  return (
    <>
      {collapsed && !panel.present && (
        <button
          type="button"
          className="ctrl-icon"
          data-tour="knowledge-controls"
          aria-expanded={false}
          onClick={() => setCollapsed(false)}
          title="Open the course controls — Concepts / Contents, Graph / Pyramid and how each is drawn, Release · Fit · Clear"
          aria-label="Open the course controls"
        >
          <SlidersGlyph />
        </button>
      )}
      <div
        className={`controls knowledge-controls${panel.closing ? ' closing' : ''}`}
        hidden={!panel.present}
        data-tour={panel.present ? 'knowledge-controls' : undefined}
        onAnimationEnd={panel.onAnimationEnd}
      >
        <button
          type="button"
          className="ctrl-head"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(true)}
          title="Fold the controls away into the sliders button"
        >
          <span>Course controls</span>
          <span className="ctrl-head-caret" aria-hidden="true">
            ▴
          </span>
        </button>

        <div className="ctrl-body">
          {/* How the paper breaks down (2026-12-28, Patrick): per course,
              not a tutor setting; gone for a document with no contents. */}
          {onBy && (
            <section className="ctrl-section">
              <h3 className="ctrl-sub">Break down by</h3>
              <div className="layout-toggle">
                {BREAKDOWNS.map(({ by: choice, label, title }) => (
                  <button
                    key={choice}
                    type="button"
                    className={by === choice ? 'on' : ''}
                    disabled={switching}
                    onClick={() => onBy(choice)}
                    title={title}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {switchFailed && <p className="ctrl-note">{switchFailed}</p>}
            </section>
          )}

          <section className="ctrl-section">
            <h3 className="ctrl-sub">View</h3>
            <div className="layout-toggle">
              <button
                type="button"
                className={view === '2d' ? 'on' : ''}
                onClick={() => onView('2d')}
                title="Lay the course out freely, the paper at the centre and what it builds on around it, a lesson's picture in a bubble beside its node"
              >
                Graph
              </button>
              <button
                type="button"
                className={view === 'pyramid' ? 'on' : ''}
                onClick={() => onView('pyramid')}
                title="Stack the course in rows, the paper on top (Order: by how foundational, or as a tree), and what you know lets you skip faded"
              >
                Pyramid
              </button>
            </div>
          </section>

          {/* The pyramid's order (v9.94.0): only that view has rows. */}
          {view === 'pyramid' && onOrder && (
            <section className="ctrl-section">
              <h3 className="ctrl-sub">Order</h3>
              <div className="layout-toggle">
                {ORDERS.map(({ order: choice, label, title }) => (
                  <button
                    key={choice}
                    type="button"
                    className={order === choice ? 'on' : ''}
                    onClick={() => onOrder(choice)}
                    title={title}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* The Graph view's speech bubbles (v9.82.0): only that view has them. */}
          {view === '2d' && (
            <section className="ctrl-section">
              <h3 className="ctrl-sub">Image bubbles</h3>
              <div className="layout-toggle">
                {PICTURE_MODES.map(({ mode, label, title }) => (
                  <button
                    key={mode}
                    type="button"
                    className={pictures === mode ? 'on' : ''}
                    onClick={() => onPictures(mode)}
                    title={title}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* The citation graph's action row, less Refresh: nothing here is
              fetched that a refetch would change. */}
          <section className="ctrl-section">
            <h3 className="ctrl-sub">Actions</h3>
            <div className="ctrl-btns">
              <button
                type="button"
                className="mini-btn"
                onClick={onRelease}
                disabled={pinnedCount === 0}
                title="Unpin every node you dragged and let the layout settle"
              >
                Release {pinnedCount || ''}
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={onFit}
                title="Fit the course in view"
              >
                Fit
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={onClear}
                disabled={selectedCount === 0}
                title="Clear the selection (Esc does the same)"
              >
                Clear
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
