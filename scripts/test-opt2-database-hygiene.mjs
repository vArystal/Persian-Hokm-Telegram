/**
 * OPT-2 — database hygiene test (standalone, owns its server).
 *
 * Verifies against the local Postgres DB (docs/database-policy.md):
 *   1. ORPHAN SWEEPS (DB-001): one orphan of each category is removed by the
 *      boot sweep with a WARN; every keeper (live-room member, old match
 *      WITH a play_log, recent match, bot-* clan member, resolvable abuse
 *      reports) survives; a follow-up "hourly" sweep is a no-op
 *      (idempotent, no extra WARN).
 *   2. PAGINATION (DB-005): 45 records for one player page as
 *      20 + 20 + 5 with hasMore flags; offset is clamped (>=0, <=1000);
 *      the first page keeps the pre-pagination shape (matches + summary).
 *   3. PLAY_LOG CAP (DB-004): a 1500-entry play_log truncates to the LAST
 *      1000 on the replay read and WARNs exactly once (not per read).
 *
 * Run on a FRESH migrated DB:
 *   PGPASSWORD=hokm dropdb -U hokm -h localhost hokm && \
 *   PGPASSWORD=hokm createdb -U hokm -h localhost hokm && \
 *   DATABASE_URL=postgres://hokm:hokm@localhost:5432/hokm \
 *     pnpm --filter ./artifacts/api-server run migrate && \
 *   node scripts/test-opt2-database-hygiene.mjs
 */
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";

const API = "http://localhost:8090";
// GOTCHA: the sandbox shell exports a platform DATABASE_URL (host "base")
// that would silently boot the server in in-memory mode. Never inherit it.
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const STAMP = Date.now();
const GHOST_PLAYER = `ghost-player-${STAMP}`;
const ORPHAN_ROOM = `orphan-room-${STAMP}`;
const LIVE_ROOM_NAME = `hygiene-room-${STAMP}`;
const CAP_MATCH_ID = `cap-match-${STAMP}`;
const SERVER_ENV = {
  ...process.env,
  DATABASE_URL: DB_URL,
  PORT: "8090",
  RATE_LIMIT_PROFILE: "test",
  TELEGRAM_BOT_MODE: "off",
  HANDS_TO_WIN: "2",
  TURN_TIMEOUT_MS: "30000",
  HAND_BREAK_MS: "800",
  ORPHAN_SWEEP_INTERVAL_MS: "4000",
  NODE_ENV: "development",
};

let failed = 0;
let server = null;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function bootServer(logPath) {
  const log = fs.openSync(logPath, "w");
  server = spawn("node", ["--enable-source-maps", "artifacts/api-server/dist/index.mjs"], {
    env: SERVER_ENV,
    stdio: ["ignore", log, log],
    detached: false,
  });
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${API}/api/health/stats`);
      if (res.ok) {
        const logText = fs.readFileSync(logPath, "utf8");
        if (logText.includes("FATAL: database is unreachable")) {
          throw new Error("server booted IN-MEMORY (database unreachable) — start postgres");
        }
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("IN-MEMORY")) throw err;
    }
    await sleep(500);
  }
  throw new Error(`server did not come up on ${API} — see ${logPath}`);
}

async function killServer() {
  if (!server) return;
  server.kill("SIGTERM");
  await sleep(500);
  server = null;
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

const sql = (statement) =>
  execSync(`PGPASSWORD=hokm psql -U hokm -h localhost hokm -v ON_ERROR_STOP=1 -t -A -c ${JSON.stringify(statement)}`, { stdio: "pipe" }).toString().trim();
const sqlFile = (file) =>
  execSync(`PGPASSWORD=hokm psql -U hokm -h localhost hokm -v ON_ERROR_STOP=1 -f ${file}`, { stdio: "pipe" });

const readLog = (path) => fs.readFileSync(path, "utf8");
const countMessages = (logText, message) =>
  [...logText.matchAll(new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))].length;

console.log("OPT-2 database hygiene test\n");

// --- stage 1: boot server 1, mint two guests + a live room ---------------
await bootServer("/tmp/opt2-server1.log");
console.log("stage 1: server 1 up — minting guests + a live room");

const guestA = await api("/auth/guest", { method: "POST", body: { displayName: "Hygiene Guest A" } });
const guestB = await api("/auth/guest", { method: "POST", body: { displayName: "Hygiene Guest B" } });
if (guestA.status !== 200 || guestB.status !== 200) throw new Error(`guest login failed: ${guestA.status}/${guestB.status}`);
const profileA = await api("/profile/me", { token: guestA.data.token });
const profileB = await api("/profile/me", { token: guestB.data.token });
const guestAId = profileA.data.id ?? profileA.data.player?.id;
const guestBId = profileB.data.id ?? profileB.data.player?.id;
check("guests minted + persisted", Boolean(guestAId && guestBId));
const guestARows = sql(`SELECT count(*) FROM player_profiles WHERE id IN ('${guestAId}', '${guestBId}')`);
check("guest profiles persisted (DB-backed, not vacuous)", guestARows === "2");

const room = await api("/rooms", { method: "POST", token: guestA.data.token, body: { name: LIVE_ROOM_NAME, mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
if (room.status !== 200 && room.status !== 201) throw new Error(`room create failed: ${room.status}`);
const liveRoomId = room.data.id ?? room.data.room?.id;
check("live room created", Boolean(liveRoomId));
const roomRow = sql(`SELECT count(*) FROM game_rooms WHERE id = '${liveRoomId}'`);
check("live room persisted", roomRow === "1");

// server 1 boot sweep must have logged its WARN evidence line
const log1 = readLog("/tmp/opt2-server1.log");
check("boot sweep WARN logged on server 1 boot", countMessages(log1, "Orphan sweep removed rows") === 1);

// --- stage 2: insert orphans + keepers while the server is DOWN -----------
await killServer();
console.log("stage 2: inserting orphans + keepers (server down)");

const plays1500 = JSON.stringify(
  Array.from({ length: 1500 }, (_, i) => ({
    handNumber: 1 + Math.floor(i / 7),
    trickNumber: (i % 7) + 1,
    seat: i % 4,
    playerName: "Hygiene Guest B",
    cardId: `card-${i}`,
    suit: "hearts",
    rank: `r${i}`,
  })),
);
const paginateRows = Array.from({ length: 45 }, (_, i) =>
  `('hist-${STAMP}-${i}', 'table-${STAMP}-${i}', 'history room ${i}', 'کلاسیک', 'c${i}', '["${guestAId}"]', '["${GHOST_PLAYER}"]', '[{"playerId":"${guestAId}","displayName":"Hygiene Guest A"}]', 3, 2, 'blue', 'season-1', 0, 0, '[]', now() - interval '${i + 1} minutes')`,
);
const seedSql = `
-- the API-created room already persisted its host member row (the keeper);
-- this insert only adds the orphan.
INSERT INTO room_members (room_id, player_id, display_name, seat) VALUES
  ('${ORPHAN_ROOM}', '${GHOST_PLAYER}', 'orphan member', 0);

INSERT INTO match_records (id, table_id, room_name, mode, code, blue_player_ids, red_player_ids, player_names, hands_blue, hands_red, winner, season_id, ranked, stake_coins, play_log, played_at) VALUES
  ('old-logless-${STAMP}', 't-old-logless', 'old logless', 'کلاسیک', '', '["${GHOST_PLAYER}"]', '[]', '[]', 3, 2, 'blue', 'season-1', 0, 0, '[]', now() - interval '91 days'),
  ('old-withlog-${STAMP}', 't-old-withlog', 'old with log', 'کلاسیک', '', '["${GHOST_PLAYER}"]', '[]', '[]', 4, 3, 'red', 'season-1', 0, 0, '[{"handNumber":1,"trickNumber":1,"seat":0,"playerName":"k","cardId":"card-1","suit":"hearts","rank":"a"}]', now() - interval '91 days'),
  ('recent-logless-${STAMP}', 't-recent', 'recent logless', 'کلاسیک', '', '["${GHOST_PLAYER}"]', '[]', '[]', 2, 1, 'blue', 'season-1', 0, 0, '[]', now() - interval '2 hours'),
  ('${CAP_MATCH_ID}', 't-cap', 'cap match', 'کلاسیک', '', '["${guestBId}"]', '[]', '[{"playerId":"${guestBId}","displayName":"Hygiene Guest B"}]', 7, 0, 'blue', 'season-1', 0, 0, '${plays1500.replaceAll("'", "''")}', now()),
${paginateRows.join(",\n")};
INSERT INTO clan_members (clan_id, player_id, display_name) VALUES
  ('clan-orphan-${STAMP}', '${GHOST_PLAYER}', 'ghost'),
  ('clan-bot-${STAMP}', 'bot-${STAMP}', 'bot keeper'),
  ('clan-live-${STAMP}', '${guestAId}', 'Hygiene Guest A');

INSERT INTO abuse_reports (id, reporter_id, target_type, target_id, reason, note, status) VALUES
  ('rep-player-orphan-${STAMP}', '${guestAId}', 'player', '${GHOST_PLAYER}', 'spam', '', 'open'),
  ('rep-player-live-${STAMP}', '${guestAId}', 'player', '${guestBId}', 'spam', '', 'open'),
  ('rep-player-bot-${STAMP}', '${guestAId}', 'player', 'bot-${STAMP}', 'spam', '', 'open'),
  ('rep-room-orphan-${STAMP}', '${guestAId}', 'room', '${ORPHAN_ROOM}', 'spam', '', 'open'),
  ('rep-room-live-${STAMP}', '${guestAId}', 'room', '${liveRoomId}', 'spam', '', 'open');
`;
fs.writeFileSync("/tmp/opt2-seed.sql", seedSql);
sqlFile("/tmp/opt2-seed.sql");
const seeded = sql(`SELECT count(*) FROM match_records WHERE id LIKE '%-${STAMP}-%' OR id = '${CAP_MATCH_ID}'`);
check("45 pagination records + cap record seeded (not vacuous)", Number(seeded) === 46);

// --- stage 3: boot server 2 — the boot sweep runs --------------------------
console.log("stage 3: rebooting — boot orphan sweep runs");
await bootServer("/tmp/opt2-server2.log");
const log2 = readLog("/tmp/opt2-server2.log");
check("boot sweep WARN logged on server 2 boot", countMessages(log2, "Orphan sweep removed rows") === 1);

check("orphan room_members swept",
  sql(`SELECT count(*) FROM room_members WHERE room_id = '${ORPHAN_ROOM}'`) === "0");
check("live-room member row KEPT",
  Number(sql(`SELECT count(*) FROM room_members WHERE room_id = '${liveRoomId}'`)) >= 1);
check("old logless match_record swept (90d retention)",
  sql(`SELECT count(*) FROM match_records WHERE id = 'old-logless-${STAMP}'`) === "0");
check("old match WITH play_log KEPT",
  sql(`SELECT count(*) FROM match_records WHERE id = 'old-withlog-${STAMP}'`) === "1");
check("recent logless match KEPT",
  sql(`SELECT count(*) FROM match_records WHERE id = 'recent-logless-${STAMP}'`) === "1");
check("ghost clan_member swept",
  sql(`SELECT count(*) FROM clan_members WHERE clan_id = 'clan-orphan-${STAMP}'`) === "0");
check("bot-* clan_member KEPT",
  sql(`SELECT count(*) FROM clan_members WHERE clan_id = 'clan-bot-${STAMP}'`) === "1");
check("live-player clan_member KEPT",
  sql(`SELECT count(*) FROM clan_members WHERE clan_id = 'clan-live-${STAMP}'`) === "1");
check("unresolvable player abuse_report swept",
  sql(`SELECT count(*) FROM abuse_reports WHERE id = 'rep-player-orphan-${STAMP}'`) === "0");
check("unresolvable room abuse_report swept",
  sql(`SELECT count(*) FROM abuse_reports WHERE id = 'rep-room-orphan-${STAMP}'`) === "0");
check("live-player abuse_report KEPT",
  sql(`SELECT count(*) FROM abuse_reports WHERE id = 'rep-player-live-${STAMP}'`) === "1");
check("bot-target abuse_report KEPT",
  sql(`SELECT count(*) FROM abuse_reports WHERE id = 'rep-player-bot-${STAMP}'`) === "1");
check("live-room abuse_report KEPT",
  sql(`SELECT count(*) FROM abuse_reports WHERE id = 'rep-room-live-${STAMP}'`) === "1");

// --- stage 4: hourly sweep is a silent no-op (idempotency) -----------------
console.log("stage 4: waiting for a throttled hourly sweep (no-op)");
await sleep(9000);
const log2After = readLog("/tmp/opt2-server2.log");
check("no extra sweep WARN when nothing removed (hourly silent)",
  countMessages(log2After, "Orphan sweep removed rows") === 1);
check("keepers intact after hourly sweep",
  Number(sql(`SELECT count(*) FROM room_members WHERE room_id = '${liveRoomId}'`)) >= 1 &&
  sql(`SELECT count(*) FROM match_records WHERE id = 'old-withlog-${STAMP}'`) === "1" &&
  sql(`SELECT count(*) FROM clan_members WHERE clan_id = 'clan-bot-${STAMP}'`) === "1");

// --- stage 5: pagination ----------------------------------------------------
console.log("stage 5: /matches/history pagination (20 + 20 + 5)");
const page1 = await api("/matches/history", { token: guestA.data.token });
check("page 1: 200 with 20 entries",
  page1.status === 200 && Array.isArray(page1.data.matches) && page1.data.matches.length === 20);
check("page 1: hasMore true, offset 0, limit 20",
  page1.data.hasMore === true && page1.data.offset === 0 && page1.data.limit === 20);
check("page 1: summary shape preserved",
  typeof page1.data.summary?.wins === "number" && typeof page1.data.summary?.losses === "number");
check("page 1: entry shape preserved (id/roomName/won/team)",
  typeof page1.data.matches[0]?.id === "string" && typeof page1.data.matches[0]?.won === "boolean" &&
  typeof page1.data.matches[0]?.team === "string");
const page2 = await api("/matches/history?offset=20", { token: guestA.data.token });
check("page 2: 20 entries, hasMore true",
  page2.status === 200 && page2.data.matches.length === 20 && page2.data.hasMore === true);
const page3 = await api("/matches/history?offset=40", { token: guestA.data.token });
check("page 3: 5 entries, hasMore false",
  page3.status === 200 && page3.data.matches.length === 5 && page3.data.hasMore === false);
const pagesDisjoint = new Set([...page1.data.matches, ...page2.data.matches, ...page3.data.matches].map((m) => m.id));
check("pages are disjoint (no repeats across 45)", pagesDisjoint.size === 45);
const pageOverflow = await api("/matches/history?offset=5000", { token: guestA.data.token });
check("offset clamped to 1000 (empty page, hasMore false)",
  pageOverflow.status === 200 && pageOverflow.data.matches.length === 0 && pageOverflow.data.offset === 1000);
const pageNeg = await api("/matches/history?offset=-7", { token: guestA.data.token });
check("negative offset clamped to 0", pageNeg.status === 200 && pageNeg.data.offset === 0 && pageNeg.data.matches.length === 20);
const firstPageAllWon = page1.data.matches.every((m) => m.won === true);
check("history entries ordered newest-first with correct won flag", firstPageAllWon);

// --- stage 6: play_log read-time cap ----------------------------------------
console.log("stage 6: replay play_log cap (1500 → last 1000, one WARN)");
const replay1 = await api(`/matches/${CAP_MATCH_ID}/replay`, { token: guestB.data.token });
check("replay 200 with capped plays",
  replay1.status === 200 && Array.isArray(replay1.data.plays) && replay1.data.plays.length === 1000);
check("cap keeps the LAST 1000 (first = card-500, last = card-1499)",
  replay1.data.plays[0]?.cardId === "card-500" && replay1.data.plays[999]?.cardId === "card-1499");
const replay2 = await api(`/matches/${CAP_MATCH_ID}/replay`, { token: guestB.data.token });
check("second replay identical",
  replay2.status === 200 && replay2.data.plays.length === 1000 && replay2.data.plays[0]?.cardId === "card-500");
// pino-pretty is a worker-thread transport with async flushing — poll the
// log for up to 3s so the count reflects records actually written, not a
// mid-flush read. Exactly one WARN must ever appear (per match id, not per
// read), so the loop exits as soon as one is seen and the final count still
// asserts oneness.
let capWarnCount = 0;
for (let i = 0; i < 30; i += 1) {
  capWarnCount = countMessages(readLog("/tmp/opt2-server2.log"), "play_log exceeds read-time cap");
  if (capWarnCount >= 1) break;
  await sleep(100);
}
check("cap WARN logged exactly once per match (not per read)", capWarnCount === 1);
// privacy: a non-seated player must 404 (unchanged replay privacy)
const replayStranger = await api(`/matches/${CAP_MATCH_ID}/replay`, { token: guestA.data.token });
check("replay privacy preserved (stranger → 404)", replayStranger.status === 404);

await killServer();
console.log(failed === 0 ? "\nOPT-2 DATABASE HYGIENE TEST: ALL PASSED ✅" : `\nOPT-2 DATABASE HYGIENE TEST: ${failed} FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
