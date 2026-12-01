/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The knowledge graph's controls, folded into a sliders button in the
 * top-left corner exactly as the citation graph's are (and styled by the same
 * `.ctrl-icon` / `.controls` rules, so the two canvases share one corner
 * button): 2D / 3D / Pyramid (v8.42.0), the citation graph's action row
 * (Release · Fit · Clear; no Refresh, since nothing here is refetched), and
 * the gesture hints. Folded by default, so the canvas is the reader's. Until
 * v8.17.0 it also showed the course's progress and a Next lesson button; the
 * lesson panel's footer keeps Next lesson.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import InfoTip from '../ui/InfoTip'
import SlidersGlyph from '../ui/SlidersGlyph'
import { usePresence } from '../ui/usePresence'

/** The course's three views: the force layout flat or in 3D, or the pyramid. */
export type KnowledgeView = '2d' | '3d' | 'pyramid'

/**
 * Render the folding controls.
 *
 * @param props Component props.
 * @param props.view The view on screen.
 * @param props.onView Switch views.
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
  view,
  onView,
  onFit,
  pinnedCount,
  onRelease,
  selectedCount,
  onClear,
  stagedOpen,
}: {
  view: KnowledgeView
  onView: (view: KnowledgeView) => void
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
  const threeD = view === '3d'

  return (
    <>
      {collapsed && !panel.present && (
        <button
          type="button"
          className="ctrl-icon"
          data-tour="knowledge-controls"
          aria-expanded={false}
          onClick={() => setCollapsed(false)}
          title="Open the course controls — 2D / 3D / Pyramid, Release · Fit · Clear"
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
          <div className="ctrl-label">View</div>
          <div className="layout-toggle">
            <button
              type="button"
              className={view === '2d' ? 'on' : ''}
              onClick={() => onView('2d')}
            >
              2D
            </button>
            <button
              type="button"
              className={threeD ? 'on' : ''}
              onClick={() => onView('3d')}
              title="Fly through the course in 3D"
            >
              3D
            </button>
            <button
              type="button"
              className={view === 'pyramid' ? 'on' : ''}
              onClick={() => onView('pyramid')}
              title="Stack the course in rows: foundations at the bottom, the paper on top, and what you know lets you skip faded"
            >
              Pyramid
            </button>
          </div>

          {/* The citation graph's action row, less Refresh: nothing here is
              fetched that a refetch would change. */}
          <div className="ctrl-btns knowledge-actions">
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

          <p className="ctrl-hint">
            Click a node for its lesson · double-click to break it down · drag a node to pin it ·
            shift-click or alt-drag to select several, then check them off, synthesize or hide them
            {threeD
              ? ' · left-drag to orbit, scroll or middle-drag to zoom, right-drag to pan'
              : ' · drag to pan, scroll to zoom'}
          </p>
        </div>
      </div>
    </>
  )
}

/** The same navigation instructions in the wide hint and compact help. */
export const NAVIGATION_HINT = 'Rotate: left-drag · Zoom: scroll or middle-drag · Pan: right-drag'

/**
 * Show compact 3D navigation help on hover or focus; a click pins it open.
 *
 * @returns The help button and its tooltip.
 */
export function KnowledgeNavigationHelp() {
  return (
    <InfoTip label="3D navigation help" className="knowledge-navigation-help">
      {NAVIGATION_HINT}
    </InfoTip>
  )
}
