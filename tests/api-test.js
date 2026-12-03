// Automatic test of every endpoint and status code.
// Usage:  npm run test:api                                    (against http://localhost:3000)
//         BASE_URL=https://your-app.example.com npm run test:api   (against production)
// It creates its own test data and deletes it at the end.

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const suffix = Date.now();
let passed = 0;
let failed = 0;

async function request(method, route, body) {
  const res = await fetch(BASE + route, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

function check(name, condition, detail = "") {
  if (condition) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${detail}`); }
}

async function expect(name, method, route, body, expectedStatus, extra) {
  const r = await request(method, route, body);
  const ok = r.status === expectedStatus && (!extra || extra(r.data));
  check(`${method} ${route} → ${expectedStatus}  (${name})`, ok,
    `\n      got ${r.status}: ${JSON.stringify(r.data)?.slice(0, 200)}`);
  return r.data;
}

const FAKE_ID = "0123456789abcdef01234567";
const hasError = (d) => typeof d?.error === "string" && d.error.length > 0;

console.log(`\nTesting ${BASE}\n`);

try {
  console.log("Health");
  await expect("server and database", "GET", "/api/health", undefined, 200, (d) => d.database === "connected");

  // ───── Agents ─────
  console.log("\nAgents");
  const ana = await expect("create", "POST", "/api/agents",
    { name: "Ana Test", email: `Ana.${suffix}@Test.com`, specialty: "networks" }, 201,
    (d) => d.active === true && d.email === `ana.${suffix}@test.com`);
  const beto = await expect("create inactive", "POST", "/api/agents",
    { name: "Beto Test", email: `beto.${suffix}@test.com`, specialty: "software", active: false }, 201);

  await expect("duplicate email (11000)", "POST", "/api/agents",
    { name: "Another Ana", email: `ana.${suffix}@test.com`, specialty: "general" }, 400,
    (d) => hasError(d) && d.error.includes("email"));
  await expect("short name + invalid specialty", "POST", "/api/agents",
    { name: "Al", email: "not-an-email", specialty: "cooking" }, 400, hasError);
  await expect("PUT with duplicate email", "PUT", `/api/agents/${beto._id}`,
    { email: `ana.${suffix}@test.com` }, 400, (d) => d.error.includes("email"));
  await expect("valid PUT", "PUT", `/api/agents/${beto._id}`, { name: "Beto Updated" }, 200,
    (d) => d.name === "Beto Updated");
  await expect("PUT unknown id", "PUT", `/api/agents/${FAKE_ID}`, { name: "Nobody Here" }, 404, hasError);
  await expect("PUT empty body", "PUT", `/api/agents/${beto._id}`, {}, 400, hasError);
  await expect("list", "GET", "/api/agents", undefined, 200, Array.isArray);
  await expect("filter specialty+active", "GET", "/api/agents?specialty=software&active=false", undefined, 200,
    (d) => d.every((a) => a.specialty === "software" && a.active === false));
  await expect("invalid filter", "GET", "/api/agents?specialty=cooking", undefined, 400, hasError);
  await expect("by id", "GET", `/api/agents/${ana._id}`, undefined, 200, (d) => d._id === ana._id);
  await expect("malformed id", "GET", "/api/agents/abc", undefined, 400, hasError);
  await expect("unknown id", "GET", `/api/agents/${FAKE_ID}`, undefined, 404, hasError);
  await expect("stats (not mistaken for :id)", "GET", "/api/agents/stats", undefined, 200,
    (d) => Array.isArray(d) && d.some((s) => s._id === ana._id && "open" in s && "resolved" in s));

  // ───── Tickets ─────
  console.log("\nTickets");
  const t1 = await expect("create (status forced to open)", "POST", "/api/tickets",
    { customer: "Test Customer", subject: `Automatic test ${suffix}`, priority: "high", status: "resolved" }, 201,
    (d) => d.status === "open" && d.agent === null);
  await expect("invalid data", "POST", "/api/tickets", { customer: "X", subject: "abc", priority: "urgent" }, 400, hasError);
  await expect("no body", "POST", "/api/tickets", undefined, 400, hasError);
  await expect("malformed JSON", "POST", "/api/tickets", "{bad", 400, hasError);
  await expect("list", "GET", "/api/tickets", undefined, 200, Array.isArray);
  await expect("priority filter", "GET", "/api/tickets?priority=high&status=open", undefined, 200,
    (d) => d.every((t) => t.priority === "high" && t.status === "open"));
  await expect("invalid filter", "GET", "/api/tickets?status=closed", undefined, 400, hasError);
  await expect("search ?q", "GET", `/api/tickets?q=${suffix}`, undefined, 200,
    (d) => d.length === 1 && d[0]._id === t1._id);
  await expect("by id", "GET", `/api/tickets/${t1._id}`, undefined, 200, (d) => d._id === t1._id);
  await expect("malformed id", "GET", "/api/tickets/123", undefined, 400, hasError);
  await expect("unknown id", "GET", `/api/tickets/${FAKE_ID}`, undefined, 404, hasError);
  await expect("invalid PUT (runValidators/Joi)", "PUT", `/api/tickets/${t1._id}`, { priority: "urgent" }, 400, hasError);
  await expect("PUT unknown id", "PUT", `/api/tickets/${FAKE_ID}`, { priority: "low" }, 404, hasError);
  await expect("comment", "POST", `/api/tickets/${t1._id}/comments`, { author: "Ana", text: "Looking into it" }, 201,
    (d) => d.comments.length === 1 && d.comments[0].date);
  await expect("invalid comment", "POST", `/api/tickets/${t1._id}/comments`, { author: "A", text: "no" }, 400, hasError);
  await expect("comment on unknown ticket", "POST", `/api/tickets/${FAKE_ID}/comments`, { author: "Ana", text: "Hello there" }, 404, hasError);

  // ───── Assignment ─────
  console.log("\nAssignment");
  await expect("malformed agentId", "POST", `/api/tickets/${t1._id}/assign`, { agentId: "xyz" }, 400, hasError);
  await expect("no agentId", "POST", `/api/tickets/${t1._id}/assign`, {}, 400, hasError);
  await expect("malformed ticket id", "POST", "/api/tickets/123/assign", { agentId: ana._id }, 400, hasError);
  await expect("unknown ticket", "POST", `/api/tickets/${FAKE_ID}/assign`, { agentId: ana._id }, 404, hasError);
  await expect("unknown agent", "POST", `/api/tickets/${t1._id}/assign`, { agentId: FAKE_ID }, 404, hasError);
  await expect("inactive agent", "POST", `/api/tickets/${t1._id}/assign`, { agentId: beto._id }, 400,
    (d) => d.error.includes("inactive"));
  await expect("valid assignment", "POST", `/api/tickets/${t1._id}/assign`, { agentId: ana._id }, 200,
    (d) => d.agent?.name === "Ana Test" && d.agent?.specialty === "networks" && d.agentId === ana._id);
  await expect("GET :id with the agent resolved (populate)", "GET", `/api/tickets/${t1._id}`, undefined, 200,
    (d) => d.agent?.name === "Ana Test");
  await expect("GET list with the agent resolved", "GET", `/api/tickets?q=${suffix}`, undefined, 200,
    (d) => d[0].agent?.name === "Ana Test");
  await expect("the agent's tickets", "GET", `/api/agents/${ana._id}/tickets`, undefined, 200,
    (d) => d.length === 1 && d[0]._id === t1._id);
  await expect("tickets of an unknown agent", "GET", `/api/agents/${FAKE_ID}/tickets`, undefined, 404, hasError);
  await expect("stats count 1 open", "GET", "/api/agents/stats", undefined, 200,
    (d) => d.find((s) => s._id === ana._id)?.open === 1);

  // ───── Deleting an agent: the 409 rule ─────
  console.log("\nDelete agent");
  await expect("with an open ticket → 409", "DELETE", `/api/agents/${ana._id}`, undefined, 409, hasError);
  await expect("resolve the ticket", "PUT", `/api/tickets/${t1._id}`, { status: "resolved" }, 200, (d) => d.status === "resolved");
  await expect("now it's deleted", "DELETE", `/api/agents/${ana._id}`, undefined, 204);
  await expect("the ticket is unassigned", "GET", `/api/tickets/${t1._id}`, undefined, 200, (d) => d.agent === null);
  await expect("delete unknown", "DELETE", `/api/agents/${ana._id}`, undefined, 404, hasError);
  await expect("delete inactive", "DELETE", `/api/agents/${beto._id}`, undefined, 204);

  // ───── Cleanup ─────
  console.log("\nCleanup");
  await expect("delete ticket", "DELETE", `/api/tickets/${t1._id}`, undefined, 204);
  await expect("delete unknown ticket", "DELETE", `/api/tickets/${t1._id}`, undefined, 404, hasError);
  await expect("unknown route", "GET", "/api/nothing", undefined, 404, hasError);
} catch (err) {
  failed++;
  console.error(`\n✘ The test couldn't finish: ${err.message}`);
  console.error("  Is the server running? (npm run dev)");
}

console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
process.exitCode = failed ? 1 : 0;
