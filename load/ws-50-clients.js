// Load test: 50 fans watch the live match at once.
// Checks that each live ball reaches every client within 1 second and that no sequence numbers go missing.
//
// Run against a live server:
//   k6 run -e WS_URL=wss://your-api.example.com/ws -e MATCH_ID=demo load/ws-50-clients.js
//
// Latency is measured as (client receive time - server send time), so the load generator and
// the server should share a clock (run k6 on the same machine, or sync both with NTP).

import http from "k6/http";
import ws from "k6/ws";
import { Counter, Trend } from "k6/metrics";

const WS_URL = __ENV.WS_URL || "ws://localhost:4000/ws";
const API_URL = __ENV.API_URL || "http://localhost:4000";
const MATCH_ID = __ENV.MATCH_ID || "demo";
const WATCH_SECONDS = Number(__ENV.WATCH_SECONDS || 120);
const CLIENTS = Number(__ENV.CLIENTS || 50);

const deliveryLatency = new Trend("ball_delivery_ms", true);
const sequenceGaps = new Counter("ball_sequence_gaps");
const ballsReceived = new Counter("balls_received");

export const options = {
  scenarios: {
    fans: {
      executor: "constant-vus",
      vus: CLIENTS,
      duration: `${WATCH_SECONDS}s`,
    },
  },
  thresholds: {
    // Evaluation target: every ball within 1 second.
    ball_delivery_ms: ["p(95)<1000", "max<1000"],
    ball_sequence_gaps: ["count==0"],
  },
};

// Each fan starts from the match's current sequence number, as the web app does.
export function setup() {
  const response = http.get(`${API_URL}/api/matches/${encodeURIComponent(MATCH_ID)}`);
  if (response.status !== 200) {
    throw new Error(`Could not read match ${MATCH_ID}: HTTP ${response.status}`);
  }
  return { since: response.json().match.lastSeq };
}

export default function (data) {
  const url = `${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}&since=${data.since}`;

  ws.connect(url, {}, function (socket) {
    let lastSeq = data.since;

    socket.on("message", (raw) => {
      const frame = JSON.parse(raw);
      if (frame.type !== "ball") {
        return;
      }

      ballsReceived.add(1);
      // Replayed history has no sentAt, so only live balls are timed.
      if (typeof frame.sentAt === "number") {
        deliveryLatency.add(Date.now() - frame.sentAt);
      }

      if (frame.seq !== lastSeq + 1) {
        sequenceGaps.add(1);
      }
      lastSeq = frame.seq;
    });

    socket.setTimeout(function () {
      socket.close();
    }, WATCH_SECONDS * 1000);
  });
}
