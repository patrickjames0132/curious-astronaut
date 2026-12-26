/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Skylab's Jupyter server row (v10.18.0, the Lab's stage 7): the address and
 * token of a server notebooks run on instead of this device, and a Check
 * button that asks the server, with what's typed, before anything is saved.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import { checkKernelServer, type KernelServerCheck } from '../api'
import SecretInput from './SecretInput'
import './settings.css'

/** Where a check stands: not asked, asking, or the server's answer. */
type Checked =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'ok'; found: KernelServerCheck }
  | { state: 'failed'; error: string }

/**
 * The server's address and token, each with its name above it, then the
 * note, then Check, under both (Patrick's layout). An empty address is the
 * default, this device, which the note says, so there is no on/off
 * switch to set as well. The token is optional: a server run without one
 * gets no `Authorization` header. The token is masked like an API key,
 * because it is remote code execution on that machine. Editing either
 * forgets the last check, which was about the old values.
 *
 * @param props The saved server and its change handler.
 * @param props.value The address and token.
 * @param props.onChange Called with the edited address and token.
 * @returns The two fields, the Check button and what the check found.
 */
export default function KernelServerInput({
  value,
  onChange,
}: {
  value: { url: string; token: string }
  onChange: (value: { url: string; token: string }) => void
}) {
  const [checked, setChecked] = useState<Checked>({ state: 'idle' })
  const edit = (next: { url: string; token: string }) => {
    setChecked({ state: 'idle' })
    onChange(next)
  }
  const check = async () => {
    setChecked({ state: 'checking' })
    try {
      setChecked({ state: 'ok', found: await checkKernelServer(value.url, value.token) })
    } catch (error) {
      setChecked({ state: 'failed', error: error instanceof Error ? error.message : String(error) })
    }
  }
  const empty = !value.url.trim()
  return (
    <div className="settings-kernel-server">
      <label className="settings-kernel-field">
        <span>Server address</span>
        <input
          type="text"
          className="settings-wide"
          value={value.url}
          spellCheck={false}
          placeholder="http://127.0.0.1:8888"
          onChange={(event) => edit({ ...value, url: event.target.value })}
        />
      </label>
      <label className="settings-kernel-field">
        <span>Token (optional)</span>
        <SecretInput value={value.token} onChange={(token) => edit({ ...value, token })} />
      </label>
      {checked.state === 'idle' && (
        <p className="settings-kernel-note">
          {empty
            ? 'With no address, notebooks run on this device.'
            : 'Notebooks opened next run on this server. Empty the address to run them on this device.'}
        </p>
      )}
      {checked.state === 'checking' && <p className="settings-kernel-note">Asking the server…</p>}
      {checked.state === 'ok' && (
        <p className="settings-kernel-note ok" role="status">
          Connected to {checked.found.host}: notebooks will run there ({checked.found.kernel}).
        </p>
      )}
      {checked.state === 'failed' && (
        <p className="settings-kernel-note failed" role="alert">
          {checked.error}
        </p>
      )}
      {checked.state === 'ok' && checked.found.warning && (
        <p className="settings-kernel-note failed" role="note">
          {checked.found.warning}
        </p>
      )}
      <button
        type="button"
        className="settings-filepick settings-kernel-check"
        disabled={empty || checked.state === 'checking'}
        title="Ask the server, with the address and token typed here, before saving them"
        onClick={() => void check()}
      >
        Check
      </button>
    </div>
  )
}
