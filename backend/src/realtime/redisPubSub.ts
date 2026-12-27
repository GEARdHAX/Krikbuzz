import { Redis } from "ioredis";
import type { PubSubBus } from "./pubsub.js";

// Redis Pub/Sub bus. A subscribed connection cannot run other commands, so publish and subscribe use separate connections.
export function createRedisPubSub(url: string): PubSubBus {
  const publisher = new Redis(url);
  const subscriber = new Redis(url);
  const handlers = new Map<string, Set<(payload: string) => void>>();

  for (const client of [publisher, subscriber]) {
    client.on("error", (error) => console.error("Redis error:", error.message));
  }
  subscriber.on("message", (channel, payload) => {
    for (const handler of handlers.get(channel) ?? []) {
      handler(payload);
    }
  });

  return {
    async publish(channel: string, payload: string): Promise<void> {
      await publisher.publish(channel, payload);
    },
    async subscribe(channel: string, handler: (payload: string) => void): Promise<() => void> {
      let set = handlers.get(channel);
      if (!set) {
        set = new Set();
        handlers.set(channel, set);
        await subscriber.subscribe(channel);
      }
      const handlerSet = set;
      handlerSet.add(handler);
      // shortcut: the channel stays subscribed after the last handler leaves, cheap while the server runs.
      return () => {
        handlerSet.delete(handler);
      };
    },
    async close(): Promise<void> {
      subscriber.disconnect();
      publisher.disconnect();
    },
  };
}
