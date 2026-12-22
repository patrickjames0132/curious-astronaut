/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the app and the sandboxed widget frame say to each other (v9.107.0),
 * by `postMessage` only. The app sends the widget's source and the theme;
 * the frame answers that it is ready, that the widget is shown or what is
 * wrong with it, and how tall it is. Every message carries `CHANNEL`, and the
 * app believes only messages from its own frame's window.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** Tags the kit's messages, so stray `postMessage` traffic is ignored. */
export const CHANNEL = 'ca-widget'

/** The frame's page, a second build entry (`visual.html`). */
export const FRAME_URL = '/visual.html'

/** App to frame. */
export type ToFrame =
  | { channel: typeof CHANNEL; type: 'render'; source: string; theme: string }
  | { channel: typeof CHANNEL; type: 'theme'; theme: string }

/** Frame to app. */
export type FromFrame =
  | { channel: typeof CHANNEL; type: 'ready' }
  | { channel: typeof CHANNEL; type: 'shown' }
  | { channel: typeof CHANNEL; type: 'problems'; problems: string[] }
  | { channel: typeof CHANNEL; type: 'height'; height: number }

/** A message as sent, its channel added by the sender: `Omit` over each
 *  member of the union, which plain `Omit` would collapse. */
export type Unchanneled<Message> = Message extends unknown ? Omit<Message, 'channel'> : never

/**
 * Whether a message is the kit's.
 *
 * @param data The message's data.
 * @returns True when it carries the channel.
 */
export function isKitMessage(data: unknown): data is { channel: string; type: string } {
  return !!data && typeof data === 'object' && (data as { channel?: unknown }).channel === CHANNEL
}
