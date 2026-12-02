/* Prompt templates: the ✦ keys on the composer. Clicking one attaches the
   template as its own section of the composer; on send it goes after what
   was typed, wrapped in a <starbit-template> tag (so the transcript can fold
   it away again). Placeholders are filled in by the webview at attach time:
     {{planFile}}  where a new plan should be written (from starbit.plan.file)
     {{plan}}      the plan the roadmap is showing
     {{step}}      that plan's next unchecked step */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export interface PromptTemplate {
  label: string;
  color: string;
  text: string;
}

const COLORS = ['gold', 'mint', 'blue', 'orange', 'red', 'purple', 'cyan', 'pink'];
const MAX_TEMPLATES = 6;

const PLAN = `Write an implementation plan for the task above. Plan only — do not change any code yet.

Save it, relative to the workspace root, as {{planFile}}. StarBit's roadmap rail reads that file, so keep this structure exactly:

# <Plan title>
One short paragraph: the goal, and what "done" looks like.

## Context
What exists today, constraints, decisions already made, open questions.

## Phase 1 — <name>
- [ ] <step: one verifiable change, imperative mood, under ~80 characters>
  - files / functions touched, and how to verify it (indented plain bullets, no checkbox)
- [ ] <next step>

## Phase 2 — <name>
- [ ] …

## Risks
## Verification
How the finished work gets tested end to end.

Checkboxes (required, the roadmap tracks progress with them):
- Write every step as a markdown task-list item that starts exactly with "- [ ] " (dash, space, open bracket, space, close bracket, space) at the start of the line, with no indent.
- Never use numbered lists ("1."), plain bullets ("- step") or bold text for steps; a step without "- [ ]" is invisible to the roadmap.
- All boxes start unchecked. They get ticked later, during the build: "- [x]" for done, "- [~]" for in progress.
- Use checkboxes only for steps under a "## Phase" heading; Context, Risks and Verification use plain bullets.

Rules:
- Read the relevant code first; name real files and functions, not guesses.
- Each phase leaves the project working and testable on its own; 3–8 steps per phase.
- Order steps so each builds on the last; call out anything risky or irreversible.
- If something important is ambiguous, ask me before writing the plan.

Before you finish, re-read the saved file and check: every "## Phase" section has at least one "- [ ] " step, and no step is written any other way. Fix the file if not, then tell me the file name and how many steps it has.`;

const BUILD = `Implement the plan in {{plan}}, starting at its next unchecked step: {{step}}

How to work:
- Read the plan and the code it touches before editing. Follow the existing patterns and style; add no new dependencies unless the plan calls for them.
- One step at a time: make the change, then verify it (build, typecheck, run the relevant tests, or check it by hand). A step is not done until it is verified.
- As soon as a step is verified, tick its box in the plan file ("- [ ]" → "- [x]"); the roadmap follows those boxes. Mark the step you are working on "- [~]" while you are on it.
- If the plan turns out to be wrong or incomplete, fix the plan file first, then the code.
- Keep diffs focused on the step; no drive-by refactors. Note out-of-scope findings under the plan's Risks.
- Stop and ask before anything destructive, or when a step needs a decision the plan does not make.
- Stop at the end of the current phase and summarize: what changed, how you verified it, and what comes next.`;

export const BUILTIN_TEMPLATES: PromptTemplate[] = [
  { label: 'plan', color: 'gold', text: PLAN },
  { label: 'build', color: 'mint', text: BUILD }
];

interface RawTemplate {
  label?: unknown;
  color?: unknown;
  text?: unknown;
  file?: unknown;
}

/** `starbit.promptTemplates`, or the built-in plan + build keys when it is empty. */
export function readTemplates(): PromptTemplate[] {
  const folder = vscode.workspace.workspaceFolders?.[0];
  const raw = vscode.workspace.getConfiguration('starbit', folder?.uri).get<RawTemplate[]>('promptTemplates', []);
  if (!Array.isArray(raw) || raw.length === 0) return BUILTIN_TEMPLATES;
  const out: PromptTemplate[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    let text = typeof r.text === 'string' ? r.text : '';
    if (!text && typeof r.file === 'string' && r.file.trim()) {
      // a markdown file, relative to the workspace root (or absolute)
      const p = path.isAbsolute(r.file) ? r.file : folder ? path.join(folder.uri.fsPath, r.file) : '';
      try {
        if (p) text = fs.readFileSync(p, 'utf8');
      } catch {
        text = '';
      }
    }
    if (!text.trim()) continue;
    const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 24) : 'template';
    const color = typeof r.color === 'string' && COLORS.includes(r.color) ? r.color : COLORS[out.length % COLORS.length];
    out.push({ label, color, text: text.trim() });
    if (out.length >= MAX_TEMPLATES) break;
  }
  return out.length ? out : BUILTIN_TEMPLATES;
}
