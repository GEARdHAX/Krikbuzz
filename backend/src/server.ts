import http from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { MatchSimulator, setBallPublisher } from "./modules/simulator/simulator.js";
import { attachWebSocketGateway, BALL_CHANNEL } from "./realtime/wsGateway.js";
import { createRedisPubSub } from "./realtime/redisPubSub.js";

const demoSimulator = new MatchSimulator("demo", 3000);
// Only one instance should run the simulator. Other instances set SIMULATOR_ENABLED=false and receive balls over Redis.
const redisBus = env.REDIS_PUBSUB === "true" && env.REDIS_URL ? createRedisPubSub(env.REDIS_URL) : null;
if (redisBus) {
  setBallPublisher((event) => redisBus.publish(BALL_CHANNEL, JSON.stringify(event)));
}

const app = createApp({
  getWsClientCount: () => wsGateway.getClientCount(),
  isSimulatorRunning: () => demoSimulator.isRunning(),
});
const server = http.createServer(app);
const wsGateway = attachWebSocketGateway(server, { pubsub: redisBus ?? undefined });

server.listen(env.PORT, () => {
  console.log(`Krikbuzz Live backend listening on http://localhost:${env.PORT}`);

  if (env.NODE_ENV !== "test" && env.SIMULATOR_ENABLED === "true") {
    demoSimulator.start().catch((error) => {
      console.error("Failed to start demo simulator:", error);
    });
  }
});

function shutdown(): void {
  demoSimulator.stop();
  void wsGateway.close().finally(() => {
    void redisBus?.close();
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
