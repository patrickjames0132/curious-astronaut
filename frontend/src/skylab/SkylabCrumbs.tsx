/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where you are in Skylab, in its header (v9.21.0, Patrick): the Skylab
 * folder, the folders down to the open file, and the file, as one
 * breadcrumb. It replaced the root alone up here and each editor's own path
 * bar below, which said half of the same thing twice.
 *
 * - **The root is the Jupyter server** (v10.23.0: Skylab's files live
 *   there), named by its host.
 * - **Long paths shorten in the middle**: the folders give way first, the
 *   server and the file last, so where you are stays readable; the whole
 *   path is the tooltip.
 * - **⧉ copies the path as the server names it** (from its root, as
 *   JupyterLab and a kernel's code spell it; the server's address at the
 *   top), always there (`ui/CopyPathButton`, shared with the Skills modal).
 * - **A folder opens its page**, as clicking it in the tree does.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import CopyPathButton from '../ui/CopyPathButton'

/**
 * The breadcrumb.
 *
 * @param props Component props.
 * @param props.rootLabel The server as shown (`127.0.0.1:8888`).
 * @param props.rootPath The server's address, copied at the top.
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
  const full = at || rootPath || rootLabel
  return (
    <nav
      className="skylab-crumbs"
      aria-label="Where you are in Skylab"
      title={at ? `${rootLabel}: ${at}` : rootLabel}
    >
      <button
        type="button"
        className="skylab-crumb skylab-crumb-root"
        data-tour="skylab-root"
        onClick={() => onFolder('')}
        title={`${rootPath || rootLabel}: your notes and notebooks, on this Jupyter server (open them in JupyterLab there too). Settings → Skylab changes which.`}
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
