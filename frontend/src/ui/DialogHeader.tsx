/**
 * Copyright (c) 2026 Charles Patrick James
 *
 * Description:
 * The house dialog's header (v10.0.0): a tile with the dialog's mark, its
 * heading and what it acts on under it, and a round ✕. The Library's Add and
 * Re-chunk dialogs and the Skills modal wear it (Patrick: a plain title and
 * ✕ looked unfinished). The Library and Skills have Nova by the ✕, dressed
 * for the job (`art`). Its styles, with the dialog's buttons, fields and
 * drop zone, are `dialog.css`; `--dialog-ink` tints the tile.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState, type ReactNode } from 'react'
import './dialog.css'

/**
 * Render a dialog's header.
 *
 * @param props Component props.
 * @param props.icon The mark in the tile.
 * @param props.art A picture of Nova, by its URL, left of the ✕. It fades in
 *        when given and out when taken away.
 * @param props.title The heading.
 * @param props.subtitle What the dialog acts on, under the heading.
 * @param props.onClose Close the dialog (the ✕).
 * @returns The header.
 */
export default function DialogHeader({
  icon,
  art,
  title,
  subtitle,
  onClose,
}: {
  icon: ReactNode
  art?: string
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
}) {
  // The last picture given, kept so it can fade out once it's taken away.
  const [picture, setPicture] = useState(art)
  if (art && art !== picture) setPicture(art)
  return (
    <header className="dialog-head">
      <span className="dialog-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="dialog-titles">
        <h2>{title}</h2>
        {subtitle && <p title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p>}
      </div>
      {picture && <img className={`dialog-art${art ? '' : ' away'}`} src={picture} alt="" />}
      <button type="button" className="dialog-close" onClick={onClose} aria-label="Close">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </header>
  )
}
