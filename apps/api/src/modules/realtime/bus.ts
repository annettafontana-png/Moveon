import { Logger } from '@nestjs/common';
import { EventEmitter } from 'events';
import Redis from 'ioredis';

export interface RealtimeBus {
  publish(channel: string, payload: unknown): Promise<void>;
  /** Returns an unsubscribe function. */
  subscribe(channel: string, handler: (payload: any) => void): () => void;
}
export const REALTIME_BUS = 'REALTIME_BUS';

/** Single-instance only. Fine for local dev; use Redis when running more than one API instance. */
export class InMemoryBus implements RealtimeBus {
  private ee = new EventEmitter().setMaxListeners(0);
  async publish(ch: string, payload: unknown) { this.ee.emit(ch, payload); }
  subscribe(ch: string, h: (p: any) => void) { this.ee.on(ch, h); return () => this.ee.off(ch, h); }
}

/** Redis pub/sub so every API instance sees every event. */
export class RedisBus implements RealtimeBus {
  private pub: Redis; private sub: Redis;
  private handlers = new Map<string, Set<(p: any) => void>>();
  constructor(url: string) {
    this.pub = new Redis(url); this.sub = new Redis(url);
    this.sub.on('message', (ch, msg) => {
      let data: unknown; try { data = JSON.parse(msg); } catch { return; }
      this.handlers.get(ch)?.forEach((h) => h(data));
    });
  }
  async publish(ch: string, payload: unknown) { await this.pub.publish(ch, JSON.stringify(payload)); }
  subscribe(ch: string, h: (p: any) => void) {
    let set = this.handlers.get(ch);
    if (!set) { set = new Set(); this.handlers.set(ch, set); void this.sub.subscribe(ch); }
    set.add(h);
    return () => {
      const s = this.handlers.get(ch); if (!s) return;
      s.delete(h);
      if (s.size === 0) { this.handlers.delete(ch); void this.sub.unsubscribe(ch); }
    };
  }
}

export function createBus(): RealtimeBus {
  const log = new Logger('RealtimeBus');
  if (process.env.REDIS_URL) { log.log('Using Redis bus'); return new RedisBus(process.env.REDIS_URL); }
  log.warn('REDIS_URL not set: using in-memory bus (single instance only)');
  return new InMemoryBus();
}
