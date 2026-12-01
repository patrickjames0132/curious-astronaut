// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Where the astronaut is, for the floating chat to pop out of: measured while he is
 * on screen, remembered once he has left, and never read through his own pop-in transform.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, describe, expect, it } from 'vitest'
import { launcherBox, noteLauncherBox } from '../../src/assistant/launcherBox'

/**
 * Lay out a stand-in launcher on a stand-in canvas. jsdom does no layout, so
 * the offsets and the canvas's box are stubbed.
 *
 * @param place Where the canvas sits, and the launcher within it.
 * @param place.canvasLeft The canvas's left edge on screen.
 * @param place.canvasTop The canvas's top edge on screen.
 * @param place.offsetLeft The launcher's left offset in the canvas.
 * @param place.offsetTop The launcher's top offset in the canvas.
 * @returns The launcher's wrapper.
 */
function placeLauncher(place: {
  canvasLeft: number
  canvasTop: number
  offsetLeft: number
  offsetTop: number
}): HTMLElement {
  const canvas = document.createElement('div')
  canvas.getBoundingClientRect = () =>
    ({ left: place.canvasLeft, top: place.canvasTop, right: 0, bottom: 0 }) as DOMRect
  const wrap = document.createElement('div')
  wrap.className = 'assistant-launcher-wrap'
  // His own box, as a pop-in scale would skew it: never the one read.
  wrap.getBoundingClientRect = () => ({ left: -1, top: -1, width: 1, height: 1 }) as DOMRect
  const stub = (name: string, value: unknown) =>
    Object.defineProperty(wrap, name, { configurable: true, value })
  stub('offsetParent', canvas)
  stub('offsetLeft', place.offsetLeft)
  stub('offsetTop', place.offsetTop)
  stub('offsetWidth', 96)
  stub('offsetHeight', 96)
  canvas.append(wrap)
  document.body.append(canvas)
  return wrap
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('launcherBox', () => {
  it('measures him on screen from his canvas and offsets', () => {
    placeLauncher({ canvasLeft: 200, canvasTop: 50, offsetLeft: 700, offsetTop: 10 })
    expect(launcherBox()).toEqual({ left: 900, top: 60, width: 96, height: 96 })
  })

  it('remembers where he stood once he has gone', () => {
    const wrap = placeLauncher({ canvasLeft: 0, canvasTop: 0, offsetLeft: 40, offsetTop: 300 })
    noteLauncherBox(wrap)
    wrap.parentElement?.remove()
    expect(launcherBox()).toEqual({ left: 40, top: 300, width: 96, height: 96 })
  })

  it('keeps the last good note when he is noted unlaid-out', () => {
    const laidOut = placeLauncher({ canvasLeft: 0, canvasTop: 0, offsetLeft: 5, offsetTop: 6 })
    noteLauncherBox(laidOut)
    const hidden = document.createElement('div')
    noteLauncherBox(hidden)
    document.body.innerHTML = ''
    expect(launcherBox()).toEqual({ left: 5, top: 6, width: 96, height: 96 })
  })
})
