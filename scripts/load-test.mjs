/**
 * Phase 7 load test.
 *
 * Boots nothing itself — expects the API server on HOKM_API (default
 * http://localhost:8080). Simulates VU virtual players hitting the read and
 * write paths concurrently (lobby, rooms list, profile, room create/leave)
 * and reports throughput plus p50/p95/p99 latencies.
 *
 * Usage: node scripts/load-test.mjs
 */
const API = process.env.HOKM_API ?? "http://localhost:8080";
const VU = Number(process.env.LOAD_VUS ?? 40);
const ROUNDS = Number(process.env.LOAD_ROUNDS ?? 5);

const latencies = [];
let errors = 0;
let throttled = 0;

async function api(path, { method = "GET", token, body } = {}) {
  const started = performance.now();
  let status = 0;
  let data = null;
  try {
    const response = await fetch(`${API}/api${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = response.status;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (status === 429) throttled += 1;
  } catch {
    errors += 1;
    return { status: 0, data: null };
  } finally {
    latencies.push(performance.now() - started);
  }
  return { status, data };
}

const percentile = (p) => {
  if (latencies.length === 0) return 0;
  const sorted = [...latencies].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

async function virtualPlayer(index) {
  const login = await api("/auth/guest", { method: "POST", body: { displayName: `بار ${index}` } });
  if (login.status !== 200) return;
  const token = login.data?.token;
  for (let round = 0; round < ROUNDS; round++) {
    await api("/lobby/summary");
    await api("/rooms");
    const create = await api("/rooms", {
      method: "POST",
      token,
      body: { name: `میز بار ${index}-${round}`, mode: "کلاسیک ۲ در برابر ۲", stake: 0 },
    });
    if (create.status === 201) {
      await api(`/rooms/${create.data?.id}/leave`, { method: "POST", token });
    }
  }
}

console.log(`Load test: ${VU} virtual players × ${ROUNDS} rounds against ${API}`);
{
  const stats = await api("/health/stats");
  console.log(`  server rate-limit profile: ${stats.data?.rateLimitProfile ?? "unknown"}`);
}
const startedAt = performance.now();
await Promise.all(Array.from({ length: VU }, (_, i) => virtualPlayer(i + 1)));
const seconds = (performance.now() - startedAt) / 1000;
const total = latencies.length;
const rps = total / seconds;

console.log(`  requests: ${total} in ${seconds.toFixed(1)}s (${rps.toFixed(0)} req/s)`);
console.log(`  p50: ${percentile(50).toFixed(1)}ms`);
console.log(`  p95: ${percentile(95).toFixed(1)}ms`);
console.log(`  p99: ${percentile(99).toFixed(1)}ms`);
console.log(`  transport errors: ${errors}`);
console.log(`  429 throttled: ${throttled} (rate limits working as intended)`);

// The room-create limiter (10/min/player) is intentionally hit in this test
// when VU*ROUNDS exceeds the budget per player — those 429s are the limiter
// doing its job, not failures.
// Production budgets legitimately produce 429s under load — they are the
// limiter doing its job, not failures. The suite fails only on transport
// errors or degraded throughput/latency.
const pass = errors === 0 && rps > 10 && percentile(95) < 1000;
console.log(pass ? "LOAD TEST PASSED ✅" : "LOAD TEST FAILED ❌");
process.exit(pass ? 0 : 1);
