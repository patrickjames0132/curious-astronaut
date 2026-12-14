/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The masked API-key input, shared by the settings modal and the first-run
 * setup (v9.45.0, when it moved out of SettingsModal to serve both).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import './settings.css'

/**
 * An API-key input, masked like a password (Patrick, v8.16.0) so a key isn't
 * on show during a screenshare, with an eye button inside its right edge to
 * reveal it, say to check a paste. It only hides the key on screen: the draft
 * and `config.json` hold the plain value. `new-password` keeps browsers from
 * autofilling a saved login into it or offering to save the key as one.
 *
 * @param props The input's value and change handler.
 * @param props.value The key.
 * @param props.onChange Called with the edited key.
 * @returns The field and its reveal button.
 */
export default function SecretInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [shown, setShown] = useState(false)
  return (
    <span className="settings-secret settings-wide">
      <input
        type={shown ? 'text' : 'password'}
        autoComplete="new-password"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="settings-secret-eye"
        onClick={() => setShown((prev) => !prev)}
        title={shown ? 'Hide the key' : 'Show the key'}
        aria-label={shown ? 'Hide the key' : 'Show the key'}
        aria-pressed={shown}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.3" />
          {shown && (
            <path
              d="M2.5 13.5 13.5 2.5"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          )}
        </svg>
      </button>
    </span>
  )
}
