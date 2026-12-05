/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: An arrow rising out of a tray, the upload icon: the Reader's
 * Upload PDF (v9.27.0).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** Render the upload icon; the containing button provides its accessible name.
 * @returns The decorative icon.
 */
export default function UploadGlyph() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 15V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </svg>
  )
}
