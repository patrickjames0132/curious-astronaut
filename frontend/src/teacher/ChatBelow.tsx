/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The bubble over the chat bar that leads back down to the end of the chat
 * (Patrick, 2026-12-31), there whenever the reader is further up: hopping
 * dots while Nova is answering, else a ↓. A question sent from up there
 * leaves the transcript where it is, so this is also what says Nova is on it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { usePresence } from '../ui/usePresence'
import HopDots from './HopDots'

/**
 * Render the bubble, while the reader is up from the end of the chat.
 *
 * @param open Whether the reader is further up than the end of the chat.
 * @param working Whether Nova is still answering: dots, else the arrow.
 * @param onDown Go down to the end of the chat.
 * @returns The bubble, or null.
 */
export default function ChatBelow({
  open,
  working,
  onDown,
}: {
  open: boolean
  working: boolean
  onDown: () => void
}) {
  const bubble = usePresence(open)
  if (!bubble.present) return null
  const label = working
    ? 'Nova is answering below. Go down to it'
    : 'Go down to the end of the chat'
  return (
    <div className="chat-below">
      <button
        type="button"
        className={`chat-below-btn${bubble.closing ? ' closing' : ''}`}
        onClick={onDown}
        onAnimationEnd={bubble.onAnimationEnd}
        title={label}
        aria-label={label}
      >
        {working ? (
          <HopDots />
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M8 3v10M3.5 8.5 8 13l4.5-4.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
    </div>
  )
}
