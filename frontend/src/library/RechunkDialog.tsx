/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Re-chunk one source (v10.0.0: from its ⋮ in the rail; the Library
 * modal's form under its row before): `RechunkForm` in the library's dialog
 * frame, with the source's embedding progress while it runs. It closes on
 * success; a failure stays, with the server's message, to adjust and retry.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Source } from '../api'
import { useAppDispatch, useAppSelector } from '../store'
import { selectLibrary } from '../store/library'
import LibraryDialog from './LibraryDialog'
import RechunkForm from './RechunkForm'
import { rechunk } from './work'

/** What a source with no spec of its own, and no default known, starts from. */
const FALLBACK_SPEC = { strategy: 'fixed', unit: 'characters', size: 900, overlap: 150 } as const

/**
 * Render the Re-chunk dialog for a source.
 *
 * @param props Component props.
 * @param props.source The source, or null while closed.
 * @param props.onClose Close it.
 * @returns The dialog.
 */
export default function RechunkDialog({
  source,
  onClose,
}: {
  source: Source | null
  onClose: () => void
}) {
  const dispatch = useAppDispatch()
  const { defaultChunking, maxTokens, work } = useAppSelector(selectLibrary)
  const running = !!source && work.rechunking?.id === source.id
  const failure = source && work.rechunkError?.id === source.id ? work.rechunkError.message : null
  return (
    <LibraryDialog
      open={!!source}
      title="Re-chunk"
      subtitle={source?.title}
      icon="✂"
      label="Re-chunk a source"
      onClose={onClose}
    >
      {source && (
        <>
          <RechunkForm
            initial={source.chunking ?? defaultChunking ?? FALLBACK_SPEC}
            maxTokens={maxTokens}
            disabled={!!work.rechunking}
            onSubmit={(spec) => {
              void dispatch(rechunk({ id: source.id, spec }))
                .unwrap()
                .then((done) => {
                  if (done) onClose()
                })
            }}
            onCancel={onClose}
          />
          {running && (
            <div className="rechunk-progress">
              <span className="spin" />{' '}
              {work.rechunking?.pct != null
                ? `embedding ${Math.round(work.rechunking.pct * 100)}%`
                : 'reading…'}
              <div className="upload-bar">
                <div
                  className="upload-bar-fill"
                  style={{ width: `${Math.round((work.rechunking?.pct ?? 0) * 100)}%` }}
                />
              </div>
            </div>
          )}
          {failure && <div className="upload-err">{failure}</div>}
        </>
      )}
    </LibraryDialog>
  )
}
