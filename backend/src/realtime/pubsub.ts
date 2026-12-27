import { EventEmitter } from "node:events";

export interface PubSubBus {
  publish(channel: string, payload: string): Promise<void>;
  subscribe(channel: string, handler: (payload: string) => void): Promise<() => void>;
  close(): Promise<void>;
}

/**
 * Shared in-memory Pub/Sub bus matching the Redis Pub/Sub contract.
 * Used in automated multi-instance tests and single-node local development.
 */
export function createInMemoryPubSub(): PubSubBus {
  const emitter = new EventEmitter();

  return {
    async publish(channel: string, payload: string): Promise<void> {
      emitter.emit(channel, payload);
    },
    async subscribe(
      channel: string,
      handler: (payload: string) => void
    ): Promise<() => void> {
      emitter.on(channel, handler);
      return () => {
        emitter.off(channel, handler);
      };
    },
    async close(): Promise<void> {
      emitter.removeAllListeners();
    },
  };
}
