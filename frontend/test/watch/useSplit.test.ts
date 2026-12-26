// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The inbox's dragged line (src/watch/useSplit): held to both sides' floors
 * (no side hides the other), the grid's columns, and the keys.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { act, renderHook } from '@testing-library/react'
import type { KeyboardEvent } from 'react'
import { afterEach, expect, it } from 'vitest'
import {
  columns,
  LIST_MIN,
  READING_MIN,
  SPLIT_DEFAULT,
  SPLIT_KEY,
  splitAt,
  useSplit,
} from '../../src/watch/useSplit'

afterEach(() => localStorage.clear())

it('holds the line to both floors, however far it is dragged', () => {
  expect(splitAt(10, 1000)).toBe(LIST_MIN)
  expect(splitAt(400, 1000)).toBe(400)
  expect(splitAt(990, 1000)).toBe(1000 - READING_MIN)
  // The grid keeps the floors too, should the window narrow.
  expect(columns(400)).toBe(
    `clamp(${LIST_MIN}px, 400px, calc(100% - ${READING_MIN + 9}px)) 9px minmax(0, 1fr)`,
  )
})

it('moves on the keys, to either floor, resets and remembers', () => {
  const panel = { current: document.createElement('div') }
  panel.current.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
  const { result } = renderHook(() => useSplit(panel))
  expect(result.current.split).toBe(SPLIT_DEFAULT)
  const press = (key: string) =>
    act(() =>
      result.current.handle.onKeyDown({ key, preventDefault() {} } as unknown as KeyboardEvent),
    )
  press('ArrowRight')
  expect(result.current.split).toBe(SPLIT_DEFAULT + 24)
  press('Home')
  expect(result.current.split).toBe(LIST_MIN)
  press('ArrowLeft')
  expect(result.current.split).toBe(LIST_MIN)
  press('End')
  expect(result.current.split).toBe(1000 - READING_MIN)
  expect(localStorage.getItem(SPLIT_KEY)).toBe(String(1000 - READING_MIN))
  act(() => result.current.handle.onDoubleClick())
  expect(result.current.split).toBe(SPLIT_DEFAULT)
})
