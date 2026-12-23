// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The 📚 picker comes and goes with the library: it slides in for the first
 * source and out with the last. These tests pin the rules for when it moves.
 * The entrance plays only after the picker has seen the library loaded and
 * empty, never for a library that arrives with the page. With no animation
 * engine (jsdom) a removal unmounts at once rather than leaving a ghost.
 * Since v10.7.0 "the library" is the exploration's sources, and with none
 * a ＋ Sources chip stands in its place, asking for the Library to pick from.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LIBRARY_OPEN_EVENT, type LibraryOpen } from '../../src/library/sourceRequest'
import SourcePicker from '../../src/teacher/SourcePicker'
import type { useSourceScope } from '../../src/teacher/useSourceScope'

afterEach(cleanup)

type Scope = ReturnType<typeof useSourceScope>

/**
 * A scope over the given sources, all checked, with inert handlers.
 *
 * @param titles The sources' titles.
 * @param loaded Whether the library has loaded.
 * @returns The scope.
 */
function scopeOf(titles: string[], loaded = true): Scope {
  const items = titles.map((title, index) => ({ id: `source-${index}`, title }))
  return {
    items,
    loaded,
    checkedIds: items.map((item) => item.id),
    scope: items.map((item) => item.id),
    toggle: vi.fn(),
    selectAll: vi.fn(),
    deselectAll: vi.fn(),
  } as unknown as Scope
}

/**
 * Render the picker, closed, over a scope.
 *
 * @param scope The scope.
 * @returns The render result.
 */
function renderPicker(scope: Scope) {
  return render(<SourcePicker scope={scope} open={false} onOpenChange={vi.fn()} />)
}

describe('SourcePicker presence', () => {
  it('renders nothing without a library', () => {
    const { container } = renderPicker(scopeOf([]))
    expect(container.querySelector('.source-presence')).toBeNull()
  })

  it('slides in when the first source arrives in a loaded, empty library', () => {
    const view = renderPicker(scopeOf([]))
    view.rerender(
      <SourcePicker scope={scopeOf(['Feynman Vol. 1'])} open={false} onOpenChange={vi.fn()} />,
    )
    expect(view.container.querySelector('.source-presence')?.className).toContain('opening')
  })

  it('just appears for a library that arrives with the page', () => {
    // Not loaded yet, then loaded with sources: the startup fetch, not an upload.
    const view = renderPicker(scopeOf([], false))
    view.rerender(
      <SourcePicker scope={scopeOf(['Feynman Vol. 1'])} open={false} onOpenChange={vi.fn()} />,
    )
    const chip = view.container.querySelector('.source-presence')
    expect(chip).not.toBeNull()
    expect(chip?.className).not.toContain('opening')
  })

  it('just appears when mounted over an existing library', () => {
    const { container } = renderPicker(scopeOf(['Feynman Vol. 1']))
    expect(container.querySelector('.source-presence')?.className).not.toContain('opening')
  })

  it('unmounts at once when the last source goes and no exit can play', () => {
    const view = renderPicker(scopeOf(['Feynman Vol. 1']))
    view.rerender(<SourcePicker scope={scopeOf([])} open={false} onOpenChange={vi.fn()} />)
    expect(view.container.querySelector('.source-presence')).toBeNull()
  })
})

describe('the ＋ Sources chip (v10.7.0)', () => {
  it('stands in for the filter in an exploration holding no source, asking for the Library', () => {
    renderPicker(scopeOf([]))
    const asked = vi.fn()
    window.addEventListener(LIBRARY_OPEN_EVENT, asked)
    fireEvent.click(screen.getByRole('button', { name: /Sources/ }))
    window.removeEventListener(LIBRARY_OPEN_EVENT, asked)
    expect((asked.mock.calls[0][0] as CustomEvent<LibraryOpen>).detail).toEqual({ pick: true })
  })

  it('waits for the library to load, and gives way to the filter once a source joins', () => {
    const view = renderPicker(scopeOf([], false))
    expect(view.container.querySelector('.scope-add')).toBeNull()
    view.rerender(
      <SourcePicker scope={scopeOf(['Feynman Vol. 1'])} open={false} onOpenChange={vi.fn()} />,
    )
    expect(view.container.querySelector('.scope-add')).toBeNull()
    expect(view.container.querySelector('.source-presence')).not.toBeNull()
  })
})
