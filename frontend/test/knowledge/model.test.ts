/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The knowledge graph's course rules — identity, shared prerequisites, loops, routes, and teaching order, and since 2026-12-27 a breakdown by the document's contents.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import {
  KNOWLEDGE_COLOR,
  LABEL_ZOOM,
  badgeText,
  hiddenCounts,
  labelled,
  nodeLook,
} from '../../src/knowledge/look'
import type { ContentsPart, KnowledgeChild } from '../../src/api'
import {
  SECTION_PREFIX,
  SYNTHESIS_PREFIX,
  breakdownBy,
  withContents,
  withSwitched,
  courseNames,
  courseOrder,
  createMap,
  findItems,
  fitIsStale,
  joinLesson,
  splitLesson,
  conceptsOf,
  findSynthesis,
  redundancy,
  isCurrentMap,
  lessonText,
  nameKey,
  neededBy,
  needs,
  nextLesson,
  progress,
  rankingOf,
  routeWhy,
  synthesisLinks,
  synthesisTarget,
  tutorPath,
  type KnowledgeMap,
  withChildren,
  withLevels,
  withPrerequisite,
  withSynthesis,
  missingChildren,
  withBreakdownAgain,
  withRestored,
  withoutItems,
  withForgotten,
  hiddenBetween,
  withUnhidden,
  withHiddenChange,
  withoutImageMarks,
} from '../../src/knowledge/model'

/** A concept child.
 * @param name Its name.
 * @returns The child.
 */
function concept(name: string): KnowledgeChild {
  return { name, why: `needed: ${name}` }
}

/** Playing Atari → Q-learning → (Bellman, MDPs); → Experience replay; → CNNs.
 * @returns The course.
 */
function dqnCourse(): KnowledgeMap {
  let map = createMap({ id: 'dqn', title: 'Playing Atari' })
  map = withChildren(map, 'playing atari', [
    concept('Q-learning'),
    concept('Experience replay'),
    concept('Convolutional networks'),
  ])
  return withChildren(map, 'q learning', [concept('Bellman equations'), concept('MDPs')])
}

describe('identity', () => {
  it('ignores case, spacing and punctuation', () => {
    expect(nameKey('  Bellman-Equations ')).toBe(nameKey('bellman equations'))
  })
  it('recognises only the current shape as a saved course', () => {
    expect(isCurrentMap(dqnCourse())).toBe(true)
    expect(isCurrentMap({ rootId: 'root', nodes: {} })).toBe(false)
    expect(isCurrentMap(undefined)).toBe(false)
  })
})

describe('withChildren', () => {
  it('adds a node per new prerequisite and an edge from what needs it', () => {
    const map = dqnCourse()
    expect(needs(map, 'q learning').map((edge) => edge.to)).toEqual(['bellman equations', 'mdps'])
    expect(map.nodes['q learning'].expanded).toBe(true)
    expect(map.nodes['q learning'].kind).toBe('concept')
    expect(map.nodes['playing atari'].kind).toBe('paper')
    expect(map.nodes.mdps.expanded).toBeUndefined()
  })
  it('a prerequisite already on the map gets another edge, not another node', () => {
    const map = withChildren(dqnCourse(), 'experience replay', [
      concept('mdps'),
      concept('Replay buffers'),
    ])
    expect(Object.keys(map.nodes).filter((id) => id === 'mdps')).toHaveLength(1)
    expect(neededBy(map, 'mdps').map((edge) => edge.from)).toEqual([
      'q learning',
      'experience replay',
    ])
    expect(courseNames(map).filter((name) => name === 'MDPs')).toHaveLength(1)
  })
  it('drops an edge that would close a loop', () => {
    // Bellman equations "needing" the paper or Q-learning would make the course circular.
    const map = withChildren(dqnCourse(), 'bellman equations', [
      concept('Playing Atari'),
      concept('Q-learning'),
      concept('Dynamic programming'),
    ])
    expect(needs(map, 'bellman equations').map((edge) => edge.to)).toEqual(['dynamic programming'])
  })
  it('never re-expands an item', () => {
    const map = dqnCourse()
    expect(withChildren(map, 'playing atari', [concept('Something new')])).toBe(map)
  })
  it('arrives checked off when it matches Memory (stage 2, 2026-12-31)', () => {
    const map = withChildren(dqnCourse(), 'experience replay', [
      { ...concept('Linear algebra'), already_known: true },
      concept('Replay buffers'),
    ])
    expect(map.known).toContain('linear algebra')
    expect(map.known).not.toContain('replay buffers')
  })
})

describe('routes', () => {
  it('teaches an item for its shortest route from the paper', () => {
    const map = withChildren(dqnCourse(), 'mdps', [concept('Markov chains')])
    expect(tutorPath(map, 'markov chains')).toEqual([
      { title: 'Playing Atari', kind: 'paper' },
      { title: 'Q-learning', kind: 'concept' },
      { title: 'MDPs', kind: 'concept' },
    ])
    expect(routeWhy(map, 'markov chains')).toBe('needed: Markov chains')
    expect(tutorPath(map, 'playing atari')).toEqual([])
    expect(routeWhy(map, 'playing atari')).toBe('')
  })
})

describe('the course', () => {
  it('teaches prerequisites first, a shared one once, and the paper last', () => {
    const map = withChildren(dqnCourse(), 'experience replay', [concept('MDPs')])
    expect(courseOrder(map)).toEqual([
      'bellman equations',
      'mdps',
      'q learning',
      'experience replay',
      'convolutional networks',
      'playing atari',
    ])
  })
  it('teaches the most foundational first where the links allow (2026-12-30)', () => {
    const map = withLevels(dqnCourse(), {
      'q learning': 4,
      'experience replay': 3,
      'convolutional networks': 1,
      'bellman equations': 2,
      mdps: 1,
    })
    expect(courseOrder(map)).toEqual([
      'convolutional networks',
      'experience replay',
      'mdps',
      'bellman equations',
      'q learning',
      'playing atari',
    ])
  })
  it('asks for a ranking of the whole course, until every concept has its level', () => {
    const map = withLevels(dqnCourse(), { mdps: 1, gone: 2, 'playing atari': 5 })
    expect(map.nodes['playing atari'].level).toBeUndefined()
    expect(rankingOf(map)).toEqual({
      title: 'Playing Atari',
      ids: [
        'q learning',
        'experience replay',
        'convolutional networks',
        'bellman equations',
        'mdps',
      ],
      concepts: [
        { title: 'Q-learning', needs: [3, 4] },
        { title: 'Experience replay', needs: [] },
        { title: 'Convolutional networks', needs: [] },
        { title: 'Bellman equations', needs: [] },
        { title: 'MDPs', needs: [], level: 1 },
      ],
    })
    // New levels take the old ones' place.
    const ranked = withLevels(map, Object.fromEntries(rankingOf(map)!.ids.map((id) => [id, 3])))
    expect(ranked.nodes.mdps.level).toBe(3)
    expect(rankingOf(ranked)).toBeNull()
  })
  it('knowing an item prunes what it needs', () => {
    const map = { ...dqnCourse(), known: ['q learning'] }
    expect(courseOrder(map)).toEqual([
      'q learning',
      'experience replay',
      'convolutional networks',
      'playing atari',
    ])
    expect(progress(map)).toEqual({ total: 4, left: 3 })
  })
  it('next lesson walks forward over checked items and wraps', () => {
    const map = { ...dqnCourse(), known: ['mdps'] }
    expect(nextLesson(map, null)).toBe('bellman equations')
    expect(nextLesson(map, 'bellman equations')).toBe('q learning')
    expect(nextLesson(map, 'playing atari')).toBe('bellman equations')
    expect(nextLesson({ ...map, known: courseOrder(map) }, 'playing atari')).toBeNull()
  })
})

describe('lessonText', () => {
  const ref = { node_id: 'ql', title: 'Q-learning', url: '', provider: 's2' as const }
  it('hides the resolved citation markers of a lesson saved before v8.17.0', () => {
    const node = {
      id: 'q',
      title: 'Q-learning',
      kind: 'concept' as const,
      lesson: 'Q-learning [1] learns values [1, 2] in [0, 1] and [9].',
      refs: { '1': ref, '2': ref },
    }
    // [0, 1] and [9] were never resolved citations, so they stay.
    expect(lessonText(node)).toBe('Q-learning learns values in [0, 1] and [9].')
  })
  it('leaves a lesson with no citations untouched', () => {
    const node = { id: 'q', title: 'Q', kind: 'concept' as const, lesson: 'In [0, 1].' }
    expect(lessonText(node)).toBe('In [0, 1].')
  })
})

describe('labelled', () => {
  const course = withChildren(createMap({ id: 'dqn', title: 'DQN' }), 'dqn', [
    { name: 'Q-learning', why: 'w' },
    { name: 'TD learning', why: 'w' },
  ])
  it('names every node past the citation graph’s zoom', () => {
    expect(labelled(course, 'td learning', null, false, LABEL_ZOOM + 0.1)).toBe(true)
  })
  it('zoomed out, keeps only the paper, the open, picked and hovered names', () => {
    const zoom = LABEL_ZOOM - 0.5
    expect(labelled(course, 'dqn', null, false, zoom)).toBe(true)
    expect(labelled(course, 'td learning', null, false, zoom)).toBe(false)
    expect(labelled(course, 'td learning', 'td learning', false, zoom)).toBe(true)
    expect(labelled(course, 'td learning', null, true, zoom)).toBe(true)
    expect(labelled({ ...course, openId: 'td learning' }, 'td learning', null, false, zoom)).toBe(
      true,
    )
  })
})

describe('findItems', () => {
  it('matches names case-insensitively, and runs no find on an empty box', () => {
    const map = dqnCourse()
    expect(findItems(map, '  ')).toBeNull()
    expect(findItems(map, 'LEARN')).toEqual(new Set(['q learning']))
    expect(findItems(map, 'tion')).toEqual(new Set(['bellman equations', 'convolutional networks']))
    expect(findItems(map, 'transformers')).toEqual(new Set())
  })
})

describe('syntheses', () => {
  const synthesize = (map: KnowledgeMap, members: string[]) =>
    withSynthesis(map, {
      name: 'Stable value learning',
      why: 'w',
      members,
      toward: synthesisTarget(map, members),
    })

  it('build toward the deepest item needing every member', () => {
    const map = dqnCourse()
    // Bellman and MDPs meet under Q-learning, not just the paper.
    expect(synthesisTarget(map, ['bellman equations', 'mdps'])).toBe('q learning')
    // Q-learning and experience replay only meet at the paper.
    expect(synthesisTarget(map, ['q learning', 'experience replay'])).toBe('playing atari')
  })

  it('are lessons in the plan: after what they combine, just before their target', () => {
    const map = dqnCourse()
    const synthesized = synthesize(map, ['q learning', 'experience replay'])
    const id = `${SYNTHESIS_PREFIX}stable value learning`
    expect(synthesized.nodes[id]).toMatchObject({ kind: 'synthesis', toward: 'playing atari' })
    const order = courseOrder(synthesized)
    expect(order.slice(-2)).toEqual([id, 'playing atari'])
    expect(order.indexOf(id)).toBeGreaterThan(order.indexOf('q learning'))
    expect(order.indexOf(id)).toBeGreaterThan(order.indexOf('experience replay'))
    expect(progress(synthesized)).toEqual({
      total: progress(map).total + 1,
      left: progress(map).left + 1,
    })
    expect(nextLesson(synthesized, 'convolutional networks')).toBe(id)
    // Never an edge, and never a name the tutor reuses for a concept.
    expect(courseNames(synthesized)).not.toContain('Stable value learning')
    expect(synthesized.edges).toEqual(map.edges)
    // One building toward a known item goes with what that item needs.
    const known = { ...synthesized, known: ['playing atari'] }
    expect(courseOrder(known)).toEqual(['playing atari'])
  })
  it('teach an inner synthesis before one holding it', () => {
    let map = synthesize(dqnCourse(), ['bellman equations', 'mdps'])
    const inner = `${SYNTHESIS_PREFIX}stable value learning`
    map = withSynthesis(map, {
      name: 'Whole picture',
      why: 'w',
      members: [inner, 'experience replay'],
      toward: 'playing atari',
    })
    const order = courseOrder(map)
    expect(order.indexOf(inner)).toBeLessThan(order.indexOf(`${SYNTHESIS_PREFIX}whole picture`))
    // The inner one builds toward Q-learning: it comes just before it.
    expect(order[order.indexOf('q learning') - 1]).toBe(inner)
  })

  it('draw a line to each member and one from their target', () => {
    const synthesized = synthesize(dqnCourse(), ['q learning', 'experience replay'])
    const id = `${SYNTHESIS_PREFIX}stable value learning`
    expect(synthesisLinks(synthesized)).toEqual([
      { from: id, to: 'q learning' },
      { from: id, to: 'experience replay' },
      { from: 'playing atari', to: id },
    ])
  })

  it('need two concepts or syntheses, and are found again by their members in any order', () => {
    const map = dqnCourse()
    // The paper is never a member.
    expect(synthesize(map, ['q learning', 'playing atari'])).toBe(map)
    const synthesized = synthesize(map, ['q learning', 'experience replay'])
    expect(findSynthesis(synthesized, ['experience replay', 'q learning'])).toBe(
      `${SYNTHESIS_PREFIX}stable value learning`,
    )
    expect(findSynthesis(synthesized, ['q learning', 'mdps'])).toBeNull()
  })

  it('build on each other: a synthesis can hold syntheses, and never itself', () => {
    const base = withSynthesis(dqnCourse(), {
      name: 'Value backups',
      why: 'w',
      members: ['bellman equations', 'mdps'],
      toward: 'q learning',
    })
    const inner = `${SYNTHESIS_PREFIX}value backups`
    // A synthesis plus a concept: its target comes from the concepts underneath.
    expect(conceptsOf(base, inner).sort()).toEqual(['bellman equations', 'mdps'])
    expect(synthesisTarget(base, [inner, 'experience replay'])).toBe('playing atari')
    const outer = withSynthesis(base, {
      name: 'Stable learning',
      why: 'w',
      members: [inner, 'experience replay'],
      toward: 'playing atari',
    })
    expect(outer.nodes[`${SYNTHESIS_PREFIX}stable learning`].members).toEqual([
      inner,
      'experience replay',
    ])
    // Re-using the inner synthesis's name for a group that holds the outer one
    // would put the inner inside itself: that member is dropped.
    const looped = withSynthesis(outer, {
      name: 'Value backups',
      why: 'w',
      members: [`${SYNTHESIS_PREFIX}stable learning`, 'mdps', 'convolutional networks'],
      toward: 'playing atari',
    })
    expect(looped.nodes[inner].members).toEqual(['mdps', 'convolutional networks'])
  })

  it('refuse a pick already inside another pick, however deep', () => {
    let map = withSynthesis(dqnCourse(), {
      name: 'Value backups',
      why: 'w',
      members: ['bellman equations', 'mdps'],
      toward: 'q learning',
    })
    map = withSynthesis(map, {
      name: 'Stable learning',
      why: 'w',
      members: [`${SYNTHESIS_PREFIX}value backups`, 'experience replay'],
      toward: 'playing atari',
    })
    const outer = `${SYNTHESIS_PREFIX}stable learning`
    expect(redundancy(map, [outer, 'mdps'])).toEqual({ outer, inner: 'mdps', how: 'includes' })
    expect(redundancy(map, [`${SYNTHESIS_PREFIX}value backups`, outer])).toEqual({
      outer,
      inner: `${SYNTHESIS_PREFIX}value backups`,
      how: 'includes',
    })
    expect(redundancy(map, [outer, 'convolutional networks'])).toBeNull()
  })

  it("refuse a pick another already builds on, through the course's own edges", () => {
    const map = dqnCourse()
    // Q-learning needs MDPs: a parent and its child.
    expect(redundancy(map, ['q learning', 'mdps'])).toEqual({
      outer: 'q learning',
      inner: 'mdps',
      how: 'needs',
    })
    // Through a synthesis too: one holding Q-learning builds on MDPs.
    const synthesized = withSynthesis(map, {
      name: 'Value learning',
      why: 'w',
      members: ['q learning', 'experience replay'],
      toward: 'playing atari',
    })
    expect(redundancy(synthesized, [`${SYNTHESIS_PREFIX}value learning`, 'mdps'])?.how).toBe(
      'needs',
    )
    // Siblings are fine, and so are syntheses that only share a concept.
    expect(redundancy(map, ['bellman equations', 'mdps'])).toBeNull()
    const second = withSynthesis(synthesized, {
      name: 'Replay and vision',
      why: 'w',
      members: ['experience replay', 'convolutional networks'],
      toward: 'playing atari',
    })
    expect(
      redundancy(second, [
        `${SYNTHESIS_PREFIX}value learning`,
        `${SYNTHESIS_PREFIX}replay and vision`,
      ]),
    ).toBeNull()
  })

  it('delete, taking any synthesis left with fewer than two parts along', () => {
    let map = withSynthesis(dqnCourse(), {
      name: 'Value backups',
      why: 'w',
      members: ['bellman equations', 'mdps'],
      toward: 'q learning',
    })
    map = withSynthesis(map, {
      name: 'Stable learning',
      why: 'w',
      members: [`${SYNTHESIS_PREFIX}value backups`, 'experience replay'],
      toward: 'playing atari',
    })
    map = withSynthesis(map, {
      name: 'Whole picture',
      why: 'w',
      members: [`${SYNTHESIS_PREFIX}value backups`, 'experience replay', 'convolutional networks'],
      toward: 'playing atari',
    })
    map = { ...map, openId: `${SYNTHESIS_PREFIX}stable learning` }
    const after = withoutItems(map, [`${SYNTHESIS_PREFIX}value backups`])
    // Left with one part: gone too, and its open panel with it.
    expect(after.nodes[`${SYNTHESIS_PREFIX}stable learning`]).toBeUndefined()
    expect(after.openId).toBeNull()
    // Left with two: kept, minus the deleted one.
    expect(after.nodes[`${SYNTHESIS_PREFIX}whole picture`].members).toEqual([
      'experience replay',
      'convolutional networks',
    ])
  })
})

describe('deleting and bringing back', () => {
  it('takes what only the deleted item needed, keeping a prerequisite shared elsewhere', () => {
    // MDPs is needed by both Q-learning and Experience replay.
    const map = withChildren(dqnCourse(), 'experience replay', [concept('MDPs')])
    const after = withoutItems({ ...map, known: ['bellman equations', 'mdps'] }, ['q learning'])
    expect(after.nodes['q learning']).toBeUndefined()
    expect(after.nodes['bellman equations']).toBeUndefined()
    expect(after.nodes.mdps).toBeDefined()
    expect(after.edges.some((edge) => edge.from === 'q learning' || edge.to === 'q learning')).toBe(
      false,
    )
    expect(after.known).toEqual(['mdps'])
  })
  it('never deletes the paper', () => {
    const map = dqnCourse()
    expect(withoutItems(map, [map.rootId])).toBe(map)
  })
  it('takes a synthesis left short, or one whose target went', () => {
    let map = withSynthesis(dqnCourse(), {
      name: 'Value backups',
      why: 'w',
      members: ['bellman equations', 'mdps'],
      toward: 'q learning',
    })
    map = withSynthesis(map, {
      name: 'Stable learning',
      why: 'w',
      members: ['experience replay', 'convolutional networks'],
      toward: 'playing atari',
    })
    const shorted = withoutItems(map, ['convolutional networks'])
    expect(shorted.nodes[`${SYNTHESIS_PREFIX}stable learning`]).toBeUndefined()
    expect(shorted.nodes[`${SYNTHESIS_PREFIX}value backups`]).toBeDefined()
    // Its target, Q-learning, goes (its members with it): so does it.
    const targetless = withoutItems(map, ['q learning'])
    expect(targetless.nodes[`${SYNTHESIS_PREFIX}value backups`]).toBeUndefined()
  })
  it('brings a deleted prerequisite back from the remembered breakdown', () => {
    const map = dqnCourse()
    const after = withoutItems(map, ['experience replay'])
    expect(missingChildren(after, 'playing atari')).toEqual([concept('Experience replay')])
    const restored = withRestored(after, 'playing atari')
    expect(restored.nodes['experience replay']).toMatchObject({ kind: 'concept' })
    expect(missingChildren(restored, 'playing atari')).toEqual([])
  })
  it('brings a concept back as it was: its lesson, check-off and own breakdown', () => {
    const map = dqnCourse()
    const read = {
      ...map,
      nodes: {
        ...map.nodes,
        'q learning': { ...map.nodes['q learning'], visited: true, lesson: 'Q.' },
      },
      known: ['q learning'],
    }
    const deleted = withoutItems(read, ['q learning'])
    expect(deleted.archive?.['q learning']).toMatchObject({ lesson: 'Q.', wasKnown: true })
    const back = withRestored(deleted, 'playing atari')
    expect(back.nodes['q learning']).toMatchObject({ visited: true, lesson: 'Q.', expanded: true })
    expect(back.known).toContain('q learning')
    expect(back.archive?.['q learning']).toBeUndefined()
    // Its own deleted breakdown can come back in turn, one level at a time.
    expect(back.nodes['bellman equations']).toBeUndefined()
    expect(missingChildren(back, 'q learning').map((child) => child.name)).toEqual([
      'Bellman equations',
      'MDPs',
    ])
    // Any breakdown naming a deleted concept revives it too.
    const named = withChildren(deleted, 'experience replay', [concept('Q-learning')])
    expect(named.nodes['q learning'].lesson).toBe('Q.')
  })
  it('deletes for good: no restore brings it back, a new breakdown brings it new', () => {
    const map = dqnCourse()
    const read = {
      ...map,
      nodes: { ...map.nodes, 'q learning': { ...map.nodes['q learning'], lesson: 'Q.' } },
      known: ['q learning'],
    }
    const gone = withForgotten(read, 'q learning')
    // Removed with what only it needed, as a removal is…
    expect(gone.nodes['q learning']).toBeUndefined()
    expect(gone.nodes['bellman equations']).toBeUndefined()
    expect(gone.known).not.toContain('q learning')
    // …but forgotten: not missing from the paper, and not archived.
    expect(missingChildren(gone, 'playing atari')).toEqual([])
    expect(gone.archive?.['q learning']).toBeUndefined()
    expect(withRestored(gone, 'playing atari')).toBe(gone)
    // Named again by a breakdown, it comes back new, without its lesson.
    const named = withChildren(gone, 'experience replay', [concept('Q-learning')])
    expect(named.nodes['q learning'].lesson).toBeUndefined()
    // Never the paper.
    expect(withForgotten(map, map.rootId)).toBe(map)
  })
  it('forgets it in archived breakdowns too', () => {
    // MDPs is needed by both Q-learning and Experience replay; Experience
    // replay is removed (archived, remembering MDPs), then MDPs is deleted.
    const map = withChildren(dqnCourse(), 'experience replay', [concept('MDPs')])
    const removed = withoutItems(map, ['experience replay'])
    expect(removed.archive?.['experience replay'].breakdown).toEqual([concept('MDPs')])
    const gone = withForgotten(removed, 'mdps')
    expect(gone.archive?.['experience replay'].breakdown).toEqual([])
    expect(gone.nodes['q learning'].breakdown?.map((child) => child.name)).toEqual([
      'Bellman equations',
    ])
    // Experience replay comes back without MDPs to restore under it.
    const back = withRestored(gone, 'playing atari')
    expect(missingChildren(back, 'experience replay')).toEqual([])
  })
  it('counts what each item has hidden, for the badge on its node (v8.26.0)', () => {
    const map = dqnCourse()
    expect(hiddenCounts(map).size).toBe(0)
    // Hiding two of the paper's: it counts both, and Q-learning's breakdown goes with it.
    const hidden = withoutItems(map, ['q learning', 'experience replay'])
    expect([...hiddenCounts(hidden)]).toEqual([['playing atari', 2]])
    // Unhidden, Q-learning's own breakdown waits behind its own count.
    expect([...hiddenCounts(withRestored(hidden, 'playing atari'))]).toEqual([['q learning', 2]])
    expect(badgeText(3)).toBe('3')
    expect(badgeText(12)).toBe('9+')
  })
  it('remembers the breakdown of a course from before it was kept', () => {
    const map = dqnCourse()
    const legacy = {
      ...map,
      nodes: Object.fromEntries(
        Object.entries(map.nodes).map(([id, { breakdown: _dropped, ...node }]) => [id, node]),
      ),
    }
    const after = withoutItems(legacy, ['mdps'])
    expect(missingChildren(after, 'q learning').map((child) => child.name)).toEqual(['MDPs'])
  })
  it('a fresh breakdown replaces the old, check-offs surviving', () => {
    const map = { ...dqnCourse(), known: ['mdps'] }
    const again = withBreakdownAgain(map, 'q learning', [
      concept('mdps'),
      concept('Value iteration'),
    ])
    expect(needs(again, 'q learning').map((edge) => edge.to)).toEqual(['mdps', 'value iteration'])
    // Bellman equations was only the old breakdown's: gone. MDPs is kept, still known.
    expect(again.nodes['bellman equations']).toBeUndefined()
    expect(again.known).toEqual(['mdps'])
    expect(again.nodes['q learning'].breakdown).toEqual([
      concept('mdps'),
      concept('Value iteration'),
    ])
    expect(missingChildren(again, 'q learning')).toEqual([])
  })
  it('a fresh breakdown also checks off a new concept that matches Memory', () => {
    const map = dqnCourse()
    const again = withBreakdownAgain(map, 'q learning', [
      { ...concept('Linear algebra'), already_known: true },
    ])
    expect(again.known).toContain('linear algebra')
  })
  it('a fresh breakdown clears the whole lineage, keeping what the rest still needs', () => {
    let map = withChildren(dqnCourse(), 'mdps', [concept('Markov chains')])
    map = withChildren(map, 'bellman equations', [concept('Dynamic programming')])
    // Bellman equations is also needed outside Q-learning's branch.
    map = withChildren(map, 'experience replay', [concept('Bellman equations')])
    const again = withBreakdownAgain(map, 'q learning', [concept('MDPs')])
    // MDPs came back, but new: not broken down, its old child gone.
    expect(again.nodes.mdps.expanded).toBeUndefined()
    expect(again.nodes.mdps.freshLesson).toBe(true)
    expect(again.nodes['markov chains']).toBeUndefined()
    // Bellman equations is still needed by Experience replay: it stays, with its own.
    expect(again.nodes['bellman equations'].expanded).toBe(true)
    expect(again.nodes['dynamic programming']).toBeDefined()
    expect(needs(again, 'q learning').map((edge) => edge.to)).toEqual(['mdps'])
    // Not revived from the archive, which would bring the old state back.
    expect(again.archive?.mdps).toBeUndefined()
  })
  it('a fresh breakdown clears its lessons to be written afresh', () => {
    const map = dqnCourse()
    const read = {
      ...map,
      nodes: Object.fromEntries(
        Object.entries(map.nodes).map(([id, node]) => [
          id,
          {
            ...node,
            lesson: 'Old.\n\n<<FIG 1>>',
            images: [{ image: '/i', caption: '', title: null }],
          },
        ]),
      ),
    }
    const again = withBreakdownAgain(read, 'q learning', [
      concept('mdps'),
      concept('Value iteration'),
    ])
    for (const id of ['q learning', 'mdps', 'value iteration']) {
      expect(again.nodes[id].lesson).toBeUndefined()
      expect(again.nodes[id].images).toBeUndefined()
      expect(again.nodes[id].freshLesson).toBe(true)
    }
    // Lessons outside the redone breakdown are left alone.
    expect(again.nodes['experience replay'].lesson).toBe('Old.\n\n<<FIG 1>>')
    // Waiting on a rewrite reads as new again, broken down or not; known stays green.
    expect(nodeLook(again, again.nodes['q learning']).color).toBe(KNOWLEDGE_COLOR.fresh)
    const known = { ...again, known: ['mdps'] }
    expect(nodeLook(known, known.nodes.mdps).color).toBe(KNOWLEDGE_COLOR.known)
    // A lesson written without a click (v9.50.0, written as items arrive)
    // turns it violet, never opened or not: the colour says it's there.
    const written = { ...again.nodes.mdps, lesson: 'Ready.', freshLesson: undefined }
    expect(written.visited).toBeFalsy()
    expect(nodeLook(again, written).color).toBe(KNOWLEDGE_COLOR.concept)
  })
})

describe('a lesson\'s "How it fits in" section', () => {
  it('splits off at its heading, and joins back around a new one', () => {
    const text = 'Core idea.\n\n$$Q$$\n\n### How it fits in\n\nIt serves DQN.'
    expect(splitLesson(text)).toEqual({ body: 'Core idea.\n\n$$Q$$', fit: 'It serves DQN.' })
    // A model's drift in level or case still splits; no heading, no card.
    expect(splitLesson('A.\n## how it fits in\nB.').fit).toBe('B.')
    expect(splitLesson('Just a lesson.')).toEqual({ body: 'Just a lesson.', fit: null })
    expect(splitLesson(joinLesson('Core idea.', 'New.'))).toEqual({
      body: 'Core idea.',
      fit: 'New.',
    })
  })
  it('goes stale when what needs the item changes, and only then', () => {
    const map = dqnCourse()
    const lesson = joinLesson('Q.', 'For DQN.')
    const written = {
      ...map,
      nodes: {
        ...map.nodes,
        'q learning': { ...map.nodes['q learning'], lesson, fitFor: ['playing atari'] },
      },
    }
    expect(fitIsStale(written, 'q learning')).toBe(false)
    const shared = withChildren(written, 'experience replay', [concept('Q-learning')])
    expect(fitIsStale(shared, 'q learning')).toBe(true)
    // A section's summary says where it sits in its document, which no
    // change to the course touches (v10.40.3); the tutor's lesson on one is any lesson.
    const asSection = (writer?: 'tutor') => ({
      ...shared,
      nodes: {
        ...shared.nodes,
        'q learning': { ...shared.nodes['q learning'], kind: 'section' as const, writer },
      },
    })
    expect(fitIsStale(asSection(), 'q learning')).toBe(false)
    expect(fitIsStale(asSection('tutor'), 'q learning')).toBe(true)
    // A lesson from before the section, or one that doesn't know what it was for, is left be.
    const legacy = {
      ...shared,
      nodes: {
        ...shared.nodes,
        'q learning': { ...shared.nodes['q learning'], fitFor: undefined },
      },
    }
    expect(fitIsStale(legacy, 'q learning')).toBe(false)
  })
})

describe("a lesson's image markers", () => {
  it('come out for the tutor, and only markers on their own line', () => {
    const placed = 'Core idea.\n\n<<FIG 1>>\n\nAn example.\n\n<<FIG 2>>'
    expect(withoutImageMarks(placed)).toBe('Core idea.\n\nAn example.')
    expect(withoutImageMarks('See <<FIG 1>> here.')).toBe('See <<FIG 1>> here.')
  })
})

describe("withPrerequisite (a lesson's Expand, v8.25.0)", () => {
  it('hangs a new concept under the item, leaving it unbroken and remembering it', () => {
    const map = withPrerequisite(dqnCourse(), 'experience replay', concept('Replay buffers'))
    expect(map.nodes['replay buffers']).toMatchObject({ title: 'Replay buffers', kind: 'concept' })
    expect(needs(map, 'experience replay').map((edge) => edge.to)).toEqual(['replay buffers'])
    expect(map.nodes['experience replay'].expanded).toBeUndefined()
    expect(map.nodes['experience replay'].breakdown).toEqual([concept('Replay buffers')])
  })
  it('links a concept already on the course instead of adding a second node', () => {
    const before = dqnCourse()
    const map = withPrerequisite(before, 'experience replay', concept('MDPs'))
    expect(Object.keys(map.nodes).length).toBe(Object.keys(before.nodes).length)
    expect(neededBy(map, 'mdps').map((edge) => edge.from)).toEqual([
      'q learning',
      'experience replay',
    ])
  })
  it('changes nothing for an edge already there, or one that would close a loop', () => {
    const map = dqnCourse()
    expect(withPrerequisite(map, 'q learning', concept('MDPs'))).toBe(map)
    expect(withPrerequisite(map, 'mdps', concept('Q-learning'))).toBe(map)
  })
  it('survives a later breakdown, which keeps it in what the item remembers', () => {
    const expanded = withPrerequisite(dqnCourse(), 'experience replay', concept('Replay buffers'))
    const map = withChildren(expanded, 'experience replay', [concept('Sampling')])
    expect(map.nodes['experience replay'].breakdown?.map((child) => child.name)).toEqual([
      'Sampling',
      'Replay buffers',
    ])
    // Deleted, it can be brought back like any prerequisite.
    const deleted = withoutItems(map, ['replay buffers'])
    expect(missingChildren(deleted, 'experience replay').map((child) => child.name)).toEqual([
      'Replay buffers',
    ])
  })
})

describe('Unhide (v9.78.0)', () => {
  /** A paper needing Q-learning, which needs the Bellman equations. */
  function course(): KnowledgeMap {
    const start = createMap({ id: 'dqn', title: 'DQN' })
    const level = withChildren(start, 'dqn', [
      { name: 'Q-learning', why: 'DQN approximates Q.' },
      { name: 'TD learning', why: 'It bootstraps.' },
    ])
    return withChildren(level, 'q learning', [{ name: 'Bellman equations', why: 'Q solves them.' }])
  }

  it('puts back just what the Hide took, keeping what changed since', () => {
    const before = { ...course(), known: ['q learning'] }
    const after = withoutItems(before, ['q learning'])
    const batch = hiddenBetween(before, after)
    expect(Object.keys(batch.nodes).sort()).toEqual(['bellman equations', 'q learning'])
    expect(batch.known).toEqual(['q learning'])

    // A lesson lands elsewhere meanwhile; Unhide leaves it be.
    const since = {
      ...after,
      nodes: { ...after.nodes, 'td learning': { ...after.nodes['td learning'], lesson: 'Kept.' } },
    }
    const back = withUnhidden(since, batch)
    expect(Object.keys(back.nodes).sort()).toEqual(Object.keys(before.nodes).sort())
    expect(back.edges).toHaveLength(before.edges.length)
    expect(back.known).toEqual(['q learning'])
    expect(back.archive?.['q learning']).toBeUndefined()
    expect(back.nodes['td learning'].lesson).toBe('Kept.')
  })

  it('changes a hidden selection behind the scenes, and keeps it hidden', () => {
    const before = course()
    const after = withoutItems(before, ['q learning', 'td learning'])
    const batch = hiddenBetween(before, after)
    const picks = ['q learning', 'td learning']
    const known = withHiddenChange(after, batch, picks, { kind: 'known', known: true })
    expect(known.map.nodes['q learning']).toBeUndefined()
    expect(known.batch.known.sort()).toEqual(picks)
    const synthesized = withHiddenChange(known.map, known.batch, picks, {
      kind: 'synthesis',
      name: 'Value backups',
      why: 'Together.',
      members: picks,
      toward: 'dqn',
    })
    expect(synthesized.map.nodes[`${SYNTHESIS_PREFIX}value backups`]).toBeUndefined()
    const back = withUnhidden(synthesized.map, synthesized.batch)
    expect(back.nodes[`${SYNTHESIS_PREFIX}value backups`]).toBeTruthy()
    expect(back.known.sort()).toEqual(picks)
  })

  it('leaves what is already back, and skips a line whose end has gone', () => {
    const before = course()
    const after = withoutItems(before, ['q learning'])
    const batch = hiddenBetween(before, after)
    expect(withUnhidden(before, batch)).toBe(before)
    // The paper's other child goes meanwhile: its lines don't come back.
    const since = withoutItems(after, ['td learning'])
    const back = withUnhidden(since, batch)
    expect(back.nodes['q learning']).toBeTruthy()
    expect(back.edges.some((edge) => edge.to === 'td learning')).toBe(false)
  })
})

describe('withContents', () => {
  /** Sutton & Barto's shape: two Parts, chapters in them, sections in those,
   *  and two sections that share a title. */
  const parts: ContentsPart[] = [
    {
      ref: 'pdf:2',
      title: 'Tabular Solution Methods',
      level: 1,
      parent: null,
      first_page: 44,
      last_page: 213,
    },
    {
      ref: 'pdf:3',
      title: 'Multi-armed Bandits',
      level: 2,
      parent: 'pdf:2',
      first_page: 47,
      last_page: 68,
    },
    {
      ref: 'pdf:5',
      title: 'Incremental Implementation',
      level: 3,
      parent: 'pdf:3',
      first_page: 52,
      last_page: 53,
    },
    { ref: 'pdf:7', title: 'Monte Carlo Methods', level: 2, parent: 'pdf:2', first_page: 113 },
    { ref: 'pdf:8', title: 'Incremental Implementation', level: 3, parent: 'pdf:7' },
    { ref: 'pdf:9', title: 'Approximate Solution Methods', level: 1, parent: null },
  ]
  const book = () =>
    withContents(
      createMap({ id: 'source:sutton', title: 'Reinforcement Learning' }),
      'reinforcement learning',
      parts,
    )
  const id = (ref: string) => SECTION_PREFIX + ref

  it('lays the whole tree out at once, every part its own node', () => {
    const map = book()
    expect(needs(map, 'reinforcement learning').map((edge) => edge.to)).toEqual([
      id('pdf:2'),
      id('pdf:9'),
    ])
    expect(needs(map, id('pdf:2')).map((edge) => edge.to)).toEqual([id('pdf:3'), id('pdf:7')])
    // Two sections called "Incremental Implementation" stay two.
    expect(map.nodes[id('pdf:5')].title).toBe(map.nodes[id('pdf:8')].title)
    expect(needs(map, id('pdf:3')).map((edge) => edge.to)).toEqual([id('pdf:5')])
    expect(needs(map, id('pdf:7')).map((edge) => edge.to)).toEqual([id('pdf:8')])
    expect(map.nodes[id('pdf:5')]).toMatchObject({
      kind: 'section',
      section: { ref: 'pdf:5', level: 3, pages: [52, 53] },
    })
    expect(map.nodes[id('pdf:8')].section?.pages).toBeUndefined()
  })

  it('leaves a bottom section to be broken down into its concepts', () => {
    const map = book()
    expect(map.nodes[id('pdf:3')].expanded).toBe(true)
    expect(map.nodes[id('pdf:5')].expanded).toBeUndefined()
    expect(map.nodes[id('pdf:9')].expanded).toBeUndefined()
    const broken = withChildren(map, id('pdf:5'), [concept('Sample averages')])
    expect(needs(broken, id('pdf:5')).map((edge) => edge.to)).toEqual(['sample averages'])
    // A concept and a section never share an id, whatever their titles.
    const named = withChildren(broken, id('pdf:8'), [concept('Incremental implementation')])
    expect(named.nodes['incremental implementation'].kind).toBe('concept')
  })

  it('teaches in book order: each section after its concepts, each chapter after its sections', () => {
    const map = withChildren(book(), id('pdf:5'), [concept('Sample averages')])
    expect(courseOrder(map)).toEqual([
      'sample averages',
      id('pdf:5'),
      id('pdf:3'),
      id('pdf:8'),
      id('pdf:7'),
      id('pdf:2'),
      id('pdf:9'),
      'reinforcement learning',
    ])
  })

  it('keeps section titles out of the names the tutor reuses', () => {
    expect(courseNames(book())).toEqual(['Reinforcement Learning'])
  })

  it('brings a deleted section back with a double-click, as a concept comes back', () => {
    const removed = withoutItems(book(), [id('pdf:7')])
    expect(removed.nodes[id('pdf:7')]).toBeUndefined()
    expect(removed.nodes[id('pdf:8')]).toBeUndefined()
    expect(missingChildren(removed, id('pdf:2')).map((child) => child.section?.ref)).toEqual([
      'pdf:7',
    ])
    const back = withRestored(removed, id('pdf:2'))
    expect(back.nodes[id('pdf:7')].kind).toBe('section')
    // A level at a time, as for concepts: its own sections on the next.
    expect(missingChildren(back, id('pdf:7')).map((child) => child.section?.ref)).toEqual(['pdf:8'])
    const deeper = withRestored(back, id('pdf:7'))
    expect(needs(deeper, id('pdf:7')).map((edge) => edge.to)).toEqual([id('pdf:8')])
    expect(deeper.nodes[id('pdf:8')].kind).toBe('section')
  })

  it('a redo lays the contents out again, fresh', () => {
    const map = withChildren(book(), id('pdf:5'), [concept('Sample averages')])
    const again = withContents(map, 'reinforcement learning', parts, true)
    expect(again.nodes['sample averages']).toBeUndefined()
    expect(again.nodes[id('pdf:5')].expanded).toBeUndefined()
    expect(again.nodes[id('pdf:5')].freshLesson).toBe(true)
    expect(needs(again, id('pdf:3')).map((edge) => edge.to)).toEqual([id('pdf:5')])
  })

  it('a redo by concepts takes the contents away', () => {
    const again = withBreakdownAgain(book(), 'reinforcement learning', [concept('MDPs')])
    expect(Object.values(again.nodes).some((node) => node.kind === 'section')).toBe(false)
    expect(needs(again, 'reinforcement learning').map((edge) => edge.to)).toEqual(['mdps'])
  })

  it('draws a section greyed amber until its lesson is written, amber after, green once known', () => {
    const map = book()
    // A chapter arrives broken down, which doesn't count, nor does opening it (v10.38.0).
    expect(map.nodes[id('pdf:3')].expanded).toBe(true)
    expect(nodeLook(map, map.nodes[id('pdf:3')]).color).toBe(KNOWLEDGE_COLOR.freshSection)
    const opened = {
      ...map,
      nodes: { ...map.nodes, [id('pdf:3')]: { ...map.nodes[id('pdf:3')], visited: true } },
    }
    expect(nodeLook(opened, opened.nodes[id('pdf:3')]).color).toBe(KNOWLEDGE_COLOR.freshSection)
    const written = {
      ...map,
      nodes: {
        ...map.nodes,
        [id('pdf:5')]: { ...map.nodes[id('pdf:5')], lesson: 'It bootstraps.' },
      },
    }
    expect(nodeLook(written, written.nodes[id('pdf:5')]).color).toBe(KNOWLEDGE_COLOR.section)
    const known = { ...map, known: [id('pdf:3')] }
    expect(nodeLook(known, known.nodes[id('pdf:3')]).color).toBe(KNOWLEDGE_COLOR.known)
  })
})

describe('withSwitched', () => {
  const parts: ContentsPart[] = [
    { ref: 'S1', title: '1 Introduction', level: 1, parent: null },
    { ref: 'S2', title: '2 Background', level: 1, parent: null },
    { ref: 'S2.SS1', title: '2.1 Q-learning', level: 2, parent: 'S2' },
  ]
  const concepts = [
    { name: 'Q-learning', why: 'DQN approximates Q.' },
    { name: 'TD learning', why: 'It bootstraps.' },
  ]
  /** A paper broken down by concepts, Q-learning's lesson written and known,
   *  the paper's own lesson written too. */
  const byConcepts = () => {
    const map = withChildren(
      createMap({ id: 'DQN', title: 'Playing Atari' }),
      'playing atari',
      concepts,
    )
    return {
      ...map,
      by: 'concepts' as const,
      known: ['q learning'],
      openId: 'q learning',
      nodes: {
        ...map.nodes,
        'playing atari': { ...map.nodes['playing atari'], lesson: 'The paper.' },
        'q learning': { ...map.nodes['q learning'], lesson: 'Q-learning is…', visited: true },
      },
    }
  }

  it('reads how an older course was broken down off its breakdown', () => {
    const { by: _by, ...older } = byConcepts()
    expect(breakdownBy(older)).toBe('concepts')
    expect(
      breakdownBy(
        withContents(createMap({ id: 'DQN', title: 'Playing Atari' }), 'playing atari', parts),
      ),
    ).toBe('contents')
    expect(breakdownBy(createMap({ id: 'DQN', title: 'Playing Atari' }))).toBeNull()
  })

  it('lays the contents out under the paper the first time, keeping the paper as it was', () => {
    const switched = withSwitched(byConcepts(), 'contents', { children: [], sections: parts })
    expect(switched.by).toBe('contents')
    expect(switched.hasContents).toBe(true)
    expect(needs(switched, 'playing atari').map((edge) => edge.to)).toEqual([
      SECTION_PREFIX + 'S1',
      SECTION_PREFIX + 'S2',
    ])
    expect(switched.nodes['playing atari'].lesson).toBe('The paper.')
    // The concepts wait in the course kept whole, and in the archive.
    expect(switched.nodes['q learning']).toBeUndefined()
    expect(switched.archive?.['q learning']).toMatchObject({
      lesson: 'Q-learning is…',
      wasKnown: true,
    })
    expect(switched.other?.by).toBe('concepts')
    expect(switched.openId).toBeNull()
  })

  it('brings the other way back as it was, with what was learned meanwhile', () => {
    const contents = withSwitched(byConcepts(), 'contents', { children: [], sections: parts })
    // Meanwhile: the paper is checked off, and TD learning is learned under a section.
    const learned = withChildren(
      { ...contents, known: [...contents.known, 'playing atari'] },
      SECTION_PREFIX + 'S2.SS1',
      [{ name: 'TD learning', why: 'The update.' }],
    )
    learned.nodes['td learning'] = { ...learned.nodes['td learning'], lesson: 'TD is…' }
    const back = withSwitched(learned, 'concepts')
    expect(back.by).toBe('concepts')
    expect(needs(back, 'playing atari').map((edge) => edge.to)).toEqual([
      'q learning',
      'td learning',
    ])
    expect(back.nodes['q learning'].lesson).toBe('Q-learning is…')
    expect(back.known).toEqual(expect.arrayContaining(['q learning', 'playing atari']))
    expect(back.nodes['td learning'].lesson).toBe('TD is…')
    expect(back.other?.by).toBe('contents')
    // And over again: the contents as they were left, no breakdown needed.
    const again = withSwitched(back, 'contents')
    expect(again.nodes[SECTION_PREFIX + 'S2.SS1'].expanded).toBe(true)
    expect(needs(again, SECTION_PREFIX + 'S2.SS1').map((edge) => edge.to)).toEqual(['td learning'])
  })

  it('a concept the other view held comes back with its lesson when named here', () => {
    const contents = withSwitched(byConcepts(), 'contents', { children: [], sections: parts })
    const named = withChildren(contents, SECTION_PREFIX + 'S2.SS1', [
      { name: 'Q-learning', why: 'This section is about it.' },
    ])
    expect(named.nodes['q learning'].lesson).toBe('Q-learning is…')
    expect(named.known).toContain('q learning')
  })

  it('stays as it is, knowing there are none, when the document has no contents', () => {
    const map = byConcepts()
    const switched = withSwitched(map, 'contents', { children: concepts })
    expect(switched.hasContents).toBe(false)
    expect(switched.nodes).toBe(map.nodes)
    expect(switched.other).toBeUndefined()
  })

  it('needs a breakdown to switch to a way it has never had', () => {
    const map = byConcepts()
    expect(withSwitched(map, 'contents')).toBe(map)
    expect(withSwitched(map, 'concepts')).toBe(map)
  })
})
