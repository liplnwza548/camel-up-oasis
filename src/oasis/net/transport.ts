// Room transport: one message bus per room code.
// Default = BroadcastChannel (same machine, zero config). Supabase Realtime is
// loaded lazily so the dependency never enters Vitest/Node runs and stays out of
// the initial bundle.
import type { RoomMessage } from './types.js';

export interface RoomTransport {
  readonly mode: 'supabase' | 'local';
  connect(roomCode: string, onMessage: (msg: RoomMessage) => void): Promise<void>;
  send(msg: RoomMessage): void;
  disconnect(): void;
}

export function isRoomMessage(value: unknown): value is RoomMessage {
  if (!value || typeof value !== 'object') return false;
  const t = (value as { type?: unknown }).type;
  return typeof t === 'string' && t.length > 0;
}

export class LocalChannelTransport implements RoomTransport {
  readonly mode = 'local' as const;
  private channel: BroadcastChannel | null = null;

  async connect(roomCode: string, onMessage: (msg: RoomMessage) => void): Promise<void> {
    this.disconnect();
    const ch = new BroadcastChannel(`oasis-room:${roomCode}`);
    ch.onmessage = (ev: MessageEvent) => {
      if (isRoomMessage(ev.data)) onMessage(ev.data);
    };
    this.channel = ch;
  }

  send(msg: RoomMessage): void {
    this.channel?.postMessage(msg);
  }

  disconnect(): void {
    if (this.channel) {
      this.channel.onmessage = null;
      this.channel.close();
      this.channel = null;
    }
  }
}

type SupabaseModule = typeof import('@supabase/supabase-js');
type SupabaseClient = import('@supabase/supabase-js').SupabaseClient;
type SupabaseChannel = ReturnType<SupabaseClient['channel']>;

export class SupabaseRoomTransport implements RoomTransport {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient | null = null;
  private channel: SupabaseChannel | null = null;

  constructor(private readonly url: string, private readonly key: string) {}

  async connect(roomCode: string, onMessage: (msg: RoomMessage) => void): Promise<void> {
    this.disconnect();
    const mod = (await import('@supabase/supabase-js')) as SupabaseModule;
    const client = mod.createClient(this.url, this.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.client = client;
    const ch = client.channel(`oasis-room:${roomCode}`, {
      config: { broadcast: { self: false, ack: false } },
    });
    this.channel = ch;
    await new Promise<void>((resolve, reject) => {
      ch.on('broadcast', { event: 'msg' }, (payload: { payload?: unknown }) => {
        const msg = (payload as { payload?: unknown } | undefined)?.payload;
        if (isRoomMessage(msg)) onMessage(msg);
      }).subscribe((status: string) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          reject(new Error(`realtime ${status}`));
        }
      });
    });
  }

  send(msg: RoomMessage): void {
    void this.channel?.send({ type: 'broadcast', event: 'msg', payload: msg });
  }

  disconnect(): void {
    if (this.channel) {
      if (this.client) void this.client.removeChannel(this.channel);
      this.channel = null;
    }
    this.client = null;
  }
}

export interface TransportOptions {
  forceLocal?: boolean;
  url?: string;
  key?: string;
}

interface ViteEnv { env?: Record<string, string | undefined> }

export function readTransportEnv(): { url: string; key: string; forced: boolean } {
  const env = (import.meta as unknown as ViteEnv).env ?? {};
  return {
    url: env.VITE_SUPABASE_URL ?? '',
    key: env.VITE_SUPABASE_ANON_KEY ?? '',
    forced: env.VITE_TRANSPORT === 'local',
  };
}

/** Supabase when configured, otherwise the zero-setup BroadcastChannel bus. */
export function createTransport(
  roomCode: string, opts: TransportOptions = {},
): RoomTransport {
  const env = readTransportEnv();
  const url = opts.url ?? env.url;
  const key = opts.key ?? env.key;
  const local = opts.forceLocal === true || env.forced || !url || !key;
  void roomCode;
  return local ? new LocalChannelTransport() : new SupabaseRoomTransport(url, key);
}
