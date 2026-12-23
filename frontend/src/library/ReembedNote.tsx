/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The notice that the library was embedded with another model, with its
 * Re-embed button, progress and Cancel. It headed the Library modal; since
 * v10.0.0 it heads Settings → Library, beside the model setting that makes
 * it necessary, and the rail's Library section points there. Nothing shows
 * while the library is current.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useAppDispatch, useAppSelector } from '../store'
import { selectLibrary, selectLibraryEmbedding } from '../store/library'
import { reembed, stopReembed } from './work'
import './sources.css'
import '../ui/dialog.css'

/**
 * Render the re-embed notice, when the library needs it.
 *
 * @returns The notice, or null.
 */
export default function ReembedNote() {
  const dispatch = useAppDispatch()
  const { available, embedding, work } = useAppSelector(selectLibrary)
  const working = useAppSelector(selectLibraryEmbedding)
  if (!available || !embedding?.stale) return null
  const progress = work.reembedding
  return (
    <div className="sources-warn reembed-warn" data-tour="library-reembed">
      Your library was embedded with <b>{embedding.model}</b>, but Settings now use{' '}
      <b>{embedding.current}</b>. Until it's re-embedded, search there goes by keywords only, and
      nothing new can be added.
      <div className="reembed-row">
        <button
          type="button"
          className="btn-primary"
          disabled={working}
          onClick={() => void dispatch(reembed())}
          title="Embed every passage again with the new model. The passages themselves stay as they are."
        >
          Re-embed {embedding.passages.toLocaleString()} passages
        </button>
        {progress && (
          <span className="reembed-progress">
            <span className="spin" />{' '}
            {progress.pct === null ? 'starting…' : `${Math.round(progress.pct * 100)}%`}
            <span className="upload-bar">
              <span
                className="upload-bar-fill"
                style={{ width: `${Math.round((progress.pct ?? 0) * 100)}%` }}
              />
            </span>
            <button
              type="button"
              className="link-btn"
              title="Stop re-embedding. Nothing is written until every passage is done, so your library stays as it was."
              onClick={stopReembed}
            >
              Cancel
            </button>
          </span>
        )}
      </div>
      {work.reembedError && <div className="upload-err">{work.reembedError}</div>}
    </div>
  )
}
