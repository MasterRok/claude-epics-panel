// What the two `$.state` values start as. The atoms themselves are declared
// in `hooks/register.tsx`: the engine wants every read and write of state to
// name its atom in the file that makes the call.
import type { Loaded, ViewState } from './model'

export const EMPTY_LOADED: Loaded = {
  epics: [],
  sessions: [],
  stored: [],
  repoOfCwd: {},
  githubAt: null,
  staleSince: null,
  notes: [],
  ghProblem: null,
  sessionsFailed: false,
  selfId: null,
  hasSeenPrompt: false,
  pendingBrief: null,
}

export const DEFAULT_VIEW: ViewState = {
  mode: 'flow',
  hideDone: true,
  epicKey: null,
  ticket: null,
  openWaves: [],
  refusedOpen: null,
  zoom: 100,
  pan: { x: 0, y: 0 },
}
