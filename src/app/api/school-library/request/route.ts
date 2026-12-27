import { NextResponse, after } from "next/server";
import { authed, fail, NOT_SIGNED_IN } from "@/lib/api";
import { adminClient } from "@/lib/supabase/admin";
import { notThere } from "@/lib/alerts";
import { pushTo } from "@/lib/push";

const KINDS = ["handout", "past_question", "notes"];
const MOST = 60; // open requests one student can have
type Row = { user_id: string; course_id: string; kind: string; courses: { code: string; name: string | null } | { code: string; name: string | null }[] | null };
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] ?? null : x);

// What a class has asked for: one line per course, most wanted first. Names are never sent, only how many.
function byCourse(rows: Row[], me: string) {
  const m = new Map<string, { id: string; code: string; name: string | null; kinds: Record<string, number>; people: Set<string>; mine: string[] }>();
  for (const r of rows) {
    const c = one(r.courses);
    const x = m.get(r.course_id) ?? { id: r.course_id, code: c?.code ?? "Course", name: c?.name ?? null, kinds: {}, people: new Set<string>(), mine: [] };
    x.kinds[r.kind] = (x.kinds[r.kind] ?? 0) + 1;
    x.people.add(r.user_id);
    if (r.user_id === me) x.mine.push(r.kind);
    m.set(r.course_id, x);
  }
  return [...m.values()].map(({ people, ...x }) => ({ ...x, people: people.size })).sort((a, b) => b.people - a.people || a.code.localeCompare(b.code));
}

// ?dept=&level= is for that class's rep; without them it's the student's own class. { on: false } until SQL 035 has run.
export async function GET(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return NextResponse.json({ on: false });
  const { data: me } = await supabase.from("profiles").select("school_id,department_id,level").eq("id", user.id).maybeSingle();
  if (!me?.school_id) return NextResponse.json({ on: false });
  const qs = new URL(request.url).searchParams;
  const dept = qs.get("dept") || me.department_id, level = qs.get("level") || me.level;
  if (!dept || !level) return NextResponse.json({ on: false });
  if (dept !== me.department_id || level !== me.level) {
    const { data: role } = await db.from("class_roles").select("id").eq("user_id", user.id).eq("status", "active").gt("ends_at", new Date().toISOString())
      .eq("school_id", me.school_id).eq("department_id", dept).eq("level", level).limit(1).maybeSingle();
    if (!role) return fail("That isn't your class.", 403);
  }
  const { data, error } = await db.from("library_requests").select("user_id,course_id,kind,courses(code,name)").eq("school_id", me.school_id).eq("department_id", dept).eq("level", level)
    .is("done_at", null).limit(1000);
  if (error) { if (!notThere(error)) console.error("library requests:", error.message); return NextResponse.json({ on: false }); }
  return NextResponse.json({ on: true, courses: byCourse((data ?? []) as Row[], user.id) });
}

// { courses: [ids], kinds: [...] } asks for every one of them at once. { cancel: courseId } takes one back.
export async function POST(request: Request) {
  const { supabase, user } = await authed();
  if (!user) return NOT_SIGNED_IN(supabase);
  const db = adminClient();
  if (!db) return fail("Asking for files isn't switched on yet.", 503);
  const b = await request.json().catch(() => ({}));
  if (typeof b.cancel === "string") {
    const { error } = await db.from("library_requests").delete().eq("user_id", user.id).eq("course_id", b.cancel).is("done_at", null);
    return error ? fail("Couldn't take that back. Try again.", 502) : NextResponse.json({ ok: true });
  }
  const ids = [...new Set((Array.isArray(b.courses) ? b.courses : []).filter((x: unknown) => typeof x === "string"))].slice(0, 40) as string[];
  const kinds = KINDS.filter((k) => Array.isArray(b.kinds) && b.kinds.includes(k));
  if (!ids.length) return fail("Tick at least one course.");
  if (!kinds.length) return fail("Pick what you need: handouts, past questions or notes.");
  const { data: me } = await supabase.from("profiles").select("school_id,department_id,level").eq("id", user.id).maybeSingle();
  if (!me?.school_id || !me.department_id || !me.level) return fail("Pick your school, department and level first.");
  const { data: real } = await db.from("courses").select("id,code").in("id", ids).eq("school_id", me.school_id);
  if (!real?.length) return fail("Those courses aren't at your school.");

  const { data: open, error } = await db.from("library_requests").select("course_id,kind").eq("user_id", user.id).is("done_at", null);
  if (error) return fail(notThere(error) ? "Asking for files isn't switched on yet." : "Couldn't send that. Try again.", 503);
  const have = new Set((open ?? []).map((r) => `${r.course_id}:${r.kind}`));
  const rows = real.flatMap((c) => kinds.filter((k) => !have.has(`${c.id}:${k}`))
    .map((kind) => ({ user_id: user.id, school_id: me.school_id, department_id: me.department_id, level: me.level, course_id: c.id, kind })));
  if (have.size + rows.length > MOST) return fail(`You can have ${MOST} open requests. Take some back first.`, 429);
  if (rows.length) {
    const { error: e } = await db.from("library_requests").insert(rows);
    if (e && !/duplicate|unique/i.test(e.message)) return fail("Couldn't send that. Try again.", 502);
    after(() => tellReps(me.school_id, me.department_id, me.level, user.id, real.map((c) => c.code)));
  }
  return NextResponse.json({ ok: true, asked: rows.length });
}

// The class's reps hear about new requests at most once a day; their class rep page always has the full list.
async function tellReps(school: string, dept: string, level: string, from: string, codes: string[]) {
  const db = adminClient()!;
  const { data: reps } = await db.from("class_roles").select("user_id").eq("school_id", school).eq("department_id", dept).eq("level", level).eq("status", "active").gt("ends_at", new Date().toISOString());
  const ids = (reps ?? []).map((r) => r.user_id as string).filter((x) => x !== from);
  if (!ids.length) return;
  const key = `files:${dept}:${level}`;
  const { data: told } = await db.from("notify_sent").select("user_id").eq("key", key).in("user_id", ids).gte("sent_at", new Date(Date.now() - 86400000).toISOString());
  const skip = new Set((told ?? []).map((t) => t.user_id as string)), to = ids.filter((x) => !skip.has(x));
  if (!to.length) return;
  await db.from("notify_sent").upsert(to.map((user_id) => ({ user_id, key, sent_at: new Date().toISOString() })));
  await pushTo(to, { kind: "rep", title: "Your class needs files", body: `${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` and ${codes.length - 3} more` : ""}. Add one and everyone who asked gets a message.`, url: "/me/class-rep", tag: "class-files" }, { ttl: 86400 }).catch(() => 0);
}
