/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Frontier card's shimmering stand-ins (v10.5.0, Patrick: the card's
 * parts on screen, filling in, rather than a blank page with a spinner):
 * lines still to come, and a tab's list still to come, its bar and three
 * cards' frames, for What's still open and In the news. The card's own
 * loading uses them, and so do the two tabs while Find (or Look again)
 * runs, as Look again's loading does. The shimmer is `ui/skeleton.css`'s.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import '../ui/skeleton.css'

/**
 * Lines of text still to come, shimmering.
 *
 * @param props Component props.
 * @param props.widths Each line's width, in percent.
 * @returns The lines.
 */
export function SkelLines({ widths }: { widths: number[] }) {
  return (
    <>
      {widths.map((width, index) => (
        <span key={index} className="skel skel-text" style={{ width: `${width}%` }} />
      ))}
    </>
  )
}

/**
 * A tab's bar still to come: the range line's place, shimmering.
 *
 * @returns The bar.
 */
function SkelBar() {
  return (
    <div className="frontier-open-bar">
      <p className="frontier-range-line">
        <span className="skel frontier-range-skel" />
      </p>
    </div>
  )
}

/**
 * What's still open's list still to come: its bar and three questions'
 * frames (headline, count, summary, then quotes).
 *
 * @returns The list.
 */
export function QuestionSkeletons() {
  return (
    <div className="frontier-list-skel" aria-hidden="true">
      <SkelBar />
      <ol className="frontier-questions">
        {[0, 1, 2].map((index) => (
          <li key={index} className="frontier-question frontier-question-skel">
            <SkelLines widths={[62, 30, 96, 84]} />
            <SkelLines widths={[100, 90, 54]} />
          </li>
        ))}
      </ol>
    </div>
  )
}

/**
 * In the news's list still to come: its bar and three items' frames (date
 * and source, title, note), as `News` lays them out.
 *
 * @returns The list.
 */
export function NewsSkeletons() {
  return (
    <div className="frontier-list-skel" aria-hidden="true">
      <SkelBar />
      <ol className="frontier-news-list">
        {[72, 58, 66].map((titleWidth) => (
          <li key={titleWidth} className="frontier-news-item frontier-news-skel">
            <SkelLines widths={[28, titleWidth, 94, 70]} />
          </li>
        ))}
      </ol>
    </div>
  )
}
