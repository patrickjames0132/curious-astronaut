/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What's still open's and In the news's own button (Find news, then Look
 * again, as What's new's is named since v10.5.0; What's still open finds
 * by itself since v10.20.0, so it shows only its work and Look again), in
 * the window controls' row where What's new has Look again (Patrick,
 * 2026-12-22: one button there per tab, and no
 * bar over the tab's list). The tab owns its state, so it portals the
 * button into the slot the Frontier card keeps in that row; while the
 * work runs, the button's place says what's happening, with a spinner.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { createPortal } from 'react-dom'
import WorkingDots from '../ui/WorkingDots'
import '../ui/workingRing.css'

/**
 * The tab's button, or what it's doing, in the controls row.
 *
 * @param props Component props.
 * @param props.slot The row's slot (null before it mounts: nothing shows).
 * @param props.checking Whether the tab is still asking if an answer was
 *   kept: a placeholder holds the button's place, so it doesn't flash
 *   "Find …" before "Look again" (v10.5.0).
 * @param props.working What the work is doing now, or null when idle.
 * @param props.label The button's words.
 * @param props.title Its tooltip.
 * @param props.disabled Whether it can't be pressed (no model set up).
 * @param props.again Whether it searches anew (the answer is there).
 * @param props.onClick Press it.
 * @returns The portal, or null.
 */
export default function TabAction({
  slot,
  checking = false,
  working,
  label,
  title,
  disabled,
  again,
  onClick,
}: {
  slot: HTMLElement | null
  checking?: boolean
  working: string | null
  label: string
  title: string
  disabled: boolean
  again: boolean
  onClick: () => void
}) {
  if (!slot) return null
  return createPortal(
    checking && working === null ? (
      <span className="frontier-again frontier-checking" aria-hidden="true">
        <span className="skel frontier-checking-skel" />
      </span>
    ) : working !== null ? (
      <span
        className="frontier-again frontier-working working-ring"
        aria-live="polite"
        title={working}
      >
        <span className="spin" />
        <span className="frontier-again-label">
          {working}
          <WorkingDots />
        </span>
      </span>
    ) : (
      <button
        type="button"
        className={`frontier-again${again ? '' : ' first'}`}
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
        title={title}
      >
        {again ? (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77M2.5 2.25v2.5H5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="4.25" stroke="currentColor" strokeWidth="1.6" />
            <path
              d="M10.2 10.2L13.5 13.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        )}
        <span className="frontier-again-label">{label}</span>
      </button>
    ),
    slot,
  )
}
