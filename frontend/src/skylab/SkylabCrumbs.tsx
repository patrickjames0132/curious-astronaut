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
 * - **⧉ copies that path**, always there, for a terminal or another app
 *   (`ui/CopyPathButton`, shared with the Skills modal).
 * - **A folder opens its page**, as clicking it in the tree does.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import CopyPathButton from '../ui/CopyPathButton'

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
 * @param props.rootLabel The Skylab folder as shown (`~/skylab`).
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
      <CopyPathButton path={full} className="skylab-crumb-copy" />
    </nav>
  )
}
