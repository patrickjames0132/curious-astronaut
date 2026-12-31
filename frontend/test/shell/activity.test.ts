// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: What a paper's or source's thread is doing, from the busy keys (`shell/activity`).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { configureStore } from '@reduxjs/toolkit'
import { act, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { expect, it } from 'vitest'
import { activities, chatWorking, toolActivity, useActivity } from '../../src/shell/activity'
import explorations from '../../src/store/explorations'
import library from '../../src/store/library'
import workspace from '../../src/store/workspace'
import { markBusy } from '../../src/tools/busy'
import type { ThreadRecord } from '../../src/store/explorations'
import type { Conversation } from '../../src/store/transcript'

const PAPER = {
  id: 't1',
  title: 'A paper',
  identity: 'paper:p1',
  paper: { id: 'p1', arxiv_id: '1312.5602' },
  data: { chat: [] },
} as unknown as ThreadRecord

it('names one tool per card, whatever kind of work it is', () => {
  const named = (...keys: string[]) => toolActivity(PAPER, keys)
  expect(named('knowledge:t1:node3', 'knowledge:t1:visual:node3')).toEqual(['knowledge'])
  expect(named('frontier:p1:briefing:x')).toEqual(['frontier'])
  expect(named('reviews:p1:briefing')).toEqual(['reviews'])
  expect(named('reader:1312.5602:pdf')).toEqual(['reader'])
})

it('ignores another thread’s or paper’s work, and Skylab’s', () => {
  const others = [
    'knowledge:t2:n',
    'frontier:p2:',
    'reviews:p10:',
    'reader:1312.56021:',
    'skylab:a',
  ]
  expect(toolActivity(PAPER, others)).toEqual([])
})

it('goes through them once each, in a fixed order, in the cards’ colours', () => {
  expect(
    activities(['reader', 'reviews', 'reader', 'graph', 'knowledge', 'frontier']).map((each) => [
      each.word,
      each.ink,
    ]),
  ).toEqual([
    ['Building', '--accent'],
    ['Teaching', '--seed-ref'],
    ['Reading', '--reader-ink'],
    ['Reviewing', '--criticisms-ink'],
    ['Looking', '--frontier-ink'],
  ])
})

it('counts a chat as working while it answers, or a visual in it draws', () => {
  const chat = (running: string[]) =>
    ({ running, chat: [{ visuals: [{ id: 'v1' }] }] }) as unknown as Conversation
  expect(chatWorking(undefined, [])).toBe(false)
  expect(chatWorking(chat([]), [])).toBe(false)
  expect(chatWorking(chat(['answer']), [])).toBe(true)
  expect(chatWorking(chat([]), ['chat-visual:v1'])).toBe(true)
  expect(chatWorking(chat([]), ['chat-visual:v2'])).toBe(false)
})

it('says a paper’s graph is building while another thread is on screen', () => {
  const store = configureStore({ reducer: { explorations, library, workspace } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children })
  const { result } = renderHook(() => useActivity(), { wrapper })
  const words = () => result.current([PAPER]).map((each) => each.word)
  expect(words()).toEqual([])
  let release = () => {}
  act(() => {
    release = markBusy('graph:t1:request')
  })
  expect(words()).toEqual(['Building'])
  act(() => release())
  expect(words()).toEqual([])
})
