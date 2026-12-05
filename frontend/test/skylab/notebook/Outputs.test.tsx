// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: A cell's outputs — text, the best of a MIME bundle, images, coloured errors, and HTML
 *   in a frame where scripts can't run, and an embedded video in a player of the app's own.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import Outputs, { embeddedVideo } from '../../../src/skylab/notebook/Outputs'

afterEach(cleanup)

it('shows nothing for no outputs', () => {
  const { container } = render(<Outputs outputs={[]} />)
  expect(container.innerHTML).toBe('')
})

it('prints streams, stderr apart', () => {
  const { container } = render(
    <Outputs
      outputs={[
        { output_type: 'stream', name: 'stdout', text: ['hello\n', 'world\n'] },
        { output_type: 'stream', name: 'stderr', text: 'careful' },
      ]}
    />,
  )
  const blocks = container.querySelectorAll('pre')
  expect(blocks[0].textContent).toBe('hello\nworld\n')
  expect(blocks[1].className).toContain('nb-stderr')
})

it('renders HTML in a sandboxed frame where scripts cannot run', () => {
  const { container } = render(
    <Outputs
      outputs={[
        {
          output_type: 'display_data',
          data: {
            'text/html': '<table><tr><td>1</td></tr></table><script>parent.x=1</script>',
            'text/plain': 'df',
          },
        },
      ]}
    />,
  )
  const frame = container.querySelector('iframe')!
  expect(frame.getAttribute('sandbox')).toBe('allow-same-origin')
  expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts')
  expect(frame.getAttribute('srcdoc')).toContain('<table>')
  // Nothing of the HTML lands in the app's own document.
  expect(container.querySelector('table')).toBeNull()
  expect(container.querySelector('script')).toBeNull()
})

it('shows a plot as an image, the best kind in the bundle winning', () => {
  const { container } = render(
    <Outputs
      outputs={[
        {
          output_type: 'display_data',
          data: { 'image/png': 'iVBORw0KGgo=\n', 'text/plain': '<Figure>' },
        },
      ]}
    />,
  )
  const image = container.querySelector('img')!
  expect(image.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=')
  expect(container.textContent).not.toContain('<Figure>')
})

it('shows an SVG through an image, never inline', () => {
  const { container } = render(
    <Outputs
      outputs={[
        { output_type: 'display_data', data: { 'image/svg+xml': '<svg onload="alert(1)"/>' } },
      ]}
    />,
  )
  expect(container.querySelector('svg')).toBeNull()
  expect(container.querySelector('img')!.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
})

it('colours an error’s traceback', () => {
  const { container } = render(
    <Outputs
      outputs={[
        {
          output_type: 'error',
          ename: 'ZeroDivisionError',
          evalue: 'division by zero',
          traceback: ['\u001b[0;31mZeroDivisionError\u001b[0m: division by zero'],
        },
      ]}
    />,
  )
  const red = container.querySelector('.ansi-red')!
  expect(red.textContent).toBe('ZeroDivisionError')
  expect(container.querySelector('.nb-error')!.textContent).toBe(
    'ZeroDivisionError: division by zero',
  )
})

it('plays an animation (a GIF, as IPython writes a rollout), not its text fallback', () => {
  const { container } = render(
    <Outputs
      outputs={[
        {
          output_type: 'display_data',
          data: {
            'image/gif': 'R0lGODlhAQABAAAAACw=\n',
            'text/plain': '<IPython.core.display.Image object>',
          },
        },
      ]}
    />,
  )
  const image = container.querySelector('img')!
  expect(image.getAttribute('src')).toBe('data:image/gif;base64,R0lGODlhAQABAAAAACw=')
  expect(container.textContent).not.toContain('<IPython.core.display.Image object>')
})

/** IPython's `Video(..., embed=True)`, as it writes it. */
const VIDEO_HTML =
  '<video controls  >\n <source src="data:video/mp4;base64,AAAA\nAAAA" type="video/mp4">\n' +
  ' Your browser does not support the video tag.\n </video>'

it('plays an embedded video in a player of its own, not a frame that measured it too early', () => {
  const { container } = render(
    <Outputs
      outputs={[
        {
          output_type: 'display_data',
          data: { 'text/html': VIDEO_HTML, 'text/plain': '<IPython.core.display.Video object>' },
        },
      ]}
    />,
  )
  expect(container.querySelector('iframe')).toBeNull()
  const video = container.querySelector('video')!
  expect(video.hasAttribute('controls')).toBe(true)
  const source = video.querySelector('source')!
  expect(source.getAttribute('src')).toBe('data:video/mp4;base64,AAAAAAAA')
  expect(source.getAttribute('type')).toBe('video/mp4')
})

it('lifts out only a lone video carried in the notebook itself', () => {
  expect(embeddedVideo(VIDEO_HTML)).toEqual([
    { src: 'data:video/mp4;base64,AAAA\nAAAA', type: 'video/mp4' },
  ])
  // A file beside the notebook, or the web: not carried in it, so not lifted out.
  expect(embeddedVideo('<video src="clip.mp4" controls></video>')).toBeNull()
  expect(embeddedVideo('<video src="https://example.com/a.mp4"></video>')).toBeNull()
  // More than a video (a script beside it) stays in the sandboxed frame.
  expect(embeddedVideo(`${VIDEO_HTML}<script>alert(1)</script>`)).toBeNull()
  expect(embeddedVideo('<table><tr><td>1</td></tr></table>')).toBeNull()
})
