// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Building a tutor-written visual from its source (v9.107.0); and the hand-written
 * examples, which are the tutor's worked examples, compiled from their files as the sandbox
 * compiles them, drawn, every Try this pressed, and held to the sandbox's checks, so the prompt
 * never teaches a visual the sandbox would refuse.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { compileVisual } from '../../src/visuals/compile'
import { audit } from '../../src/visuals/frame/audit'

afterEach(cleanup)

/** The examples' folder (the suite runs from frontend/). */
const EXAMPLES = join(process.cwd(), 'src/visuals/examples')

describe('compileVisual', () => {
  it.each(['MarkovDecision.tsx', 'Convolution.tsx'])(
    'builds the example %s, which passes the checks before and after every Try this',
    (name) => {
      const built = compileVisual(readFileSync(join(EXAMPLES, name), 'utf8'))
      if (!('component' in built)) throw new Error(built.problem)
      const { container } = render(createElement(built.component))
      expect(audit(container)).toEqual([])
      const buttons = container.querySelectorAll('.vis-try button')
      expect(buttons.length).toBeGreaterThanOrEqual(2)
      for (const button of buttons) {
        act(() => {
          fireEvent.click(button)
        })
        expect(audit(container)).toEqual([])
      }
    },
  )

  it('says what is wrong with a module that doesn’t compile, throws, imports elsewhere or exports nothing', () => {
    expect(compileVisual('export default function Visual( {')).toEqual({
      problem: expect.stringMatching(/^The code doesn’t compile: /),
    })
    expect(compileVisual('throw new Error("boom")')).toEqual({
      problem: 'The code doesn’t run: boom',
    })
    expect(compileVisual("import axios from 'axios'\nexport default () => axios")).toEqual({
      problem: expect.stringContaining('“axios” can’t be imported'),
    })
    expect(compileVisual('export const two = 2')).toEqual({
      problem: 'The module must `export default` a component that takes no props.',
    })
  })

  it('compiles TSX with types, against the kit by name', () => {
    const built = compileVisual(`
      import { useState } from 'react'
      import { shown } from 'house'
      export default function Visual(): JSX.Element {
        const [value] = useState<number>(-0.5)
        return <p className="said">{shown(value)}</p>
      }`)
    if (!('component' in built)) throw new Error(built.problem)
    const { container } = render(createElement(built.component))
    expect(container.querySelector('.said')?.textContent).toBe('−0.50')
  })
})
