/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The `house` module (v9.107.0): everything a free-form visual imports from
 * the kit, under the one name the tutor writes (`import { Visual } from
 * 'house'`). The app resolves it by alias (vite.config.ts, tsconfig.app.json),
 * so the hand-written examples import it exactly as the tutor's code does;
 * the sandboxed frame hands it to compiled code by name (compile.ts).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

export {
  Choice,
  Controls,
  Legend,
  Player,
  Readout,
  Slider,
  Stage,
  TryThis,
  Visual,
  type Experiment,
} from './House'
export { usePlayback, type Playback } from './playback'
export { shown } from '../format'
