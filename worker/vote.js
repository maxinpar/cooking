// Cloudflare Worker that stores votes in a D1 database (binding: DB).
// GET  -> { votes: { "<dish #>": count }, voters: { "<dish #>": distinct voters }, mine: { "<dish #>": my votes }, remaining }
// POST { dish } -> { votes: <new count>, voters, remaining } or 429 once the IP has used today's votes.
// Each IP gets LIMIT votes per calendar day in TIMEZONE; the budget resets at midnight.

const LIMIT = 10;
const TIMEZONE = "Australia/Sydney";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE }); // YYYY-MM-DD
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });

let ready;
function init(db) {
  ready ??= db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS votes (dish TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS daily (ip TEXT, day TEXT, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ip, day))"),
    db.prepare("CREATE TABLE IF NOT EXISTS ballots (ip TEXT, dish TEXT, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (ip, dish))"),
    db.prepare("CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, dish TEXT NOT NULL, ip TEXT NOT NULL)"),
  ]);
  return ready;
}

// IPs are stored hashed, not in the clear.
async function voterId(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    await init(env.DB);
    const ip = await voterId(request);

    if (request.method === "GET") {
      const [{ results }, voter, counts, mine] = await Promise.all([
        env.DB.prepare("SELECT dish, n FROM votes").all(),
        env.DB.prepare("SELECT n FROM daily WHERE ip = ? AND day = ?").bind(ip, today()).first(),
        env.DB.prepare("SELECT dish, COUNT(*) AS n FROM ballots GROUP BY dish").all(),
        env.DB.prepare("SELECT dish, n FROM ballots WHERE ip = ?").bind(ip).all(),
      ]);
      const toMap = (rows) => Object.fromEntries(rows.map((r) => [r.dish, r.n]));
      return json({ votes: toMap(results), voters: toMap(counts.results), mine: toMap(mine.results), remaining: LIMIT - (voter?.n || 0) });
    }

    if (request.method === "POST") {
      const { dish } = await request.json().catch(() => ({}));
      if (!dish) return json({ error: "Missing dish" }, 400);

      // Atomically count the vote against this IP for today; no row comes back once the limit is hit.
      const voter = await env.DB
        .prepare("INSERT INTO daily (ip, day, n) VALUES (?, ?, 1) ON CONFLICT(ip, day) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n")
        .bind(ip, today(), LIMIT)
        .first();
      if (!voter) return json({ error: `You have used today's ${LIMIT} votes`, remaining: 0 }, 429);

      const [row, , , voters] = await env.DB.batch([
        env.DB.prepare("INSERT INTO votes (dish, n) VALUES (?, 1) ON CONFLICT(dish) DO UPDATE SET n = n + 1 RETURNING n").bind(String(dish)),
        env.DB.prepare("INSERT INTO ballots (ip, dish, n) VALUES (?, ?, 1) ON CONFLICT(ip, dish) DO UPDATE SET n = n + 1").bind(ip, String(dish)),
        env.DB.prepare("INSERT INTO log (ts, dish, ip) VALUES (?, ?, ?)").bind(new Date().toISOString(), String(dish), ip),
        env.DB.prepare("SELECT COUNT(*) AS n FROM ballots WHERE dish = ?").bind(String(dish)),
      ]);
      return json({ votes: row.results[0].n, voters: voters.results[0].n, remaining: LIMIT - voter.n });
    }

    return json({ error: "Method not allowed" }, 405);
  },
};
