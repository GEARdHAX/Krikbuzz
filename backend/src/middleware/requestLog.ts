import type { NextFunction, Request, Response } from "express";

// One line per API request: method, path, status and duration. The query string, headers and bodies are never logged,
// because they can hold tokens or chat text. WebSocket frames are not logged.
export function requestLog(req: Request, res: Response, next: NextFunction): void {
  // Read the path now: routers rewrite req.path while the request is still being handled.
  const path = req.originalUrl.split("?")[0];
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(JSON.stringify({ type: "request", ts: new Date().toISOString(), method: req.method, path, status: res.statusCode, ms: Math.round(ms) }));
  });
  next();
}
