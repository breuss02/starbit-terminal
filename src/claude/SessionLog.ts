/* What each Claude session has shown, so that a copy of the panel can catch up
   by being sent the same messages again. The page draws them exactly as it did
   the first time.

   No vscode in here, so it can be run on its own. */

import type { OutboundMsg } from './protocol';

const KEEP = 2_500_000; // characters kept for each session: the oldest go first
const MAX_TEXT = 20_000; // the page shows 4000 characters of a tool's result

type Json = Record<string, unknown>;
interface Entry { msg: OutboundMsg; size: number; }
interface Session { slot?: number; resume?: string; entries: Entry[]; size: number; }

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** A tool's result without what the page never draws: pictures, and very long text. */
function slimBlock(b: unknown): unknown {
  if (!isObject(b)) return b;
  if (b.type === 'image' || b.type === 'document') return { type: b.type };
  if (b.type === 'text' && typeof b.text === 'string') return { ...b, text: b.text.slice(0, MAX_TEXT) };
  if (b.type !== 'tool_result') return b;
  if (typeof b.content === 'string') return { ...b, content: b.content.slice(0, MAX_TEXT) };
  return Array.isArray(b.content) ? { ...b, content: b.content.map(slimBlock) } : b;
}

function slimUser(m: Json): Json {
  const { tool_use_result: _unused, ...rest } = m;
  const message = m.message;
  if (!isObject(message) || !Array.isArray(message.content)) return rest;
  return { ...rest, message: { ...message, content: message.content.map(slimBlock) } };
}

/** The same message, small enough to send to a copy. */
export function slim(m: OutboundMsg): OutboundMsg {
  if (m.type === 'sdk' && m.msg.type === 'user') {
    return { ...m, msg: slimUser(m.msg as unknown as Json) as unknown as typeof m.msg };
  }
  if (m.type === 'history') {
    const items: typeof m.items = [];
    let size = 0;
    for (const item of [...m.items].reverse()) {
      const s = item.type === 'user' ? (slimUser(item as unknown as Json) as unknown as typeof item) : item;
      size += JSON.stringify(s).length;
      if (size > KEEP) break;
      items.unshift(s);
    }
    return { ...m, items };
  }
  return m;
}

/** The part of a message being streamed, or undefined. */
function streamed(m: OutboundMsg): { parent: string | null; type: string } | undefined {
  if (m.type !== 'sdk' || m.msg.type !== 'stream_event') return undefined;
  return { parent: m.msg.parent_tool_use_id, type: m.msg.event.type };
}

export class SessionLog {
  private readonly sessions = new Map<string, Session>();

  /** A process was started in this socket. */
  start(id: string, slot: number | undefined, resume: string | undefined): void {
    this.sessions.set(id, { slot: slot ?? this.sessions.get(id)?.slot, resume, entries: [], size: 0 });
  }

  end(id: string): void {
    this.sessions.delete(id);
  }

  clear(): void {
    this.sessions.clear();
  }

  list(): { id: string; slot?: number; resume?: string }[] {
    return Array.from(this.sessions, ([id, s]) => ({ id, slot: s.slot, resume: s.resume }));
  }

  messages(id: string): OutboundMsg[] {
    return (this.sessions.get(id)?.entries ?? []).map((e) => e.msg);
  }

  /** `m` is already slim. */
  record(m: OutboundMsg): void {
    const id = m.type === 'ask' ? m.ask.id : 'id' in m ? m.id : undefined;
    const s = id === undefined ? undefined : this.sessions.get(id);
    if (!s || m.type === 'dropped' || m.type === 'stderr') return;
    if (m.type === 'sdk' && m.msg.type === 'tool_progress') return;

    const part = streamed(m);
    if (part?.type === 'message_stop') {
      // it is complete, and the whole message is in the log as well
      this.keep(s, (e) => streamed(e)?.parent !== part.parent);
      return;
    }
    if (m.type === 'sent' && /^\/clear\s*$/.test(m.text)) {
      this.keep(s, (e) => e.type === 'sessionInfo' || e.type === 'mode' || e.type === 'model');
    }
    const size = JSON.stringify(m).length;
    s.entries.push({ msg: m, size });
    s.size += size;
    this.trim(s);
  }

  private keep(s: Session, want: (m: OutboundMsg) => boolean): void {
    s.entries = s.entries.filter((e) => want(e.msg));
    s.size = s.entries.reduce((n, e) => n + e.size, 0);
  }

  /** Forget the oldest, but never what the page needs to work: the session's
      details, and a prompt that is still waiting. */
  private trim(s: Session): void {
    if (s.size <= KEEP) return;
    const settled = new Set(s.entries.flatMap(({ msg: m }) => (m.type === 'askAnswered' || m.type === 'askCancelled' ? [m.toolUseID] : [])));
    let over = s.size - KEEP * 0.8; // some room, so it isn't done for every message
    this.keep(s, (m) => {
      if (over <= 0 || m.type === 'sessionInfo' || m.type === 'mode' || m.type === 'model') return true;
      if (m.type === 'ask' && !settled.has(m.ask.toolUseID)) return true;
      over -= JSON.stringify(m).length;
      return false;
    });
  }
}
