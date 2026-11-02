import type { SupabaseClient } from "@supabase/supabase-js";

// Schools and departments (migration 010). The whole list of schools (about 600) is loaded once and searched on
// the phone, so results appear as the student types, even on a slow connection.
export type School = { id: string; name: string; short: string; aliases: string[]; kind: string; state: string | null; city: string | null; status: string };
export type Department = { id: string; name: string; faculty: string | null; school_id: string | null; status: string };

export const KIND: Record<string, string> = {
  university: "University", polytechnic: "Polytechnic", college: "College of education", nursing: "College of nursing", other: "School",
};
const KIND_ORDER: Record<string, number> = { university: 0, polytechnic: 1, college: 2, nursing: 3, other: 4 };
export const STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo",
  "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun",
  "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

let cache: Promise<School[]> | null = null;
export function loadSchools(sb: SupabaseClient, fresh = false): Promise<School[]> {
  if (cache && !fresh) return cache;
  cache = (async () => {
    const all: School[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from("schools").select("id,name,short,aliases,kind,state,city,status").neq("status", "rejected")
        .order("name").range(from, from + 999);
      if (error) throw error;
      all.push(...((data ?? []) as School[]));
      if (!data || data.length < 1000) break;
    }
    return all;
  })().catch((e) => { cache = null; throw e; });
  return cache;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
type Prepared = { s: School; short: string; name: string; aliases: string[]; place: string; words: string[] };
const prepared = new WeakMap<School[], Prepared[]>();
function prep(list: School[]) {
  let p = prepared.get(list);
  if (!p) {
    p = list.map((s) => {
      const short = norm(s.short), name = norm(s.name), aliases = s.aliases.map(norm), place = norm(`${s.city || ""} ${s.state || ""}`);
      return { s, short, name, aliases, place, words: `${short} ${name} ${aliases.join(" ")} ${place}`.split(" ") };
    });
    prepared.set(list, p);
  }
  return p;
}

// Best matches first: the exact short name ("GSU", "ATBU"), then another known name, the start of the full name,
// every typed word starting a word of the name, short name or town ("Bauchi"), then anything containing it.
// Ties: universities, then polytechnics, then colleges, then A to Z. Nothing typed: the whole list, A to Z.
export function searchSchools(list: School[], q: string): School[] {
  const n = norm(q);
  if (!n) return list;
  const flat = n.replace(/ /g, ""), toks = n.split(" ");
  const scored: [School, number][] = [];
  for (const p of prep(list)) {
    let v = 0;
    if (p.short.replace(/ /g, "") === flat) v = 100;
    else if (p.aliases.some((a) => a.replace(/ /g, "") === flat)) v = 92;
    else if (p.short.replace(/ /g, "").startsWith(flat)) v = 85;
    else if (p.name.startsWith(n)) v = 80;
    else if (p.aliases.some((a) => a.startsWith(n))) v = 70;
    else if (toks.every((t) => p.words.some((w) => w.startsWith(t)))) v = 60;
    else if (`${p.name} ${p.aliases.join(" ")} ${p.place}`.includes(n)) v = 40;
    if (v) scored.push([p.s, v]);
  }
  return scored.sort((a, b) => b[1] - a[1] || (KIND_ORDER[a[0].kind] ?? 9) - (KIND_ORDER[b[0].kind] ?? 9) || a[0].name.localeCompare(b[0].name)).map((x) => x[0]);
}

// A school's departments. A school with its own full list (schools.own_departments, ATBU so far) shows only
// that; any other school shows the common list plus its own approved extras. Either way the student's own
// waiting requests for this school are included.
export async function loadDepartments(sb: SupabaseClient, schoolId: string): Promise<{ list: Department[]; own: boolean }> {
  const [{ data }, { data: school }] = await Promise.all([
    sb.from("departments").select("id,name,faculty,school_id,status").or(`school_id.eq.${schoolId},school_id.is.null`).neq("status", "rejected").order("name"),
    sb.from("schools").select("own_departments").eq("id", schoolId).maybeSingle(),
  ]);
  const all = (data ?? []) as Department[];
  const own = !!school?.own_departments;
  return { list: own ? all.filter((d) => d.school_id === schoolId) : all, own };
}

// Other names students use for a department, so "MBBS" finds Medicine and Surgery.
const DEPT_ALIASES: Record<string, string[]> = {
  "medicine and surgery": ["mbbs", "medicine", "med surg"],
  "medical laboratory science": ["mls", "med lab", "medlab"],
  "nursing": ["nursing science", "bnsc"],
  "nursing science": ["nursing", "bnsc"],
  "pharmacy": ["pharm d", "pharmd", "b pharm"],
  "physiology": ["human physiology"],
  "human physiology": ["physiology"],
  "anatomy": ["human anatomy"],
  "physiotherapy": ["physio"],
  "computer science": ["csc", "comp sci"],
  "mass communication": ["mass comm", "media studies"],
};

// Spaces and punctuation don't count, so "Cybersecurity" finds "Cyber Security" and "information tech" finds
// "Information Technology".
const squash = (s: string) => norm(s).replace(/ /g, "");
export function deptMatches(d: Pick<Department, "name" | "faculty">, q: string) {
  const n = squash(q);
  if (!n) return true;
  return squash(d.name).includes(n) || squash(d.faculty || "").includes(n)
    || (DEPT_ALIASES[norm(d.name)] ?? []).some((a) => squash(a).includes(n));
}

export function requestError(message: string) {
  if (/too_many_requests/.test(message)) return "You already have 3 requests waiting. We'll check them soon.";
  if (/bad_name/.test(message)) return "Type the full name.";
  return "Couldn't send that. Check your connection and try again.";
}
