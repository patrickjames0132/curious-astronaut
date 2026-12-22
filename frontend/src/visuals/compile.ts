/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Turn the tutor's visual into a component (v9.107.0). The tutor writes a TSX
 * module in the free-form format; sucrase strips its types and compiles its
 * JSX and imports, and the module runs with a `require` that knows exactly
 * four names: react, d3, motion/react and house. It runs only inside the
 * sandboxed frame (`frame/`), never in the app: the code is the model's, and
 * the frame has no network, no same-origin access and no way out but
 * `postMessage`. A module that doesn't compile, throws, imports anything
 * else or exports no component comes back as a problem in words, which goes
 * to the tutor for repair.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import * as d3 from 'd3'
import * as motion from 'motion/react'
import { transform } from 'sucrase'
import * as house from './house'

/** What a visual can import, by name. */
export const MODULES: Readonly<Record<string, unknown>> = Object.freeze({
  react: React,
  'react/jsx-runtime': jsxRuntime,
  d3,
  'motion/react': motion,
  house,
})

/** The outcome: the visual's component, or what went wrong, in words. */
export type Compiled = { component: React.ComponentType } | { problem: string }

/**
 * An error's message.
 *
 * @param error What was thrown.
 * @returns Its message.
 */
function said(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Build a visual from its source.
 *
 * @param source A TSX module whose default export is the component.
 * @returns The component, or the problem.
 */
export function compileVisual(source: string): Compiled {
  let code: string
  try {
    code = transform(source, {
      transforms: ['typescript', 'jsx', 'imports'],
      jsxRuntime: 'automatic',
      production: true,
      filePath: 'visual.tsx',
    }).code
  } catch (error) {
    return { problem: `The code doesn’t compile: ${said(error)}` }
  }
  const module: { exports: Record<string, unknown> } = { exports: {} }
  const require = (name: string) => {
    if (!Object.hasOwn(MODULES, name))
      throw new Error(`“${name}” can’t be imported: only react, d3, motion/react and house exist.`)
    return MODULES[name]
  }
  try {
    // The sandbox is what makes this safe; see the module comment.
    // oxlint-disable-next-line no-new-func -- the tutor's visual is code, run sandboxed
    new Function('require', 'module', 'exports', code)(require, module, module.exports)
  } catch (error) {
    return { problem: `The code doesn’t run: ${said(error)}` }
  }
  const component = module.exports.default
  if (typeof component !== 'function')
    return { problem: 'The module must `export default` a component that takes no props.' }
  return { component: component as React.ComponentType }
}
