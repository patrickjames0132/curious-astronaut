/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Opening a PDF once, on through leaving the Reader (`reader/pdf`'s openPdf).
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { beforeEach, expect, it, vi } from 'vitest'
import { isBusy } from '../../src/tools/busy'
import { openPdf } from '../../src/reader/pdf'

const pdf = vi.hoisted(() => ({
  getDocument: vi.fn(),
  destroy: vi.fn(),
  land: (() => {}) as () => void,
  fail: (() => {}) as (error: Error) => void,
}))
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: pdf.getDocument }))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))

const KEY = 'reader:1312.5602:pdf'

beforeEach(() => {
  pdf.destroy.mockClear()
  pdf.getDocument.mockReset().mockImplementation(() => ({
    destroy: pdf.destroy,
    promise: new Promise((resolve, reject) => {
      const page = { getViewport: () => ({ width: 612, height: 792 }) }
      pdf.land = () => resolve({ numPages: 2, getPage: async () => page })
      pdf.fail = reject
    }),
  }))
})

/** Wait until pdf.js has been asked. */
const asked = () => vi.waitFor(() => expect(pdf.getDocument).toHaveBeenCalled())

it('is busy until it opens, and closes when its last view leaves', async () => {
  const view = openPdf('/a', KEY)
  expect(isBusy('reader:1312.5602:')).toBe(true)
  await asked()
  pdf.land()
  expect((await view.opened).sizes).toEqual(Array(2).fill({ width: 612, height: 792 }))
  expect(isBusy('reader:')).toBe(false)
  expect(pdf.destroy).not.toHaveBeenCalled()
  view.release()
  view.release()
  expect(pdf.destroy).toHaveBeenCalledTimes(1)
})

it('carries on when the reader leaves, and coming back joins it', async () => {
  openPdf('/b', KEY).release()
  await asked()
  expect(pdf.destroy).not.toHaveBeenCalled()
  expect(isBusy('reader:')).toBe(true)
  const back = openPdf('/b', KEY)
  pdf.land()
  await back.opened
  expect(pdf.getDocument).toHaveBeenCalledTimes(1)
  expect(pdf.destroy).not.toHaveBeenCalled()
  back.release()
  expect(pdf.destroy).toHaveBeenCalledTimes(1)
})

it('closes one that opens after everyone left', async () => {
  const left = openPdf('/c', KEY)
  left.release()
  await asked()
  pdf.land()
  await left.opened
  await vi.waitFor(() => expect(pdf.destroy).toHaveBeenCalledTimes(1))
})

it('forgets a failure, so trying again asks afresh', async () => {
  const first = openPdf('/d', KEY)
  await asked()
  pdf.fail(new Error('no answer'))
  await expect(first.opened).rejects.toThrow('no answer')
  expect(isBusy('reader:')).toBe(false)
  const again = openPdf('/d', KEY)
  await vi.waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(2))
  pdf.land()
  await again.opened
})
