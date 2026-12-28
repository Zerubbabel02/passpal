// Run with: npm test   (no internet, no database: these check the rules only)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrast, nextStreak, quizXp, overlaps, prevDay } from "../src/lib/rules.ts";
import { mixOptions } from "../src/lib/quiz.ts";
import { READ, cut, handoutParts } from "../src/lib/parts.ts";
import { PASSES, canBuy, renewFrom } from "../src/lib/premium.ts";
import { fromPaystack, mustBounce } from "../src/lib/payRules.ts";
import { USERNAME, cleanUsername, fromName, madeByUs } from "../src/lib/username.ts";

const back = (d, n) => Array.from({ length: n }, () => (d = prevDay(d)));

test("streak: practising the next day adds one", () => {
  assert.deepEqual(nextStreak({ streak: 6, last: "2026-12-26", day: "2026-12-27", days: back("2026-12-27", 6) }), { streak: 7, last: "2026-12-27" });
});
test("streak: reading sent late never resets it", () => {
  const days = ["2026-12-27", ...back("2026-12-27", 6)];
  assert.deepEqual(nextStreak({ streak: 7, last: "2026-12-27", day: "2026-12-26", days }), { streak: 7, last: "2026-12-27" });
});
test("streak: a late day fills a gap", () => {
  assert.deepEqual(nextStreak({ streak: 1, last: "2026-12-27", day: "2026-12-26", days: ["2026-12-27", "2026-12-25", "2026-12-24"] }), { streak: 4, last: "2026-12-27" });
});
test("streak: a missed day starts again, the same day changes nothing, the first ever is 1", () => {
  assert.equal(nextStreak({ streak: 9, last: "2026-12-20", day: "2026-12-27", days: back("2026-12-21", 9) }).streak, 1);
  assert.equal(nextStreak({ streak: 5, last: "2026-12-27", day: "2026-12-27", days: ["2026-12-27"] }).streak, 5);
  assert.equal(nextStreak({ streak: 0, last: null, day: "2026-12-27", days: [] }).streak, 1);
});
test("streak: works across the new year", () => assert.equal(nextStreak({ streak: 3, last: "2026-12-31", day: "2027-01-01", days: back("2027-01-01", 3) }).streak, 4));

test("XP: repeating a quiz only pays for getting better", () => {
  assert.equal(quizXp(20, null), 90);
  assert.equal(quizXp(20, 20), 5);
  assert.equal(quizXp(18, 12), 29);
  assert.equal(quizXp(3, 12), 5);
});

test("sessions: overlapping times clash, back to back is fine", () => {
  const at = (h, minutes) => ({ starts_at: `2027-01-05T${h}:00Z`, minutes });
  assert.equal(overlaps(at("16:00", 60), at("16:30", 60)), true);
  assert.equal(overlaps(at("15:00", 180), at("16:00", 30)), true);
  assert.equal(overlaps(at("16:00", 60), at("17:00", 60)), false);
  assert.equal(overlaps(at("16:00", null), at("16:59", 30)), true);
  assert.equal(overlaps({ starts_at: null, minutes: 60 }, at("16:00", 60)), false);
});

test("options: the right answer moves around evenly and stays right", () => {
  const n = { A: 0, B: 0, C: 0, D: 0 };
  for (let i = 0; i < 4000; i++) {
    const q = mixOptions({ options: { A: "one", B: "right", C: "two", D: "three" }, answer: "B" });
    assert.equal(q.options[q.answer], "right");
    n[q.answer]++;
  }
  for (const k in n) assert.ok(n[k] > 850 && n[k] < 1150, `${k}: ${n[k]}`);
});
test("options: 'All of the above' stays last, and letters named in the words are left alone", () => {
  for (let i = 0; i < 50; i++) assert.equal(mixOptions({ options: { A: "x", B: "y", C: "z", D: "All of the above" }, answer: "D" }).answer, "D");
  const both = { options: { A: "x", B: "y", C: "Both A and B", D: "z" }, answer: "C" };
  assert.equal(mixOptions(both), both);
  const named = { options: { A: "x", B: "y", C: "w", D: "z" }, answer: "C" };
  assert.equal(mixOptions(named, "Option A is wrong because it is too slow."), named);
});

const para = (n, tag) => Array.from({ length: n }, (_, i) => `${tag} sentence number ${i} explains one more idea in the course.`).join("\n");
test("long handouts: short ones have no parts", () => assert.deepEqual(handoutParts(para(100, "A")), []));
test("long handouts: headings become parts, and nothing is lost", () => {
  const text = "CSC 325\nWeek 1\nWeek 2\nWeek 3\n" + [1, 2, 3].map((w) => `Week ${w}: Topic ${w}\n${para(350, `w${w}`)}\n`).join("");
  const p = handoutParts(text);
  assert.deepEqual(p.map((x) => x.title), ["Week 1", "Week 2", "Week 3"]);
  assert.equal(p[1].sub, "Topic 2");
  assert.equal(p.map((x) => x.text).join("").length, text.trim().length);
});
test("long handouts: no headings gives equal parts, and a part is never too long to read", () => {
  const text = para(2500, "x");
  const p = handoutParts(text);
  assert.equal(p.map((x) => x.text).join(""), text);
  assert.ok(p.length > 3 && p.every((x) => x.text.length <= READ && x.text.length > 5000));
  const solid = "a".repeat(100_000); // no breaks at all
  assert.equal(cut(solid, 4).join(""), solid);
});

test("premium: prices are the agreed ones, and a pass can be renewed from its last day", () => {
  assert.deepEqual(Object.values(PASSES).map((p) => [p.kobo, p.days]), [[120000, 14], [200000, 30], [700000, 120]]);
  const until = "2027-01-20T14:00:00.000Z";
  assert.equal(renewFrom(until), "2027-01-19T23:00:00.000Z");
  assert.equal(canBuy(until, Date.parse("2027-01-19T22:00:00Z")), false);
  assert.equal(canBuy(until, Date.parse("2027-01-20T01:00:00Z")), true);
});
test("payments: only the exact amount counts", () => {
  const p = { amount: 200000, currency: "NGN", mode: "live" };
  assert.equal(mustBounce(p, { amount: 200000, currency: "NGN", domain: "live" }), null);
  assert.equal(mustBounce(p, { amount: 120000, currency: "NGN", domain: "live" }), "under");
  assert.equal(mustBounce(p, { amount: 250000, currency: "NGN", domain: "live" }), "over");
  assert.equal(mustBounce(p, { amount: 200000, currency: "USD", domain: "live" }), "currency");
  assert.equal(mustBounce(p, { amount: 200000, currency: "NGN", domain: "test" }), "mode");
});
test("payments: Paystack's messages are sorted correctly", () => {
  assert.deepEqual(fromPaystack({ event: "charge.success", data: { reference: "pp-1" } }), { kind: "paid", reference: "pp-1" });
  assert.deepEqual(fromPaystack({ event: "refund.processed", data: { transaction_reference: "pp-1", status: "processed", amount: "200000", id: 9 } }),
    { kind: "refund", reference: "pp-1", status: "processed", amount: 200000, id: 9 });
  const d = fromPaystack({ event: "charge.dispute.create", data: { id: 5, due_at: "2027-01-06T10:00:00Z", transaction: { reference: "pp-2" }, status: "awaiting-merchant-feedback" } });
  assert.equal(d.kind, "dispute"); assert.equal(d.reference, "pp-2"); assert.equal(d.open, true);
  assert.equal(fromPaystack({ event: "charge.dispute.resolve", data: { id: 5, transaction: { reference: "pp-2" } } }).open, false);
  assert.equal(fromPaystack({ event: "transfer.success", data: {} }), null);
  assert.equal(fromPaystack(null), null);
});

test("colours: words and buttons can be read in the sun (4.5 to 1), in every accent", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const read = (block) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{3,6})\b/g)].map((m) => [m[1], m[2].length === 4 ? "#" + [...m[2].slice(1)].map((c) => c + c).join("") : m[2]]));
  const block = (start) => css.slice(css.indexOf(start), css.indexOf("}", css.indexOf(start)));
  const light = read(block(":root {")), dark = { ...light, ...read(block("html[data-theme=dark] {")) };
  for (const [name, base, on] of [["light", light, (a) => `html[data-accent=${a}]`], ["dark", dark, (a) => `html[data-theme=dark][data-accent=${a}]`]]) {
    for (const accent of ["green", "ocean", "sunset", "grape", "rose"]) {
      const t = accent === "green" ? base : { ...base, ...read(block("\n" + on(accent))) };
      const pairs = [["text", "card"], ["muted", "card"], ["muted", "bg"], ["muted", "track"], ["faint", "card"], ["faint", "bg"], ["p", "card"], ["p", "bg"], ["tail", "card"], ["gold-t", "card"],
        ["onp", "p"], ["onc", "tail"], ["onc", "sky"], ["onc", "grape"], ["ink-on-gold", "gold"]];
      for (const [a, b] of pairs) assert.ok(contrast(t[a], t[b]) >= 4.5, `${name} ${accent}: ${a} on ${b} is ${contrast(t[a], t[b]).toFixed(2)}`);
    }
  }
});

test("badges: tiers, progress and what's new", async () => {
  const { BADGES, badgesFor, newBadges, nextUp, tiersEarned } = await import("../src/lib/badges.ts");
  const none = { quizzes: 0, perfect: 0, streak: 0, hours: 0, xp: 0, essay: 0, buddies: 0, wins: 0, owl: 0 };
  assert.equal(tiersEarned(badgesFor(none)), 0);
  assert.equal(nextUp(badgesFor(none)), null);
  const list = badgesFor({ ...none, quizzes: 9, xp: 2500, hours: 0.99, essay: 79.9, wins: 60 }), get = (k) => list.find((b) => b.key === k);
  assert.deepEqual(get("quizzes"), { key: "quizzes", tier: 1, have: 9, next: 10 });
  assert.equal(get("xp").tier, 2);
  assert.equal(get("hours").tier, 0);
  assert.equal(get("essay").tier, 2);
  assert.deepEqual([get("wins").tier, get("wins").next], [4, null]);
  assert.equal(nextUp(list).key, "essay"); // 79 of 80, closer than 9 of 10
  assert.deepEqual(newBadges(list, ["badge:quizzes:1", "badge:xp:1", "badge:wins:4", "badge:essay:2"]).map((b) => b.key), ["xp"]);
  for (const b of Object.values(BADGES)) assert.ok(b.at.every((n, i) => !i || n > b.at[i - 1]));
});

test("usernames are offered from the name", () => {
  assert.equal(fromName("Ada Grace Okafor"), "adaokafor");
  assert.equal(fromName("Chíká  O'Neil"), "chikaoneil");
  assert.equal(fromName("Jo"), null);
  assert.ok(USERNAME.test(fromName("Oluwaseunfunmilayo Adebayo-Ogunlesi")));
  assert.equal(cleanUsername("Ada.Okafor 22@"), "adaokafor22");
  assert.ok(madeByUs("student_1f9a", "1f9abc00-0000"));
  assert.ok(madeByUs("adaokafor22_1f9a", "1f9abc00-0000"));
  assert.ok(!madeByUs("adaokafor", "1f9abc00-0000"));
});
