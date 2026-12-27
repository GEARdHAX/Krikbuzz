import http from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { MatchSimulator } from "./modules/simulator/simulator.js";
import { attachWebSocketGateway } from "./realtime/wsGateway.js";

const demoSimulator = new MatchSimulator("demo", 3000);
const app = createApp({
  getWsClientCount: () => wsGateway.getClientCount(),
  isSimulatorRunning: () => demoSimulator.isRunning(),
});
const server = http.createServer(app);
const wsGateway = attachWebSocketGateway(server);

server.listen(env.PORT, () => {
  console.log(`Krikbuzz Live backend listening on http://localhost:${env.PORT}`);

  if (env.NODE_ENV !== "test") {
    demoSimulator.start().catch((error) => {
      console.error("Failed to start demo simulator:", error);
    });
  }
});

function shutdown(): void {
  demoSimulator.stop();
  void wsGateway.close().finally(() => {
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
