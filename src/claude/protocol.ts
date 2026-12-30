/* Message protocol between the Claude webview and the extension host.
   All transcript state lives in the webview; the extension is a dumb
   Agent SDK broker (mirrors the terminal view, where it is a dumb pty
   broker). */

import type {
  PermissionMode,
  PermissionResult,
  PermissionUpdate,
  SDKMessage
} from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };

import type { HistoryEntry } from './transcript';
import type { PlanPayload } from './plan';
import type { PromptTemplate } from './templates';
import type { Pet } from './pets';

export type Theme = 'light' | 'dark';

/** What the left rail shows (`starbit.claude.leftRail`). */
export type LeftRail = 'roadmap' | 'stats';

/* ---- webview → extension ------------------------------------------- */

export type InboundMsg =
  | { type: 'ready' }
  /** `slot`: which socket it sits in */
  | { type: 'create'; id: string; slot?: number; resume?: string }
  | { type: 'send'; id: string; text: string }
  | { type: 'answer'; id: string; toolUseID: string; result: PermissionResult; label?: string; ok?: boolean }
  | { type: 'interrupt'; id: string }
  | { type: 'setMode'; id: string; mode: PermissionMode }
  | { type: 'setModel'; id: string; model: string }
  /** `restart`: a `create` for the same socket follows */
  | { type: 'kill'; id: string; restart?: boolean }
  /** the session in front, so a copy of the panel opens on the same one */
  | { type: 'active'; id: string }
  | { type: 'setTheme'; theme: Theme }
  | { type: 'openFile'; path: string }
  | { type: 'dropFile'; id: string; name: string; data: string }
  | { type: 'rails'; stats: boolean; termPx: number }
  | { type: 'setLeftRail'; rail: LeftRail }
  | { type: 'planPick'; rel?: string }
  | { type: 'planRefresh' }
  | { type: 'petName'; id: string; name: string }
  | { type: 'petRelease'; id: string };

/* ---- extension → webview ------------------------------------------- */

export interface AskPayload {
  id: string;
  toolUseID: string;
  tool: string;
  input: Record<string, unknown>;
  title?: string;
  displayName?: string;
  description?: string;
  decisionReason?: string;
  suggestions: PermissionUpdate[];
}

/** The side rails: whether stats is collapsed to a strip, and the width the terminal was dragged to (0 = default).
    (The terminal's own fold is not saved: it always starts folded.) */
export interface RailsState {
  stats: boolean;
  termPx: number;
}

export interface ResumableSession {
  id: string;
  title: string;
  at: number;
}

export type OutboundMsg =
  | {
      type: 'boot';
      theme: Theme;
      cwd: string;
      defaultMode: PermissionMode;
      model: string;
      resumable: ResumableSession[];
      sidePanels: boolean;
      rails: RailsState;
      leftRail: LeftRail;
      templates: PromptTemplate[];
      plan: PlanPayload | null;
      pets: Pet[];
      /** only in a copy of the panel: the sessions there are already */
      sessions?: { id: string; slot?: number; resume?: string }[];
      active?: string;
    }
  /** a copy has been sent everything its sessions have shown so far */
  | { type: 'caughtUp' }
  /** done in another view of the panel: a session was started in a socket, or
      closed, or its mode or model was changed */
  | { type: 'opened'; id: string; slot?: number; resume?: string }
  | { type: 'closed'; id: string }
  | { type: 'mode'; id: string; mode: PermissionMode }
  | { type: 'model'; id: string; model: string }
  | { type: 'sdk'; id: string; msg: SDKMessage }
  | {
      /** The process is up and answering control requests (sent before any turn). */
      type: 'sessionInfo';
      id: string;
      mode: PermissionMode;
      commands: { name: string; description: string; argumentHint: string }[];
      models: { value: string; displayName: string; description: string }[];
    }
  | { type: 'ask'; ask: AskPayload }
  | { type: 'askCancelled'; id: string; toolUseID: string }
  /** answered from MasterControlProgram, or in another view: close the card */
  | { type: 'askAnswered'; id: string; toolUseID: string; ok: boolean; label: string; mode?: PermissionMode }
  /** a message sent from MasterControlProgram, or in another view: show it as if it was typed here */
  | { type: 'sent'; id: string; text: string; at?: number }
  | { type: 'resumable'; items: ResumableSession[] }
  | { type: 'dropped'; id: string; path: string }
  | { type: 'history'; id: string; items: HistoryEntry[] }
  | { type: 'context'; id: string; pct: number; total: number; max: number }
  | { type: 'sessionError'; id: string; message: string }
  | { type: 'sessionEnded'; id: string }
  | { type: 'stderr'; id: string; data: string }
  | { type: 'spawnError'; id: string; message: string }
  | { type: 'setTheme'; theme: Theme }
  | { type: 'sidePanels'; on: boolean }
  | { type: 'leftRail'; rail: LeftRail }
  | { type: 'templates'; items: PromptTemplate[] }
  | ({ type: 'plan' } & PlanPayload)
  /** the yard; `hatched` = the id of a pet just earned (show its hatching) */
  | { type: 'pets'; pets: Pet[]; hatched?: string }
  | { type: 'newSession' }
  | { type: 'stopSession' };
