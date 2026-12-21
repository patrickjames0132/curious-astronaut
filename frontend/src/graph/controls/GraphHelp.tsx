/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A graph's help: an ⓘ at the bottom-center of the canvas (`ui/InfoTip`)
 * whose tooltip lists the canvas's gestures, one per line. Both graphs carry
 * one: the Citation Graph and the Knowledge Graph. Until v9.81.0 these lines
 * sat at the foot of each graph's controls panel, where they were folded away
 * with it; the ⓘ is where the old 3D view kept its navigation help (gone with
 * the 3D view in v9.68.0), and it leaves the panel to its controls.
 *
 * **It gives way to the legend.** The legend grows from the footer's left
 * edge as entries appear, and on a narrow canvas it reaches the center. Then
 * the ⓘ moves up to sit just above the find control's 🔍 (Patrick, v9.81.0),
 * a circle the same size as the 🔍. Whether it overlaps is measured, not
 * guessed from a breakpoint: the legend's entries vary with what's drawn.
 * The ⓘ is placed absolutely, so moving it never changes the legend's width,
 * and the check can't flip back and forth.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import InfoTip from '../../ui/InfoTip'
import '../graph.css'

/** The ⓘ's width, in px: the find control's 🔍, which it matches. */
const BUTTON_SIZE = 34
/** The least room, in px, kept between the legend and the centered ⓘ. */
const LEGEND_GAP = 10

/**
 * Watch whether the footer's legend reaches the centered ⓘ's spot.
 *
 * @param wrapper The ⓘ's wrapper, whose parent is the footer row.
 * @returns True while the legend would run under a centered ⓘ.
 */
function useLegendOverlap(wrapper: RefObject<HTMLDivElement | null>): boolean {
  const [overlaps, setOverlaps] = useState(false)
  useLayoutEffect(() => {
    const footer = wrapper.current?.parentElement
    if (!footer || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const legend = footer.querySelector<HTMLElement>(':scope > .legend')
      if (!legend) {
        setOverlaps(false)
        return
      }
      const footerBox = footer.getBoundingClientRect()
      const center = footerBox.left + footerBox.width / 2
      const legendRight = legend.getBoundingClientRect().right
      setOverlaps(legendRight + LEGEND_GAP > center - BUTTON_SIZE / 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(footer)
    // The legend can come and go; watch it, and the footer's children.
    const watchLegend = () => {
      const legend = footer.querySelector(':scope > .legend')
      if (legend) observer.observe(legend)
      measure()
    }
    watchLegend()
    const mutations = new MutationObserver(watchLegend)
    mutations.observe(footer, { childList: true })
    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [wrapper])
  return overlaps
}

/**
 * Render the ⓘ and its list of tips.
 *
 * @param props Component props.
 * @param props.label The button's accessible name.
 * @param props.tips The lines to list, in order; a falsy entry is skipped,
 *   so a conditional tip can sit inline.
 * @param props.tour The `data-tour` key for the guided tour's stop on it.
 * @returns The ⓘ, centered at the bottom of its graph, or above the find
 *   control's 🔍 while the legend reaches the center.
 */
export default function GraphHelp({
  label,
  tips,
  tour,
}: {
  label: string
  tips: (ReactNode | null | undefined | false)[]
  tour?: string
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  const aboveFind = useLegendOverlap(wrapper)
  return (
    <div ref={wrapper} className={`graph-help${aboveFind ? ' above-find' : ''}`} data-tour={tour}>
      <InfoTip label={label}>
        <ul className="graph-help-list">
          {tips.filter(Boolean).map((tip, index) => (
            <li key={index}>{tip}</li>
          ))}
        </ul>
      </InfoTip>
    </div>
  )
}
