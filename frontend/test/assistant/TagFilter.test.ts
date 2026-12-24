/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Each chat's filter, kept by chat id across the view's remounts.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { expect, it } from 'vitest'
import { chatFilter, chatFilterSet } from '../../src/assistant/TagFilter'

it('keeps each chat’s filter apart, All forgetting it', () => {
  chatFilterSet('chat-a', 'paper:reader')
  chatFilterSet('chat-b', 'general')
  expect(chatFilter('chat-a')).toBe('paper:reader')
  expect(chatFilter('chat-b')).toBe('general')
  chatFilterSet('chat-a', null)
  expect(chatFilter('chat-a')).toBeNull()
  expect(chatFilter('never-filtered')).toBeNull()
})
