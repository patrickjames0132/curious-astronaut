// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The rail's saved explorations (src/shell/useSessions): deleting or
 * renaming one also reads Sentinel's inbox afresh, whose findings are named
 * after, and go with, their exploration. The API is mocked; no server.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { WatchInbox } from '../../src/api'
import { useSessions } from '../../src/shell/useSessions'
import { forgetWatch } from '../../src/watch/useWatch'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetWatch()
})

it('reads the inbox afresh after a delete and a rename', async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValue([])
  vi.spyOn(api, 'deleteSession').mockResolvedValue(true)
  vi.spyOn(api, 'renameSession').mockResolvedValue(true)
  const inbox = vi.spyOn(api, 'fetchWatch').mockResolvedValue({} as WatchInbox)
  const { result } = renderHook(() => useSessions())
  await act(() => result.current.remove('exp'))
  await waitFor(() => expect(inbox).toHaveBeenCalledTimes(1))
  await act(() => result.current.rename('other', 'New name'))
  await waitFor(() => expect(inbox).toHaveBeenCalledTimes(2))
})
