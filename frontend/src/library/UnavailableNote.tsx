/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Why the library can't take sources, and what to do about it: the Library
 * modal's note (v9.48.0), shown since v10.0.0 in the Add dialog.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { LibraryUnavailable } from '../api'

/**
 * Why the library can't take sources, and what to do about it (v9.48.0):
 * one sentence per cause, since "isn't available" alone left the reader to
 * guess. Until then it asked "Is the embedding model able to load?" whatever
 * the cause, and the usual one, an install without the `sources` extra,
 * isn't a model failing at all.
 *
 * @param props Component props.
 * @param props.reason Why, as `/api/sources` says (null: not known).
 * @param props.model The embedding model Settings name, when known.
 * @returns The message.
 */
export default function UnavailableNote({
  reason,
  model,
}: {
  reason: LibraryUnavailable | null
  model?: string
}) {
  switch (reason) {
    case 'extra':
      return (
        <>
          Your library needs the “sources” add-on, which this install doesn’t have. Add it with{' '}
          <code>pip install 'curious-astronaut[sources]'</code> (or{' '}
          <code>uv sync --extra sources</code> in a checkout), then restart the app.
        </>
      )
    case 'disabled':
      return (
        <>
          Semantic search is off (Settings → Library → Semantic search), so nothing new can be
          added. What’s already here is still searched, by exact words.
        </>
      )
    case 'vec':
      return (
        <>
          The vector index (sqlite-vec) didn’t load on this machine, so nothing can be added. The
          log, <code>data/curious-astronaut.log</code>, says why.
        </>
      )
    default:
      return (
        <>
          The embedding model
          {model ? (
            <>
              {' '}
              (<code>{model}</code>)
            </>
          ) : null}{' '}
          didn’t load, so nothing can be added or searched by meaning. Check its name in Settings →
          Library, and the log, <code>data/curious-astronaut.log</code>, for why.
        </>
      )
  }
}
