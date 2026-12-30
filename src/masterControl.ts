/* The link to MasterControlProgram, the voice assistant in the menu bar.

   While it runs, prompts from the Claude deck are asked there as well as here,
   and whichever is answered first wins. It can also pass a message to a Claude
   session, or a command to a terminal.

   A Unix socket in a folder only this account can open; one JSON message per
   line. The messages are listed in MasterControlProgram's src/bridge.js.
   No vscode in here, so it can be run on its own. */

import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

const RETRY_MS = 3000;
const MAX_LINE = 8 * 1024 * 1024;
const MAX_WAITING = 64 * 1024 * 1024; // output it hasn't read yet: start over rather than fill up memory

export const SOCKET_PATH = path.join(
  os.homedir(),
  'Library/Application Support/MasterControlProgram/bridge/starbit.sock'
);

export interface LinkAsk {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  suggestions: unknown[];
  title: string;
}

export interface LinkAnswer {
  allow: boolean;
  remember: boolean;
  message: string;
  answers?: Record<string, string | string[]>;
}

export interface LinkHost {
  /** The workspace, so it can say who is asking. */
  name(): string;
  /** Prompts already open when the link comes up. */
  asks(): LinkAsk[];
  look(): unknown;
  onAnswer(id: string, answer: LinkAnswer): void;
  /** These two throw a plain-words reason when they can't. */
  onSend(session: string, text: string): void;
  onType(terminal: string, text: string): void;
  /** Its terminals, shown on Master Control's desk. onAttach throws like the two above. */
  terminals(): unknown;
  onAttach(view: string, terminal: string): void;
  /** A copy of the whole panel: its page, and the folder its files are in. */
  onMirror(view: string): unknown;
  onDetach(view: string): void;
  onInput(view: string, msg: Record<string, unknown>): void;
  onState(connected: boolean): void;
}

export class MasterControlLink {
  private socket: net.Socket | undefined;
  private timer: NodeJS.Timeout | undefined;
  private wanted = false;
  private up = false;

  constructor(
    private readonly host: LinkHost,
    private readonly socketPath = SOCKET_PATH
  ) {}

  get connected(): boolean {
    return this.up;
  }

  start(): void {
    if (this.wanted || process.platform !== 'darwin') return;
    this.wanted = true;
    this.connect();
  }

  stop(): void {
    this.wanted = false;
    clearTimeout(this.timer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.destroy();
    if (this.up) {
      this.up = false;
      this.host.onState(false);
    }
  }

  ask(ask: LinkAsk): void {
    this.write({ t: 'ask', ...ask });
  }

  askDone(id: string, outcome: string): void {
    this.write({ t: 'askDone', id, outcome });
  }

  /** Something for one of the desk's tiles. */
  view(view: string, msg: object): void {
    this.write({ t: 'view', view, msg });
  }

  private write(msg: object): void {
    if (!this.up || !this.socket) return;
    if (this.socket.writableLength > MAX_WAITING) this.socket.destroy();
    else this.socket.write(JSON.stringify(msg) + '\n');
  }

  private connect(): void {
    const socket = net.connect(this.socketPath);
    this.socket = socket;
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('connect', () => {
      if (this.socket !== socket) return;
      this.up = true;
      this.write({ t: 'hello', v: 3, app: 'StarBit', name: this.host.name() });
      for (const a of this.host.asks()) this.ask(a);
      this.host.onState(true);
    });
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      if (buffer.length > MAX_LINE) {
        socket.destroy();
        return;
      }
      for (const line of lines) {
        try {
          this.message(JSON.parse(line));
        } catch (err) {
          console.error('[starbit] Master Control message:', err);
        }
      }
    });
    socket.on('error', () => undefined); // not running, most often; close follows
    socket.on('close', () => {
      if (this.socket !== socket) return; // stopped and started again meanwhile
      this.socket = undefined;
      const was = this.up;
      this.up = false;
      if (was) this.host.onState(false);
      if (this.wanted) this.timer = setTimeout(() => this.connect(), RETRY_MS);
    });
  }

  private message(m: Record<string, unknown>): void {
    switch (m.t) {
      case 'answer':
        this.host.onAnswer(String(m.id), {
          allow: m.allow === true,
          remember: m.remember === true,
          message: typeof m.message === 'string' ? m.message : '',
          answers: m.answers as LinkAnswer['answers']
        });
        break;
      case 'look':
        this.reply(m.req, () => this.host.look());
        break;
      case 'terminals':
        this.reply(m.req, () => this.host.terminals());
        break;
      case 'attach':
        this.reply(m.req, () => this.host.onAttach(String(m.view), String(m.id)));
        break;
      case 'mirror':
        this.reply(m.req, () => this.host.onMirror(String(m.view)));
        break;
      case 'detach':
        this.host.onDetach(String(m.view));
        break;
      case 'input':
        if (m.msg && typeof m.msg === 'object') this.host.onInput(String(m.view), m.msg as Record<string, unknown>);
        break;
      case 'send':
        this.reply(m.req, () => this.host.onSend(String(m.session), String(m.text)));
        break;
      case 'type':
        this.reply(m.req, () => this.host.onType(String(m.terminal), String(m.text)));
        break;
    }
  }

  private reply(req: unknown, run: () => unknown): void {
    try {
      this.write({ t: 'result', req, ok: true, data: run() });
    } catch (err) {
      this.write({ t: 'result', req, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
}
