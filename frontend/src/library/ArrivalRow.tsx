/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * One file or page on its way into the library (v10.0.0, a row in the
 * rail's Library then; the Library modal's since v10.7.0): its name, its
 * embedding progress and a ✕ to cancel it, then ✓ added or its failure.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useAppDispatch } from '../store'
import { arrivalDropped, type LibraryArrival } from '../store/library'
import { cancelArrival } from './work'

/**
 * One file or page on its way in: its name, its progress and ✕, or its
 * failure.
 *
 * @param props Component props.
 * @param props.arrival The file or page.
 * @returns The row.
 */
export default function ArrivalRow({ arrival }: { arrival: LibraryArrival }) {
  const dispatch = useAppDispatch()
  const ingesting = arrival.status === 'ingesting'
  return (
    <div className={`library-arrival ${arrival.status}`} role="status">
      <div className="rail-item library-arrival-row">
        <span className="rail-glyph" aria-hidden="true">
          {arrival.kind === 'url' ? '🔗' : '📄'}
        </span>
        <span className="rail-label" title={arrival.name}>
          {arrival.name}
        </span>
        <span className="library-arrival-status">
          {ingesting && arrival.cancelling
            ? 'cancelling…'
            : ingesting
              ? arrival.pct != null
                ? `${Math.round(arrival.pct * 100)}%`
                : 'reading…'
              : arrival.status === 'done'
                ? '✓ added'
                : 'failed'}
        </span>
        {ingesting && !arrival.cancelling && (
          <button
            type="button"
            className="rail-more"
            aria-label={`Cancel ${arrival.name}`}
            title="Cancel. Nothing is saved until every passage is embedded, so a cancelled one leaves nothing behind."
            onClick={() => dispatch(cancelArrival(arrival.id))}
          >
            ✕
          </button>
        )}
        {!ingesting && (
          <button
            type="button"
            className="rail-more"
            aria-label={`Dismiss ${arrival.name}`}
            title="Dismiss"
            onClick={() => dispatch(arrivalDropped(arrival.id))}
          >
            ✕
          </button>
        )}
      </div>
      {ingesting && (
        <div className="upload-bar">
          <div
            className="upload-bar-fill"
            style={{ width: `${Math.round((arrival.pct ?? 0) * 100)}%` }}
          />
        </div>
      )}
      {arrival.error && <div className="upload-err">{arrival.error}</div>}
      {arrival.note && <div className="upload-note">{arrival.note}</div>}
    </div>
  )
}
