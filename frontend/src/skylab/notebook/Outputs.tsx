/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A code cell's outputs: printed text, values, plots, tables and errors.
 * From a display's MIME bundle the richest kind Skylab can show safely wins
 * (`MIME_ORDER`).
 *
 * **HTML never runs in the app.** A notebook someone sends you can carry a
 * script in its saved outputs, so HTML (a pandas table, say) renders in a
 * sandboxed frame with scripts **off** (`sandbox="allow-same-origin"`, no
 * `allow-scripts`): it can't run code, submit forms or navigate anything.
 * Under an error, **Fix with Nova** (v9.21.0) asks Nova why the cell failed.
 * Same-origin, with scripts off, is only what lets the cell measure the frame
 * to fit its height. Images go through `<img>` (an SVG there can't run a
 * script either), Markdown through the chat's renderer, and everything else
 * as text.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import type { NotebookOutput } from '../../api'
import { prepareMath } from '../../notation/prepareMath'
import { parseAnsi } from './ansi'
import { textOf } from './model'

/** Which of a display's MIME types to show, best first. */
export const MIME_ORDER = [
  'text/html',
  'image/png',
  'image/jpeg',
  // Animations (v9.21.0): a trained agent's rollout, written as a GIF by
  // IPython's Image, showed as its text fallback (Patrick's CartPole).
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'text/markdown',
  'text/latex',
  'application/json',
  'text/plain',
]

/** Styles for an HTML output's frame, so a table reads in the app's theme. */
const FRAME_STYLE = `<style>
html,body{margin:0;padding:0;background:transparent;color:#c9d2de;font:13px/1.45 system-ui,sans-serif}
@media (prefers-color-scheme: light){html,body{color:#2c3747}}
table{border-collapse:collapse}th,td{padding:4px 10px;border-bottom:1px solid rgba(127,127,127,.25);text-align:right}
th{font-weight:600}tbody tr:nth-child(odd){background:rgba(127,127,127,.06)}
</style>`

/**
 * Text with ANSI colours, as a traceback prints it.
 *
 * @param props Component props.
 * @param props.text The text, escape codes and all.
 * @param props.className The `<pre>`'s class.
 * @returns The coloured text.
 */
function AnsiText({ text, className }: { text: string; className: string }) {
  return (
    <pre className={className}>
      {parseAnsi(text).map((run, index) => (
        <span
          key={index}
          className={
            `${run.colour ? `ansi-${run.colour}` : ''}${run.bold ? ' ansi-bold' : ''}`.trim() ||
            undefined
          }
        >
          {run.text}
        </span>
      ))}
    </pre>
  )
}

/**
 * An HTML output, in a sandboxed frame that can't run scripts, sized to fit.
 *
 * @param props Component props.
 * @param props.html The HTML.
 * @returns The frame.
 */
function SandboxedHtml({ html }: { html: string }) {
  const [height, setHeight] = useState(40)
  return (
    <iframe
      className="nb-html"
      title="Cell output"
      sandbox="allow-same-origin"
      srcDoc={`<!doctype html><html><head><meta charset="utf-8">${FRAME_STYLE}</head><body>${html}</body></html>`}
      style={{ height }}
      onLoad={(event) => {
        const body = event.currentTarget.contentDocument?.body
        if (body) setHeight(Math.min(Math.max(body.scrollHeight + 4, 24), 2000))
      }}
    />
  )
}

/**
 * A display's best MIME type, rendered.
 *
 * @param props Component props.
 * @param props.data The MIME bundle.
 * @returns The rendering.
 */
function MimeBundle({ data }: { data: Record<string, unknown> }) {
  const mime = MIME_ORDER.find((kind) => kind in data)
  if (!mime) return null
  const value = data[mime]
  switch (mime) {
    case 'text/html':
      return <SandboxedHtml html={textOf(value)} />
    case 'image/png':
    case 'image/jpeg':
    case 'image/gif':
    case 'image/webp':
      return (
        <img
          className="nb-image"
          alt="Cell output"
          src={`data:${mime};base64,${textOf(value).trim()}`}
        />
      )
    case 'image/svg+xml':
      return (
        <img
          className="nb-image"
          alt="Cell output"
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(textOf(value))}`}
        />
      )
    case 'text/markdown':
    case 'text/latex':
      return (
        <div className="nb-markdown md">
          <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
            {prepareMath(textOf(value))}
          </ReactMarkdown>
        </div>
      )
    case 'application/json':
      return <pre className="nb-text">{JSON.stringify(value, null, 2)}</pre>
    default:
      return <AnsiText className="nb-text" text={textOf(value)} />
  }
}

/**
 * A code cell's outputs.
 *
 * @param props Component props.
 * @param props.outputs The outputs, in `.ipynb` form.
 * @returns The rendered outputs, or nothing when there are none.
 */
export default function Outputs({
  outputs,
  onFix,
}: {
  outputs: NotebookOutput[]
  /** Ask Nova why it failed (v9.21.0): offered under an error. */
  onFix?: (error: { ename: string; evalue: string }) => void
}) {
  if (outputs.length === 0) return null
  return (
    <div className="nb-outputs">
      {outputs.map((output, index) => {
        if (output.output_type === 'stream')
          return (
            <AnsiText
              key={index}
              className={`nb-text nb-stream${output.name === 'stderr' ? ' nb-stderr' : ''}`}
              text={textOf(output.text)}
            />
          )
        if (output.output_type === 'error')
          return (
            <div key={index} className="nb-error-block">
              <AnsiText
                className="nb-text nb-error"
                text={
                  output.traceback.length > 0
                    ? output.traceback.join('\n')
                    : `${output.ename}: ${output.evalue}`
                }
              />
              {onFix && (
                <button
                  type="button"
                  className="nb-fix"
                  onClick={() => onFix({ ename: output.ename, evalue: output.evalue })}
                  title="Ask Nova why this cell failed and how to fix it, with the paper beside it"
                >
                  Fix with Nova
                </button>
              )}
            </div>
          )
        return (
          <div key={index} className="nb-display">
            <MimeBundle data={output.data as Record<string, unknown>} />
          </div>
        )
      })}
    </div>
  )
}
