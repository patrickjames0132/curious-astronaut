/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * `fetch` that says why it failed (v10.2.0). When the connection to the
 * server drops before it answers, the browser's whole account is "Failed to
 * fetch" (Chrome) or "NetworkError when attempting to fetch resource"
 * (Firefox), which tells the reader nothing. Every client in `api/` calls
 * `request` instead, which puts that into words; a stop the reader asked
 * for stays an abort. `noReason` is the wording for an error answer that
 * carries no `error` of its own.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** What a dropped connection means, said to the reader. */
export const DROPPED =
  'The connection to the server dropped before it answered, usually because the server restarted or stopped. Try again once it is running.'

/**
 * Whether an error is the reader's own stop rather than a failure.
 *
 * @param error What was thrown.
 * @param signal The request's signal, if it had one.
 * @returns True for an abort.
 */
export function isAbort(error: unknown, signal?: AbortSignal | null): boolean {
  return !!signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')
}

/**
 * `fetch`, with a dropped connection said in words.
 *
 * @param input What to fetch.
 * @param init The request's options.
 * @returns The response, whatever its status.
 * @throws `DROPPED` when the server never answered; the abort itself on a stop.
 */
export async function request(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (error) {
    if (isAbort(error, init?.signal)) throw error
    throw new Error(DROPPED)
  }
}

/**
 * The wording for a failed answer that gave no reason of its own.
 *
 * @param status Its HTTP status.
 * @returns The sentence.
 */
export function noReason(status: number): string {
  return `The server failed without saying why (HTTP ${status}); its log, data/curious-astronaut.log, has the details.`
}
