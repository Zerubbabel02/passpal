// Tests payments, Premium and the plan limits. Run:  node scripts/test-paystack.mjs
//
// It starts PassPal on this computer (port 3199) with a pretend Paystack and a pretend AI, so no money moves and
// nothing is spent. The database is the real one: it makes three throwaway students, only ever changes rows that
// belong to them, and deletes them at the end. Stop "npm run dev" first (only one copy can run in this folder).
import http from "node:http";
import { writeFileSync } from "node:fs";
import { spawn, execSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

process.loadEnvFile(".env.local");
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const db = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const PORT = 3199, FAKE = 4599, SITE = `http://localhost:${PORT}`;
const KEY = "sk_test_script_only", LIVE = "sk_live_script_only", WH = "whsec_script_only";
const DAY = 86400000, sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0; const failed = [];
const ok = (name, v, extra = "") => { if (v) passed++; else failed.push(name); console.log(`${v ? "  ok  " : " FAIL "} ${name}${v ? "" : ` ${extra}`}`); };
// A new connection every time: PassPal closes idle ones after 5 seconds, and reusing one just then fails.
const visit = (url, o = {}) => fetch(url, { ...o, headers: { ...o.headers, connection: "close" } });
const part = (t) => console.log(`\n${t}`);

// ---------- the pretend Paystack and AI ----------
const pays = new Map(); // reference -> what Paystack would answer
const paystack = { down: false, noRefunds: false, refunds: [], sums: {} }, feeOf = (kobo) => Math.round(kobo * 0.015) + (kobo >= 250_000 ? 10_000 : 0), mails = [], ai = { fail: false, calls: [] };
let qn = 0;
const question = (fill) => { const t = `Question ${++qn} ${randomBytes(4).toString("hex")}`; return fill
  ? { sentence: `${t} is ____.`, answer: "ok", also_accept: [], explanation: "x" }
  : { question_text: `${t}?`, options: { A: "a", B: "b", C: "c", D: "d" }, correct_answer: "A", explanation: "x", topic_tag: "Topic", max_marks: 10, marking_guide: "1. x (10 marks)" }; };
function aiAnswer(b) {
  const last = b.messages.filter((m) => m.role === "user").at(-1), text = typeof last.content === "string" ? last.content : last.content.map((c) => c.text ?? "").join("\n");
  const msg = (content, stop = "end_turn") => ({ id: "msg_x", type: "message", role: "assistant", model: b.model, stop_reason: stop, stop_sequence: null, content, usage: { input_tokens: 1, output_tokens: 1 } });
  if (b.output_config?.format) {
    if (/ONE theory exam question/.test(text)) return msg([{ type: "text", text: JSON.stringify({ question_text: "Explain X.", points: [{ point: "x", marks: 10 }] }) }]);
    const n = Number(/exactly (\d+)/.exec(text)[1]);
    return msg([{ type: "text", text: JSON.stringify({ questions: Array.from({ length: n }, () => question(/fill-in-the-gap/.test(text))) }) }]);
  }
  if (/Write a fact sheet/.test(text)) return msg([{ type: "text", text: "- fact one\n- fact two ".repeat(20) }]);
  const tools = (b.tools ?? []).map((t) => t.name), tool = (name, input) => msg([{ type: "tool_use", id: "toolu_x", name, input }], "tool_use");
  const quiz = /MAKEQUIZ (\d+) (\S*)/.exec(text.split("\n").at(-1)), ch = /CHALLENGE (\d+) (\S+)/.exec(text.split("\n").at(-1));
  if (quiz) return tool("make_quiz", { topic: quiz[2] === "notes" ? "" : "World capitals", num_questions: Number(quiz[1]), question_type: "objective", difficulty: "mixed", title: "Test quiz" });
  if (ch) return tool("challenge_buddy", { buddy: ch[2], topic: "World capitals", num_questions: Number(ch[1]), question_type: "objective", title: "Test" });
  if (/SEARCH/.test(text.split("\n").at(-1)) && tools.includes("web_search")) return msg([{ type: "server_tool_use", id: "srvtoolu_x", name: "web_search", input: { query: "x" } },
    { type: "web_search_tool_result", tool_use_id: "srvtoolu_x", content: [] }, { type: "text", text: "SEARCHED" }]);
  return msg([{ type: "text", text: "PLAIN" }]);
}
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)).on("end", () => {
    const send = (code, j) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
    if (req.url.startsWith("/v1/messages")) {
      const b = JSON.parse(body); ai.calls.push(b);
      return ai.fail ? send(400, { type: "error", error: { type: "invalid_request_error", message: "pretend failure" } }) : send(200, aiAnswer(b));
    }
    if (req.url === "/v1.1/email") { mails.push(JSON.parse(body)); return send(201, { data: [], message: "OK" }); }
    if (paystack.down) return send(500, { status: false });
    if (req.url === "/refund") {
      const { transaction: ref, amount } = JSON.parse(body); paystack.refunds.push(ref); paystack.sums[ref] = amount;
      return paystack.noRefunds ? send(400, { status: false, message: "Your balance is not enough to fulfil this request" }) : send(200, { status: true, data: { id: 5000 + paystack.refunds.length, status: "pending" } });
    }
    if (req.url === "/transaction/initialize") {
      const b = JSON.parse(body); pays.set(b.reference, { status: "abandoned", amount: b.amount, currency: b.currency, domain: "test", sent: b });
      return send(200, { status: true, data: { authorization_url: `https://checkout.example/${b.reference}`, reference: b.reference } });
    }
    const ref = decodeURIComponent(req.url.split("/").at(-1)), p = pays.get(ref);
    return p ? send(200, { status: true, data: { status: p.status, reference: ref, domain: p.domain, amount: p.amount, currency: p.currency, fees: feeOf(p.amount), channel: "card", paid_at: new Date().toISOString() } }) : send(400, { status: false });
  });
});

// ---------- PassPal, started with the settings each part needs ----------
let child = null;
async function start(env) {
  await stop();
  child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env,
    PAYSTACK_API_URL: `http://127.0.0.1:${FAKE}`, PAYSTACK_SECRET_KEY: KEY, PAYSTACK_WEBHOOK_SECRET: WH, PAYMENTS_ON: "0", PAYMENTS_TESTERS: "",
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE}`, ANTHROPIC_API_KEY: "sk-pretend", AI_MODEL: "claude-haiku-5-5", ZEPTOMAIL_TOKEN: "pretend", ZEPTOMAIL_API_URL: `http://127.0.0.1:${FAKE}`, DAILY_ROOMS_ON: "0",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "", ...env } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  child.log = () => log;
  const me = child; me.on("exit", (code, sig) => { if (!me.killedByUs) console.log(`PassPal stopped by itself (code ${code}, ${sig}):\n${log.slice(-600)}`); });
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) throw new Error(`PassPal didn't start:\n${log.slice(-800)}`);
    if (await visit(`${SITE}/api/premium`).then((r) => r.status === 401, () => false)) return;
    await sleep(1000);
  }
  throw new Error(`PassPal didn't answer:\n${log.slice(-800)}`);
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  child.killedByUs = true;
  const gone = new Promise((r) => child.once("exit", r));
  // taskkill also reports an error when one of the helper processes had already closed, so only the exit counts.
  if (process.platform === "win32") try { execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" }); } catch {} else child.kill("SIGKILL");
  if (!(await Promise.race([gone.then(() => true), sleep(15000)]))) throw new Error("the test copy of PassPal didn't close");
  await sleep(800);
}

// ---------- throwaway students ----------
const people = [];
async function student(name) {
  const email = `paytest-${name.toLowerCase()}-${randomBytes(5).toString("hex")}@example.com`, password = randomBytes(18).toString("base64url");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const s = { id: data.user.id, name, email, jar: new Map() };
  people.push(s);
  await db.from("profiles").update({ display_name: name, full_name: name, username: `paytest_${s.id.slice(0, 8)}`, show_on_leaderboard: false, share_online: false }).eq("id", s.id);
  s.sb = createServerClient(URL_, ANON, { cookies: { getAll: () => [...s.jar].map(([n, value]) => ({ name: n, value })), setAll: (l) => l.forEach((c) => s.jar.set(c.name, c.value)) } });
  const r = await s.sb.auth.signInWithPassword({ email, password });
  if (r.error) throw r.error;
  await sleep(50);
  return s;
}
const cookie = (s) => [...s.jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
async function api(s, path, body) {
  const r = await visit(SITE + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(s ? { cookie: cookie(s) } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { code: r.status, ...(await r.json().catch(() => ({}))) };
}
const html = async (s, path) => (await visit(SITE + path, { headers: { cookie: cookie(s) } })).text();
const until = async (s, mode = "test") => { const { data } = await db.from("premium").select("until").eq("user_id", s.id).eq("mode", mode).maybeSingle(); return data ? Date.parse(data.until) : 0; };
const daysLeft = async (s, mode) => Math.round(((await until(s, mode)) - Date.now()) / DAY * 10) / 10;
const row = async (ref) => (await db.from("payments").select("*").eq("reference", ref).single()).data;
const setUntil = (s, ms) => db.from("premium").upsert({ user_id: s.id, mode: "test", until: new Date(Date.now() + ms).toISOString() });
const lagosMidnight = () => Math.floor((Date.now() + 3600000) / DAY) * DAY - 3600000;
const lagosToday = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const used = async (s, kind) => (await db.from("usage_daily").select("n").eq("user_id", s.id).eq("kind", `plan:${kind}`)).data?.reduce((a, x) => a + x.n, 0) ?? 0;
const setUsed = (s, kind, n) => db.from("usage_daily").upsert({ user_id: s.id, day: lagosToday(), kind: `plan:${kind}`, n });
const clearUsed = (s) => db.from("usage_daily").delete().eq("user_id", s.id);

const hmac = (key, ...p) => { const h = createHmac("sha512", key); p.forEach((x) => h.update(x)); return h.digest("hex"); };
const newSig = (raw, t = Math.floor(Date.now() / 1000), key = WH) => ({ "paystack-signature": `t=${t},v1=whk_test:${hmac(key, `${t}.`, raw)}` });
async function hook(ref, headers, event = "charge.success", data = { reference: ref, status: "success" }) {
  const raw = JSON.stringify({ event, data });
  return (await visit(`${SITE}/api/paystack/webhook`, { method: "POST", headers: { "content-type": "application/json", ...(headers ? headers(raw) : newSig(raw)) }, body: raw, redirect: "manual" })).status;
}
async function buy(s, pass, change = {}) {
  // With Premium on, PassPal refuses a second pass, so here the payment was already started before (a second tab,
  // or a slow transfer). Its money must still count.
  if ((await until(s)) > Date.now()) {
    const reference = `pp-${randomUUID()}`, [days, amount] = { exam: [14, 120000], month: [30, 200000], semester: [120, 700000] }[pass];
    const { error } = await db.from("payments").insert({ user_id: s.id, reference, mode: "test", pass, days, amount, currency: "NGN" });
    if (error) throw error;
    pays.set(reference, { status: "success", amount, currency: "NGN", domain: "test", ...change });
    return reference;
  }
  const r = await api(s, "/api/premium", { action: "checkout", pass });
  if (!r.reference) throw new Error(`checkout failed: ${r.error}`);
  Object.assign(pays.get(r.reference), { status: "success" }, change);
  return r.reference;
}
const verify = (s, reference) => api(s, "/api/premium", { action: "verify", reference });
const notes = "Photosynthesis is how green plants make food from light, water and carbon dioxide in the chloroplast. ".repeat(3);

async function main() {
  const { error: missing } = await db.from("premium").select("user_id").limit(1);
  if (missing) throw new Error("The database file 033_premium.sql hasn't been run yet.");
  const { error: older } = await db.from("admin_alerts").select("id").limit(1);
  if (older) throw new Error("The database files 034 and 035 haven't been run yet.");
  await new Promise((r) => fake.listen(FAKE, "127.0.0.1", r));
  console.log("Making three throwaway students and starting PassPal...");
  const A = await student("Amaka"), B = await student("Bola"), C = await student("Chidi");
  await db.from("friendships").insert([{ requester: A.id, addressee: B.id, status: "accepted" }, { requester: C.id, addressee: B.id, status: "accepted" }]);
  const testers = { PAYMENTS_TESTERS: `${A.id}, ${B.id}` };
  await start(testers);

  part("Paying");
  let r = await api(A, "/api/premium", { action: "checkout", pass: "exam", amount: 100, days: 999 });
  ok("the server decides the price, not the phone", pays.get(r.reference)?.amount === 120000 && (await row(r.reference)).days === 14);
  ok("a payment is saved as pending before Paystack", (await row(r.reference)).status === "pending" && (await row(r.reference)).mode === "test");
  let v = await verify(A, r.reference);
  ok("a cancelled payment gives no Premium", v.status === "unfinished" && (await until(A)) === 0);
  pays.get(r.reference).status = "failed"; v = await verify(A, r.reference);
  ok("a failed payment gives no Premium", v.status === "failed" && (await until(A)) === 0);
  pays.get(r.reference).status = "success"; v = await verify(A, r.reference);
  ok("a good Exam pass gives 14 days", v.status === "paid" && (await daysLeft(A)) === 14, JSON.stringify(v));
  ok("an unknown pass is refused", (await api(A, "/api/premium", { action: "checkout", pass: "__proto__" })).code === 400);
  r = await api(A, "/api/premium", { action: "checkout", pass: "semester" });
  ok("a second pass is refused while Premium is on", r.code === 409 && /renew on that day/.test(r.error), JSON.stringify(r));
  await setUntil(A, 1.01 * DAY); r = await api(A, "/api/premium", { action: "checkout", pass: "month" });
  ok("and still refused the day before it ends", r.code === 409, JSON.stringify(r));
  const lastDay = lagosMidnight() + DAY - 1000 - Date.now(); // 23:59:59 tonight, Nigerian time
  await setUntil(A, lastDay); r = await api(A, "/api/premium", { action: "checkout", pass: "month" });
  ok("on the day it ends they can renew", !!r.reference, JSON.stringify(r));
  pays.get(r.reference).status = "success"; await verify(A, r.reference);
  ok("and the new 30 days go on top of what's left of today", Math.abs((await until(A)) - (lagosMidnight() + 31 * DAY - 1000)) < 5000);
  await setUntil(A, 14 * DAY); let ref = await buy(A, "month"); v = await verify(A, ref);
  ok("a payment started earlier still counts, on top (14 + 30)", (await daysLeft(A)) === 44);
  ref = await buy(B, "semester"); await verify(B, ref);
  ok("a Semester pass gives 120 days for ₦7,000", (await daysLeft(B)) === 120 && pays.get(ref).amount === 700000);

  part("Once only");
  ref = await buy(A, "month");
  const five = []; for (let i = 0; i < 5; i++) five.push(await hook(ref));
  ok("the same webhook 5 times adds the days once", five.every((c) => c === 200) && (await daysLeft(A)) === 74, `${five} ${await daysLeft(A)}`);
  ref = await buy(A, "exam");
  const both = await Promise.all([hook(ref), verify(A, ref), hook(ref), verify(A, ref), hook(ref)]);
  ok("webhook and return page at the same moment add them once", (await daysLeft(A)) === 88, `${JSON.stringify(both)} ${await daysLeft(A)}`);
  const two = [await buy(A, "exam"), await buy(A, "exam")]; await Promise.all(two.map((x) => hook(x)));
  ok("two different payments at the same moment both count", (await daysLeft(A)) === 116);

  part("Receipt email");
  await db.from("profiles").update({ display_name: "Ọ<b>la" }).eq("id", B.id);
  ref = await buy(B, "month"); await Promise.all([hook(ref), verify(B, ref), hook(ref)]);
  for (let i = 0; i < 40 && !mails.some((x) => x.textbody.includes(ref)); i++) await sleep(500);
  await sleep(1500);
  const mine = mails.filter((x) => x.textbody.includes(ref)), m = mine[0], png = Buffer.from(m?.inline_images?.[0]?.content ?? "", "base64");
  ok("one payment sends one email, to that student", mine.length === 1 && m.to[0].email_address.address === B.email, `${mine.length}`);
  ok("with the price, the pass and the reference, also as plain text", [m?.htmlbody, m?.textbody].every((t) => t?.includes("₦2,000") && t.includes("Monthly") && t.includes(ref)));
  ok("a name can't put code in the email", m?.htmlbody.includes("&#60;b&#62;la") && !m.htmlbody.includes("<b>la"));
  ok("the receipt picture is inside", m?.htmlbody.includes("cid:receipt") && m.inline_images[0].cid === "receipt" && png.subarray(1, 4).toString() === "PNG" && png.length > 50000, `${png.length} bytes`);
  if (process.env.SAVE_MAIL) { writeFileSync(`${process.env.SAVE_MAIL}/mail.html`, m.htmlbody.replace("cid:receipt", "receipt.png")); writeFileSync(`${process.env.SAVE_MAIL}/receipt.png`, png); }

  part("Webhook signatures");
  ref = await buy(B, "exam"); const before = await until(B), now = Math.floor(Date.now() / 1000);
  ok("wrong signature is refused", (await hook(ref, (raw) => newSig(raw, now, "whsec_wrong"))) === 401);
  ok("missing signature is refused", (await hook(ref, () => ({}))) === 401);
  ok("a 6-minute-old signature is refused", (await hook(ref, (raw) => newSig(raw, now - 360))) === 401);
  ok("a signature from the future is refused", (await hook(ref, (raw) => newSig(raw, now + 360))) === 401);
  ok("a changed message is refused", (await hook(ref, (raw) => newSig(`${raw} `))) === 401);
  ok("a bad new signature isn't rescued by a good old one", (await hook(ref, (raw) => ({ ...newSig(raw, now, "whsec_wrong"), "x-paystack-signature": hmac(KEY, raw) }))) === 401);
  ok("a wrong old signature is refused", (await hook(ref, (raw) => ({ "x-paystack-signature": hmac("sk_wrong", raw) }))) === 401);
  ok("none of those gave Premium", (await until(B)) === before);
  ok("other signed events are accepted and ignored", (await hook(ref, null, "transfer.success")) === 200 && (await until(B)) === before);
  ok("two v1 values work while the secret is replaced", (await hook(ref, (raw) => ({ "paystack-signature": `t=${now},v1=whk_a:${"0".repeat(128)},v1=whk_b:${hmac(WH, `${now}.`, raw)}` }))) === 200 && (await until(B)) > before);
  ref = await buy(B, "exam"); const b2 = await until(B);
  ok("the old signature works when the new one is missing", (await hook(ref, (raw) => ({ "x-paystack-signature": hmac(KEY, raw) }))) === 200 && (await until(B)) > b2);
  const undo = (amount, id) => hook(ref, null, "refund.processed", { transaction_reference: ref, status: "processed", amount, id }), on = await until(B);
  ok("a part refund made by hand leaves Premium on", (await undo(50000, 71)) === 200 && (await row(ref)).status === "paid" && (await until(B)) === on);
  paystack.down = true; ok("a refund that can't be checked is asked for again", (await undo(118200, 72)) === 500); paystack.down = false;
  ok("a refund made by hand, minus Paystack's fee, switches that pass off", (await undo(118200, 72)) === 200 && (await row(ref)).status === "refunded" && (await until(B)) < on);
  ok("a payment that isn't ours is ignored", (await hook("someone-elses")) === 200);

  part("Money that doesn't match, late money, and Paystack being down");
  let was = await until(A);
  const sentBack = (r) => paystack.refunds.filter((x) => x === r).length, alerts = async (r) => (await db.from("admin_alerts").select("kind,closed_at").eq("payment_id", (await row(r)).id)).data ?? [];
  ref = await buy(A, "semester", { amount: 70000 }); await Promise.all([hook(ref), verify(A, ref)]); v = await verify(A, ref);
  ok("too little: no Premium, and it goes back once, minus Paystack's fee", v.status === "refunded" && (await until(A)) === was && (await row(ref)).status === "refunded" && sentBack(ref) === 1 && paystack.sums[ref] === 68950, JSON.stringify([v, paystack.sums[ref]]));
  ref = await buy(A, "month", { amount: 700000 }); await hook(ref);
  ok("too much: no Premium (not even a bigger pass), and it goes back minus the fee", (await until(A)) === was && (await row(ref)).status === "refunded" && sentBack(ref) === 1 && paystack.sums[ref] === 679500);
  ok("Paystack saying the refund is done is saved", (await hook(ref, null, "refund.processed", { transaction_reference: ref, status: "processed", amount: 679500, id: 1 })) === 200 && (await row(ref)).refund_status === "processed");
  ref = await buy(A, "exam", { currency: "USD" }); await hook(ref);
  ok("the wrong currency goes back too", (await until(A)) === was && (await row(ref)).status === "refunded" && sentBack(ref) === 1);
  paystack.noRefunds = true; ref = await buy(A, "exam", { amount: 100 }); await hook(ref);
  ok("if Paystack can't send it back yet, the admin is told", (await row(ref)).refund_status === "starting" && (await alerts(ref)).some((a) => a.kind === "refund_failed" && !a.closed_at));
  paystack.noRefunds = false; const stuck = ref;
  ref = await buy(A, "exam", { domain: "live" }); await hook(ref);
  ok("a payment from the other Paystack mode gives nothing", (await until(A)) === was && (await row(ref)).status === "review");
  ref = await buy(A, "exam", { status: "pending" }); v = await verify(A, ref);
  ok("a slow bank transfer says pending", v.status === "pending" && (await until(A)) === was);
  pays.get(ref).status = "success"; paystack.down = true;
  ok("if Paystack can't be reached, the webhook asks for a retry", (await hook(ref)) === 500 && (await until(A)) === was);
  paystack.down = false;
  await db.from("payments").update({ created_at: new Date(Date.now() - 5 * 60000).toISOString() }).eq("reference", ref);
  const { data: tok } = await db.from("cron_token").select("token").limit(1).single();
  const cron = () => visit(`${SITE}/api/cron/sessions?only=premium`, { method: "POST", headers: { "x-tick": tok.token } }).then((x) => x.json());
  await db.from("payments").update({ checked_at: new Date(Date.now() - 31 * 60000).toISOString() }).eq("reference", stuck);
  await cron();
  ok("half an hour later the refund is tried again and goes through", (await row(stuck)).status === "refunded" && (await alerts(stuck)).every((a) => a.kind !== "refund_failed" || a.closed_at));
  ok("late money still switches Premium on by itself (5-minute job)", (await row(ref)).status === "paid" && Math.round(((await until(A)) - was) / DAY) === 14);

  part("Privacy");
  ok("a student can't check another student's payment", (await verify(B, ref)).code === 404);
  ok("a student can't read another student's payments or Premium", !(await B.sb.from("payments").select("id").eq("user_id", A.id)).data?.length && !(await B.sb.from("premium").select("until").eq("user_id", A.id)).data?.length);
  const far = new Date(Date.now() + 999 * DAY).toISOString(), bUntil = await until(B);
  const tries = await Promise.all([B.sb.from("premium").update({ until: far }).eq("user_id", B.id), B.sb.from("premium").insert({ user_id: B.id, mode: "live", until: far }),
    B.sb.from("payments").insert({ user_id: B.id, reference: `x-${randomUUID()}`, mode: "test", pass: "exam", days: 14, amount: 1 }), B.sb.from("payments").update({ status: "paid" }).eq("user_id", B.id),
    B.sb.rpc("grant_pass", { p_reference: "x", p_mode: "test", p_amount: 1, p_currency: "NGN", p_channel: "card", p_paid_at: far }),
    B.sb.rpc("take_plan_use", { p_user: B.id, p_kind: "plan:chat", p_limit: 1, p_weekly: false }), B.sb.rpc("give_back_plan_use", { p_user: B.id, p_kind: "plan:chat", p_day: lagosToday() })]);
  ok("a student can't give themselves Premium or uses", tries.every((t) => t.error) && (await until(B)) === bUntil && (await until(B, "live")) === 0);
  ok("signed-out visitors can't pay", (await api(null, "/api/premium", { action: "checkout", pass: "exam" })).code === 401);

  part("Reminders and the end of Premium");
  const reminders = async () => (await db.from("notify_sent").select("key").eq("user_id", A.id).like("key", "premium-%")).data.map((x) => x.key.split(":")[0]).sort().join();
  await db.from("notify_sent").delete().eq("user_id", A.id);
  await setUntil(A, 2.5 * DAY); await cron(); await cron();
  ok("3 days before: one reminder", (await reminders()) === "premium-3d", await reminders());
  await setUntil(A, 40 * DAY); await cron();
  ok("after renewing, the old reminders stay quiet", (await reminders()) === "premium-3d");
  await db.from("notify_sent").delete().eq("user_id", A.id);
  await setUntil(A, 0.5 * DAY); await Promise.all([cron(), cron()]);
  ok("1 day before: one reminder, even if two jobs overlap", (await reminders()) === "premium-1d", await reminders());
  await db.from("payments").update({ paid_at: new Date(Date.now() - 30 * DAY).toISOString() }).eq("user_id", A.id).eq("status", "paid");
  await db.from("payments").update({ refund_at: new Date(Date.now() - 30 * DAY).toISOString() }).eq("user_id", A.id).eq("status", "refunded"); // those messages were read
  let n = (await api(A, "/api/premium")).notice;
  ok("the app also says it ends soon", n?.kind === "ending");
  await clearUsed(A); await setUntil(A, -47 * 3600000); await cron();
  n = (await api(A, "/api/premium")).notice;
  ok("when the pass ends they're told about the 48 hours", n?.kind === "grace" && /premium-grace/.test(await reminders()), JSON.stringify(n));
  let page48 = await html(A, "/me/premium");
  ok("47 hours after the end it's still Premium, and they can renew", page48.includes("Time to renew") && page48.includes("Renew your pass"));
  await setUsed(A, "chat", 15); r = await api(A, "/api/chat", { message: "hello", day: lagosToday() });
  ok("and the Premium limits still count", r.code === 200, JSON.stringify(r).slice(0, 200));
  await clearUsed(A);
  r = await api(A, "/api/premium", { action: "checkout", pass: "exam" }); pays.get(r.reference).status = "success"; await verify(A, r.reference);
  ok("renewing in those hours starts from the payment (14 full days)", (await daysLeft(A)) === 14);
  await db.from("payments").update({ paid_at: new Date(Date.now() - 30 * DAY).toISOString() }).eq("user_id", A.id).eq("status", "paid");
  await setUntil(A, -49 * 3600000); await cron();
  n = (await api(A, "/api/premium")).notice; await api(A, "/api/premium", { action: "seen", key: n?.key });
  ok("49 hours after the end, one message in the app", n?.kind === "ended" && (await api(A, "/api/premium")).notice === null);
  ok("and the page says Free again", (await html(A, "/me/premium")).includes("Pick a pass"));

  part("Free limits (Amaka's Premium has ended)");
  await clearUsed(A);
  const chat = (s, message, attachments) => api(s, "/api/chat", { message, attachments, day: lagosToday() });
  ai.fail = true; r = await chat(A, "hi"); ai.fail = false;
  ok("a failed AI answer isn't counted", r.code === 502 && (await used(A, "chat")) === 0 && (await used(A, "web")) === 0);
  await setUsed(A, "chat", 14); const fifteenth = await chat(A, "hi"), over = await chat(A, "hi");
  ok("15 messages, then a friendly Go Premium message", fifteenth.code === 200 && over.code === 429 && over.premium === true && over.error === "You've used today's 15 Kiki messages. Go Premium, or come back tomorrow.", JSON.stringify([fifteenth, over]));
  await setUsed(A, "chat", 13); const burst = await Promise.all(Array.from({ length: 5 }, () => chat(A, "hi")));
  ok("five at once can't share the last two", burst.filter((x) => x.code === 200).length === 2, burst.map((x) => x.code).join());
  await clearUsed(A);
  const s1 = await chat(A, "SEARCH"), s2 = await chat(A, "SEARCH"), s3 = await chat(A, "SEARCH");
  ok("2 web searches a week, then Kiki answers without searching", s1.reply === "SEARCHED" && s2.reply === "SEARCHED" && s3.code === 200 && s3.reply === "PLAIN");
  ok("messages that don't search don't use one", (await used(A, "web")) === 2);
  const doc = (text, pages = 1, pics) => ({ name: "notes.pdf", kind: "pdf", mime: "application/pdf", text, pages, pics });
  ok("2 files a message", (await chat(A, "hi", [doc("a"), doc("b"), doc("c")])).code === 429 && (await chat(A, "hi", [doc("a"), doc("b")])).code === 200);
  ok("a file over 30 pages is refused", (await chat(A, "hi", [doc("a", 31)])).code === 429);
  ok("a big file that claims to have 1 page is refused", (await chat(A, "hi", [doc("a".repeat(130000), 1)])).code === 429);
  const quiz = (s, n_, topic) => api(s, "/api/generate-cbt", topic ? { topic, numQuestions: n_ } : { sourceText: notes, numQuestions: n_ });
  const count = async (id) => (await db.from("cbt_questions").select("id", { count: "exact", head: true }).eq("cbt_set_id", id)).count;
  ai.fail = true; await quiz(A, 10); ai.fail = false;
  ok("a failed quiz isn't counted", (await used(A, "quiz")) === 0);
  r = await quiz(A, 100);
  ok("quizzes stop at 20 questions", (await count(r.cbtSetId)) === 20);
  await setUsed(A, "quiz", 2); r = await chat(A, "MAKEQUIZ 50 notes", [doc(notes.repeat(3))]);
  ok("quizzes Kiki makes in chat count and stop at 20", r.card?.n === 20 && (await used(A, "quiz")) === 3, JSON.stringify(r));
  ok("3 quizzes a day, on the quiz page and in chat", (await quiz(A, 10)).code === 429 && !(r = await chat(A, "MAKEQUIZ 10 notes", [doc(notes.repeat(3))])).card && r.premium === true);
  const t1 = await quiz(A, 10, "World capitals"), t2 = await chat(A, "MAKEQUIZ 10 topic"), t3 = await quiz(A, 10, "World capitals");
  ok("2 topic quizzes a week", t1.code === 200 && !!t2.card && t3.code === 429 && /on Monday/.test(t3.error), JSON.stringify([t1, t2, t3]));
  const duel = (s, k) => api(s, "/api/challenge/create", { opponentId: B.id, source: "ai", sourceText: notes, n: k, qtype: "objective" });
  r = await duel(A, 100); const asked = ai.calls.at(-1).messages[0].content.at(-1).text;
  ok("challenges stop at 20 questions", r.code === 200 && /exactly 23 /.test(asked), asked.slice(0, 60));
  r = await chat(A, "CHALLENGE 50 Bola"); ok("a challenge from chat counts", r.card?.n === 20 && (await used(A, "challenge")) === 2, JSON.stringify(r));
  ok("2 challenges a day", (await duel(A, 5)).code === 429 && !(await chat(A, "CHALLENGE 5 Bola")).card);
  const essay = (s) => api(s, "/api/generate-essay", { sourceText: notes });
  ai.fail = true; await essay(A); ai.fail = false;
  ok("1 essay a day, and a failed one isn't counted", (await essay(A)).code === 200 && (await essay(A)).code === 429);

  part("Premium limits (Bola)");
  await clearUsed(B);
  r = await quiz(B, 100); ok("quizzes up to 100 questions", (await count(r.cbtSetId)) === 100, JSON.stringify(r));
  r = await chat(B, "CHALLENGE 100 Amaka"); ok("challenges up to 100 questions", r.card?.n === 100);
  ok("5 files a message, and big ones", (await chat(B, "hi", Array.from({ length: 5 }, () => doc("a".repeat(130000), 90)))).code === 200);
  for (const [kind, last, go] of [["chat", 59, () => chat(B, "hi")], ["quiz", 9, () => quiz(B, 5)], ["topic", 1, () => quiz(B, 5, "Rivers")], ["challenge", 4, () => api(B, "/api/challenge/create", { opponentId: A.id, source: "ai", sourceText: notes, n: 5 })], ["essay", 4, () => essay(B)]]) {
    await clearUsed(B); await setUsed(B, kind, last);
    const x = await go(), y = await go();
    ok(`${last + 1} a day: ${kind}`, x.code === 200 && y.code === 429 && y.premium === false, JSON.stringify([x, y]));
  }
  await clearUsed(B); await setUsed(B, "web", 4);
  ok("5 a day: web searches", (await chat(B, "SEARCH")).reply === "SEARCHED" && (await chat(B, "SEARCH")).reply === "PLAIN");

  part("A normal student while payments are off (Chidi)");
  ok("no Premium row on Profile (a tester has it)", !(await html(C, "/me")).includes("PassPal Premium") && (await html(A, "/me")).includes("PassPal Premium"));
  const page = await html(C, "/me/premium");
  ok("the Go Premium page doesn't open", !page.includes("Pick a pass"));
  ok("they can't start a payment", (await api(C, "/api/premium", { action: "checkout", pass: "exam" })).code === 403);
  ok("no Premium messages", (await api(C, "/api/premium")).notice === null);
  r = await quiz(C, 30); ok("quizzes still go up to 30", (await count(r.cbtSetId)) === 30);
  r = await quiz(C, 100); ok("and stop at 30, like today", (await count(r.cbtSetId)) === 30);
  ok("4 quizzes, 2 essays, 5 files all fine", (await quiz(C, 5)).code === 200 && (await quiz(C, 5)).code === 200 && (await essay(C)).code === 200 && (await essay(C)).code === 200 && (await chat(C, "hi", Array.from({ length: 5 }, () => doc("a", 90)))).code === 200);
  ok("nothing is counted against a plan", !(await db.from("usage_daily").select("kind").eq("user_id", C.id).like("kind", "plan:%")).data.length);

  part("Payments on for everyone");
  await start({ PAYMENTS_ON: "1" });
  ok("everyone sees Go Premium", (await html(C, "/me/premium")).includes("Pick a pass"));
  await setUsed(C, "essay", 1); ok("and gets the Free limits", (await essay(C)).code === 429);

  part("Our database failing");
  ref = await buy(B, "exam"); was = await until(B);
  await start({ ...testers, SUPABASE_SERVICE_ROLE_KEY: "broken" });
  ok("the webhook asks Paystack to try again", (await hook(ref)) === 500);
  await start({ ...testers, PAYSTACK_SECRET_KEY: KEY });
  ok("and the retry gives the days", (await hook(ref)) === 200 && (await until(B)) > was);

  part("The server in live mode");
  ref = await buy(B, "exam"); was = await until(B);
  await start({ ...testers, PAYSTACK_SECRET_KEY: LIVE });
  ok("Bola's test Premium counts for nothing", (await html(B, "/me/premium")).includes("Pick a pass"));
  ok("a test payment gives nothing", (await hook(ref)) === 200 && (await verify(B, ref)).status === "unknown" && (await until(B)) === was && (await until(B, "live")) === 0);
  r = await api(B, "/api/premium", { action: "checkout", pass: "exam" });
  ok("a live key can't start a payment yet, with a clear message", r.code === 503 && /test mode/.test(r.error));
}

let crash = null;
try { await main(); } catch (e) { crash = e; }
finally {
  console.log("\nCleaning up...");
  if (crash?.cause) console.log("cause:", crash.cause.code ?? "", crash.cause.message, "| PassPal still running:", child?.exitCode === null);
  if (crash && child) console.log(child.log().split("\n").filter((l) => /error|failed/i.test(l)).slice(-12).join("\n"));
  await stop().catch(() => {}); fake.close(); fake.closeAllConnections?.();
  for (const s of people) {
    const { data: mine } = await db.from("payments").select("id").eq("user_id", s.id);
    if (mine?.length) await db.from("admin_alerts").delete().in("payment_id", mine.map((x) => x.id));
    const { error: p } = await db.from("payments").delete().eq("user_id", s.id); // before the account, or they'd lose their owner and stay
    const { error: u } = await db.auth.admin.deleteUser(s.id);
    if ((p && !/payments/.test(p.message)) || u) console.log(`COULDN'T DELETE ${s.email}:`, (p ?? u).message);
  }
  console.log(`Deleted ${people.length} throwaway students.`);
}
if (crash) console.log("\nThe script stopped early:", crash.message);
console.log(`\n${passed} passed, ${failed.length} failed${failed.length ? `:\n- ${failed.join("\n- ")}` : ""}`);
process.exit(crash || failed.length ? 1 : 0);
