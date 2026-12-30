/* Lets a terminal be shown, and typed into, outside the panel: a tile on
   MasterControlProgram's desk. A view attaches to a pane that is already
   running, catches up from its recent output, and leaves it running when it
   detaches.

   A shell has one size, so it is sized for whoever typed last. The others are
   told that size and show it until they are typed into.
   No vscode in here, so it can be run on its own. */

const KEEP = 400_000; // characters of output kept for each pane
const MAX_INPUT = 1024 * 1024;
const PANEL = ''; // the owner when it is StarBit's own panel

/** What a terminal answers by itself when a program asks it something. Every
    view answers, so only the owner's may reach the shell. */
const REPLY =
  // eslint-disable-next-line no-control-regex
  /^(?:\x1b\[[?>]?[\d;]*\$?[cnRyt]|\x1b\[[IO]|\x1b[\]P][^\x07\x1b]*(?:\x07|\x1b\\))+$/;

interface Size { cols: number; rows: number; }
interface Pane { size: Size; panelSize: Size; owner: string; history: string; }
interface View { id: string; size?: Size; }

export interface ViewDeps {
  write(id: string, data: string): void;
  resize(id: string, cols: number, rows: number): void;
  toPanel(message: object): void;
  toView(view: string, message: object): void;
}

const sizeOf = (m: Record<string, unknown>): Size | undefined => {
  const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 2 && (n as number) <= 1000;
  return ok(m.cols) && ok(m.rows) ? { cols: m.cols, rows: m.rows } : undefined;
};

export class PaneViews {
  private panes = new Map<string, Pane>();
  private views = new Map<string, View>();

  constructor(private readonly d: ViewDeps) {}

  /* ---- what happens to the pane ---- */

  /** A shell started in it, at the panel's size. */
  opened(id: string, cols: number, rows: number): void {
    const size = { cols, rows };
    this.panes.set(id, { size, panelSize: size, owner: PANEL, history: '' });
    this.tell(id, { type: 'size', ...size });
  }

  output(id: string, data: string): void {
    const p = this.panes.get(id);
    if (!p) return;
    p.history += data;
    if (p.history.length > KEEP * 1.25) {
      // start on a new line, so it doesn't begin halfway through a color code
      const cut = p.history.length - KEEP;
      const line = p.history.indexOf('\n', cut);
      p.history = p.history.slice(line < 0 ? cut : line + 1);
    }
    this.tell(id, { type: 'output', data });
  }

  /** Something else the views should know: it was cleared, or its shell ended. */
  tell(id: string, message: object): void {
    for (const [view, v] of this.views) if (v.id === id) this.d.toView(view, message);
  }

  closed(id: string): void {
    this.panes.delete(id);
    for (const [view, v] of [...this.views]) {
      if (v.id !== id) continue;
      this.views.delete(view);
      this.d.toView(view, { type: 'gone' });
    }
  }

  /* ---- the panel ---- */

  /** Whether what the panel sent should go to the shell. */
  fromPanel(id: string, data: string): boolean {
    return this.typed(id, PANEL, data);
  }

  panelResized(id: string, cols: number, rows: number): void {
    const p = this.panes.get(id);
    if (!p) return;
    p.panelSize = { cols, rows };
    if (p.owner === PANEL) this.setSize(id, p, p.panelSize);
    else this.d.toPanel({ type: 'size', id, ...p.size });
  }

  /** It was clicked in there, so it gets the panel's size. */
  panelTakes(id: string): void {
    const p = this.panes.get(id);
    if (p) this.give(id, p, PANEL);
  }

  /** What a view needs to catch up, or undefined if there is no such pane. */
  now(id: string): (Size & { history: string }) | undefined {
    const p = this.panes.get(id);
    return p && { ...p.size, history: p.history };
  }

  /* ---- the views ---- */

  attach(view: string, id: string): void {
    const p = this.panes.get(id);
    if (!p) throw new Error('That terminal isn’t open any more.');
    this.detach(view);
    this.views.set(view, { id });
    this.d.toView(view, { type: 'attached', ...p.size, history: p.history });
  }

  detach(view: string): void {
    const v = this.views.get(view);
    if (!v) return;
    this.views.delete(view);
    const p = this.panes.get(v.id);
    if (p?.owner === view) this.give(v.id, p, PANEL);
  }

  detachAll(): void {
    for (const view of [...this.views.keys()]) this.detach(view);
  }

  /** Only what a tile needs, and only for the pane it is attached to. */
  fromView(view: string, m: Record<string, unknown>): void {
    const v = this.views.get(view);
    const p = v && this.panes.get(v.id);
    if (!v || !p) return;
    if (m.type === 'data' && typeof m.data === 'string' && m.data.length <= MAX_INPUT) {
      if (this.typed(v.id, view, m.data)) this.d.write(v.id, m.data);
    } else if (m.type === 'resize') {
      v.size = sizeOf(m) ?? v.size;
      if (p.owner === view && v.size) this.setSize(v.id, p, v.size);
      else this.d.toView(view, { type: 'size', ...p.size });
    } else if (m.type === 'take') this.give(v.id, p, view);
  }

  /* ---- whose size it has ---- */

  private typed(id: string, who: string, data: string): boolean {
    const p = this.panes.get(id);
    if (!p || p.owner === who) return true;
    if (REPLY.test(data)) return false;
    this.give(id, p, who);
    return true;
  }

  private give(id: string, p: Pane, who: string): void {
    if (p.owner === who) return;
    p.owner = who;
    this.setSize(id, p, (who === PANEL ? p.panelSize : this.views.get(who)?.size) ?? p.size);
  }

  private setSize(id: string, p: Pane, size: Size): void {
    if (p.size.cols !== size.cols || p.size.rows !== size.rows) this.d.resize(id, size.cols, size.rows);
    p.size = size;
    if (p.owner !== PANEL || this.hasViews(id)) this.d.toPanel({ type: 'size', id, ...size });
    this.tell(id, { type: 'size', ...size });
  }

  private hasViews(id: string): boolean {
    return [...this.views.values()].some((v) => v.id === id);
  }
}
