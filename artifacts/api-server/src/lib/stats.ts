import os from "node:os";

/**
 * Lightweight process counters exposed on /health/stats for monitoring and
 * load tests. Intentionally dependency-free and lock-free.
 */
const startedAt = Date.now();
const counters = { requests: 0, errors: 0, bytesIn: 0 };

export function countRequest() {
  counters.requests += 1;
}

export function countError() {
  counters.errors += 1;
}

export function snapshot(extra: { openRooms: number; onlinePlayers: number }) {
  const memory = process.memoryUsage();
  return {
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    requests: counters.requests,
    errors: counters.errors,
    openRooms: extra.openRooms,
    onlinePlayers: extra.onlinePlayers,
    rssMb: Math.round(memory.rss / 1024 / 1024),
    heapMb: Math.round(memory.heapUsed / 1024 / 1024),
    node: process.version,
    loadavg1: Number((os.loadavg()[0] ?? 0).toFixed(2)),
  };
}
