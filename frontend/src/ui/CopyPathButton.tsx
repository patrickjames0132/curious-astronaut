/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * ⧉ Copy a path to the clipboard, for a terminal or another app: two
 * overlapping sheets that turn into a tick for a moment once copied. Born in
 * Skylab's breadcrumb (v9.21.0); shared since the Skills modal's folder line
 * wanted the same button. Unstyled but for its glyph's size; each caller
 * styles it through `className` to sit in its own bar.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import './copyPath.css'

/** How long the button says Copied, in ms. */
export const COPIED_MS = 1500

/**
 * The copy button.
 *
 * @param props Component props.
 * @param props.path The path to copy, also named in the tooltip.
 * @param props.className The caller's class for the button.
 * @returns The button.
 */
export default function CopyPathButton({ path, className }: { path: string; className: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      className={`copy-path-btn ${className}`}
      onClick={() => {
        void navigator.clipboard?.writeText(path).then(() => setCopied(true))
      }}
      title={copied ? 'Copied' : `Copy the path: ${path}`}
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
  )
}
