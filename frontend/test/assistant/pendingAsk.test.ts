/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A question waiting for its view (`assistant/pendingAsk`): taken once, by
 * its own chat and view only. A Skylab tag names a file, so Skylab's
 * hand-off (2026-12-27) waits for that file, not any of Skylab's.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { describe, expect, it } from 'vitest'
import { askOnArrival, takeArrival } from '../../src/assistant/pendingAsk'
import { skylabTag } from '../../src/store/chats'

describe('pendingAsk', () => {
  it('is taken once, by its chat and its view', () => {
    const tag = { threadId: 'dqn', title: 'DQN', tool: 'graph' as const }
    askOnArrival('chat-1', tag, 'Lecture me')
    expect(takeArrival('chat-2', tag)).toBeNull()
    expect(takeArrival('chat-1', { ...tag, tool: 'reader' })).toBeNull()
    expect(takeArrival('chat-1', tag)).toBe('Lecture me')
    expect(takeArrival('chat-1', tag)).toBeNull()
  })

  it('waits in Skylab for its own file', () => {
    askOnArrival('chat-1', skylabTag('Deep RL/DQN/dqn.ipynb'), 'Implement the loss')
    expect(takeArrival('chat-1', skylabTag('Deep RL/DQN/notes.md'))).toBeNull()
    expect(takeArrival('chat-1', skylabTag('Deep RL/DQN/dqn.ipynb'))).toBe('Implement the loss')
  })
})
