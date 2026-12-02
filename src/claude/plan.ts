/* Plan files for the roadmap rail: find the plan markdown in the workspace
   (`starbit.plan.file`, a glob relative to the workspace root, set per repo in
   .vscode/settings.json), parse its phases and `- [ ]` steps, and re-post it
   whenever the file changes on disk (Claude ticking a box moves the traveller). */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export type StepState = 'todo' | 'doing' | 'done';

export interface PlanStep {
  text: string;
  /** 1-based line in the file, for "open at step". */
  line: number;
  state: StepState;
}

export interface PlanPhase {
  title: string;
  line: number;
  steps: PlanStep[];
}

export interface ParsedPlan {
  title: string;
  phases: PlanPhase[];
  /** false = the file has no `- [ ]` boxes; its `##` headings stand in as unchecked steps. */
  checkboxes: boolean;
}

export interface PlanPayload {
  /** The glob from `starbit.plan.file`. */
  pattern: string;
  /** Workspace-relative paths of every match, newest first. */
  files: string[];
  /** The plan shown (absolute path / relative path), or null when nothing matches. */
  file: string | null;
  rel: string | null;
  plan: ParsedPlan | null;
}

export const DEFAULT_PLAN_PATTERN = 'Plan-*.md';
const PIN_KEY = 'starbit.plan.pinned';

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BOX_RE = /^(\s*)[-*+]\s+\[([ xX~\-/])\]\s+(.*)$/;
const FENCE_RE = /^\s*(```|~~~)/;

/** Markdown inline → plain text for a label. */
function plain(s: string): string {
  return s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|\W)[*_](\S.*?\S|\S)[*_](?=\W|$)/g, '$1$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pure: markdown text → phases and steps. Exported for tests. */
export function parsePlan(text: string, fallbackTitle: string): ParsedPlan {
  const lines = text.split(/\r?\n/);
  let title = '';
  let inFence = false;

  type Group = PlanPhase & { indents: number[]; level: number };
  const groups: Group[] = [];
  const h2: PlanPhase[] = [];
  let cur: Group | null = null;

  lines.forEach((raw, i) => {
    if (FENCE_RE.test(raw)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const h = raw.match(HEADING_RE);
    if (h) {
      const level = h[1].length;
      const t = plain(h[2]);
      if (level === 1) {
        if (!title) title = t;
        return;
      }
      cur = { title: t, line: i + 1, steps: [], indents: [], level };
      groups.push(cur);
      if (level === 2) h2.push({ title: t, line: i + 1, steps: [] });
      return;
    }
    const b = raw.match(BOX_RE);
    if (b) {
      if (!cur) {
        cur = { title: title || fallbackTitle, line: 1, steps: [], indents: [], level: 2 };
        groups.push(cur);
      }
      const mark = b[2];
      const state: StepState = mark === ' ' ? 'todo' : mark === 'x' || mark === 'X' ? 'done' : 'doing';
      cur.steps.push({ text: plain(b[3]), line: i + 1, state });
      cur.indents.push(b[1].replace(/\t/g, '  ').length);
    }
  });

  title = title || fallbackTitle;
  const phases: PlanPhase[] = [];
  for (const g of groups) {
    if (!g.steps.length) continue;
    // only the outermost boxes are steps; nested ones are sub-points of a step
    const top = Math.min(...g.indents);
    const steps = g.steps.filter((_, k) => g.indents[k] === top);
    phases.push({ title: g.title, line: g.line, steps });
  }
  if (phases.length) return { title, phases, checkboxes: true };

  // no boxes yet: the `##` sections are the route, with no progress known
  const steps = h2.map((x) => ({ text: x.title, line: x.line, state: 'todo' as StepState }));
  return { title, phases: steps.length ? [{ title, line: 1, steps }] : [], checkboxes: false };
}

/** Watches the plan glob in the first workspace folder and posts the parsed plan. */
export class PlanWatcher implements vscode.Disposable {
  private watcher: vscode.FileSystemWatcher | undefined;
  private timer: NodeJS.Timeout | undefined;
  private last: PlanPayload | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly post: (p: PlanPayload) => void
  ) {}

  private folder(): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.[0];
  }

  pattern(): string {
    const f = this.folder();
    const raw = vscode.workspace.getConfiguration('starbit', f?.uri).get<string>('plan.file', DEFAULT_PLAN_PATTERN);
    const p = String(raw || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
    return p || DEFAULT_PLAN_PATTERN;
  }

  /** (Re)start watching: on boot and whenever `starbit.plan.file` changes. */
  start(): void {
    this.watcher?.dispose();
    this.watcher = undefined;
    const f = this.folder();
    if (f) {
      const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(f, this.pattern()));
      w.onDidChange(() => this.schedule());
      w.onDidDelete(() => this.schedule());
      // a new plan file is the one being worked on: drop any pin so it shows
      w.onDidCreate(() => {
        void this.context.workspaceState.update(PIN_KEY, undefined);
        this.schedule();
      });
      this.watcher = w;
    }
    void this.refresh();
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.refresh(), 150);
  }

  /** The most recent payload (for boot), or undefined before the first scan. */
  current(): PlanPayload | undefined {
    return this.last;
  }

  /** Show another match: `rel`, or the next one after the current plan. */
  async pick(rel?: string): Promise<void> {
    const files = this.last?.files ?? [];
    if (!files.length) return;
    let next = rel && files.includes(rel) ? rel : undefined;
    if (!next) {
      const i = this.last?.rel ? files.indexOf(this.last.rel) : -1;
      next = files[(i + 1) % files.length];
    }
    // picking the newest again means "follow the newest", not a pin
    await this.context.workspaceState.update(PIN_KEY, next === files[0] ? undefined : next);
    await this.refresh();
  }

  async refresh(): Promise<void> {
    const pattern = this.pattern();
    const f = this.folder();
    const none: PlanPayload = { pattern, files: [], file: null, rel: null, plan: null };
    if (!f) return this.emit(none);

    let uris: vscode.Uri[] = [];
    try {
      uris = await vscode.workspace.findFiles(new vscode.RelativePattern(f, pattern), '**/node_modules/**', 100);
    } catch {
      /* a malformed glob: treat as no matches */
    }
    const found = uris
      .filter((u) => /\.(md|markdown)$/i.test(u.fsPath))
      .map((u) => {
        let mtime = 0;
        try {
          mtime = fs.statSync(u.fsPath).mtimeMs;
        } catch {
          /* vanished between find and stat */
        }
        return { abs: u.fsPath, rel: path.relative(f.uri.fsPath, u.fsPath).replace(/\\/g, '/'), mtime };
      })
      .filter((x) => x.mtime > 0)
      .sort((a, b) => b.mtime - a.mtime);
    if (!found.length) return this.emit(none);

    const pinned = this.context.workspaceState.get<string>(PIN_KEY);
    const pick = found.find((x) => x.rel === pinned) ?? found[0];
    let text = '';
    try {
      text = fs.readFileSync(pick.abs, 'utf8');
    } catch {
      return this.emit(none);
    }
    const fallback = path.basename(pick.abs).replace(/\.(md|markdown)$/i, '');
    this.emit({
      pattern,
      files: found.map((x) => x.rel),
      file: pick.abs,
      rel: pick.rel,
      plan: parsePlan(text, fallback)
    });
  }

  private emit(p: PlanPayload): void {
    this.last = p;
    this.post(p);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.watcher?.dispose();
  }
}
