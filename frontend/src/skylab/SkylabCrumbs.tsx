/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where you are in Skylab, in its header (v9.21.0, Patrick): the Skylab
 * folder, the folders down to the open file, and the file, as one
 * breadcrumb. It replaced the root alone up here and each editor's own path
 * bar below, which said half of the same thing twice.
 *
 * - **Long paths shorten in the middle**: the folders give way first, the
 *   Skylab folder and the file last, so where you are stays readable; the
 *   whole path on disk is the tooltip.
 * - **⧉ copies that path**, always there, for a terminal or another app.
 * - **A folder opens its page**, as clicking it in the tree does.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'

/** How long the copy button says Copied, in ms. */
export const COPIED_MS = 1500

/**
 * The path on disk of a place in Skylab.
 *
 * @param rootPath The Skylab folder on disk.
 * @param relative The place, workspace-relative ('' for the folder itself).
 * @returns The full path, in the folder's own separators.
 */
export function diskPath(rootPath: string, relative: string): string {
  if (!relative) return rootPath
  const separator = rootPath.includes('\\') && !rootPath.includes('/') ? '\\' : '/'
  return `${rootPath.replace(/[\\/]+$/, '')}${separator}${relative.split('/').join(separator)}`
}

/**
 * The breadcrumb.
 *
 * @param props Component props.
 * @param props.rootLabel The Skylab folder as shown (`~/Documents/Skylab`).
 * @param props.rootPath The Skylab folder on disk, for the tooltip and copy.
 * @param props.at Where you are: the open file, or the folder whose page is
 *   showing ('' for the top).
 * @param props.isFile Whether `at` is a file (its name shown without the
 *   extension, and not a link).
 * @param props.onFolder Open a folder's page ('' for the top).
 * @returns The breadcrumb.
 */
export default function SkylabCrumbs({
  rootLabel,
  rootPath,
  at,
  isFile,
  onFolder,
}: {
  rootLabel: string
  rootPath: string
  at: string
  isFile: boolean
  onFolder: (folder: string) => void
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  const parts = at ? at.split('/') : []
  const full = rootPath ? diskPath(rootPath, at) : rootLabel
  return (
    <nav className="skylab-crumbs" aria-label="Where you are in Skylab" title={full}>
      <button
        type="button"
        className="skylab-crumb skylab-crumb-root"
        data-tour="skylab-root"
        onClick={() => onFolder('')}
        title={`${rootPath || rootLabel}: your notes, as plain files you can open in Finder or any editor. Settings → Skylab changes where it is.`}
      >
        {rootLabel}
      </button>
      {parts.map((part, index) => {
        const last = index === parts.length - 1
        const here = parts.slice(0, index + 1).join('/')
        return (
          <span key={here} className={`skylab-crumb-step${last ? ' last' : ''}`}>
            <span className="skylab-crumb-sep" aria-hidden="true">
              ›
            </span>
            {last && isFile ? (
              <span className="skylab-crumb skylab-crumb-file" aria-current="page">
                {part.replace(/\.(md|ipynb)$/i, '')}
              </span>
            ) : (
              <button
                type="button"
                className="skylab-crumb"
                onClick={() => onFolder(here)}
                title={`Open ${part}`}
                aria-current={last ? 'page' : undefined}
              >
                {part}
              </button>
            )}
          </span>
        )
      })}
      <button
        type="button"
        className="skylab-crumb-copy"
        onClick={() => {
          void navigator.clipboard?.writeText(full).then(() => setCopied(true))
        }}
        title={copied ? 'Copied' : `Copy the path: ${full}`}
        aria-label={copied ? 'Copied' : 'Copy the path'}
      >
        {copied ? (
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path
              d="M3.5 8.5 6.5 11.5 12.5 4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <rect
              x="5.5"
              y="5.5"
              width="8"
              height="8.5"
              rx="1.6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
            />
            <path
              d="M10.5 5.5V3.6c0-.9-.7-1.6-1.6-1.6H4.1c-.9 0-1.6.7-1.6 1.6v5.3c0 .9.7 1.6 1.6 1.6h1.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
            />
          </svg>
        )}
      </button>
    </nav>
  )
}
