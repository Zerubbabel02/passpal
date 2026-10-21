// Builds PassPal's list of Nigerian schools (universities, polytechnics, colleges of education) from the
// pages saved in scripts/data/:
//   nuc/*.html   the National Universities Commission's official lists (federal, state, private universities)
//   *.wiki       Wikipedia's lists of universities (for short names and states), polytechnics and colleges
// Writes:
//   scripts/data/schools.json        the cleaned list, to read through
//   supabase/seed/schools.sql        upserts it into public.schools (safe to run again; matches on slug)
// Universities keep Wikipedia's abbreviation as their short name. Polytechnics and colleges have none there,
// so they get a readable shortened name ("Fed Poly Bauchi", "FCE Kano") marked short_checked = false until
// someone checks it. Run: node scripts/make-schools.mjs
import fs from "node:fs";

const DATA = new URL("./data/", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, DATA), "utf8");

// Short names people actually use, where the sources have none or a different one.
const SHORT = {
  "Abubakar Tafawa Balewa University": "ATBU",
  "Gombe State University": "GSU",
  "Federal University of Kashere": "FUK", "Federal University, Kashere": "FUK", "Federal University Kashere": "FUK",
  "Yaba College of Technology": "YABATECH",
  "Kaduna Polytechnic": "KADPOLY",
  "Auchi Polytechnic": "Auchi Poly",
  "Federal Polytechnic, Bauchi": "Fed Poly Bauchi",
};
// Extra words students might type.
const ALIASES = {
  "Abubakar Tafawa Balewa University": ["ATBU Bauchi", "Tafawa Balewa"],
  "Gombe State University": ["Gombe State Uni"],
  "Federal University of Kashere": ["FUKU", "FU Kashere", "FUKashere"], "Federal University Kashere": ["FUKU", "FU Kashere", "FUKashere"],
  "University of Lagos": ["Unilag"], "Ahmadu Bello University": ["ABU Zaria"], "Bayero University": ["BUK"],
  "Yaba College of Technology": ["Yaba Tech"], "Kaduna Polytechnic": ["Kad Poly"],
};

// ---------- wikitext ----------
function stripTemplates(s) {
  let out = "", depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("{{", i)) { depth++; i++; continue; }
    if (depth && s.startsWith("}}", i)) { depth--; i++; continue; }
    if (!depth) out += s[i];
  }
  return out;
}
function clean(cell) {
  let s = cell.replace(/<ref[^>]*\/>/g, "").replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "");
  s = stripTemplates(s);
  // A cell can start with formatting ("style=... | value"): drop it (links are still [[...]] here, so their | is safe).
  const bar = s.replace(/\[\[[^\]]*\]\]/g, (m) => "x".repeat(m.length)).indexOf("|");
  if (bar >= 0 && /=/.test(s.slice(0, bar))) s = s.slice(bar + 1);
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1").replace(/\[https?:\/\/[^\]]+\]/g, "");
  s = s.replace(/'{2,}/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return s.replace(/^[.,;\s]+|[.,;\s]+$/g, "");
}
const linkTarget = (cell) => (cell.match(/\[\[([^\]|#]+)/)?.[1] || "").replace(/\s*\([^)]*\)\s*$/, "").trim();

// Splits a page into tables, each with its section heading, header names and rows of [raw cells].
function tables(text) {
  const out = [];
  let heading = "", t = null, row = null;
  for (const line of text.split("\n")) {
    const h = line.match(/^(={2,4})\s*(.*?)\s*\1\s*$/);
    if (h && !t) { heading = h[2]; continue; }
    if (line.startsWith("{|")) { t = { heading, head: [], rows: [] }; row = null; continue; }
    if (!t) continue;
    if (line.startsWith("|}")) { if (row?.length) t.rows.push(row); out.push(t); t = null; continue; }
    if (line.startsWith("|-")) { if (row?.length) t.rows.push(row); row = []; continue; }
    if (line.startsWith("!")) { t.head.push(...line.slice(1).split("!!").map((c) => clean(c).toLowerCase())); continue; }
    if (line.startsWith("|+")) continue;
    if (line.startsWith("|")) { (row ||= []).push(...line.slice(1).split("||")); continue; }
    if (row?.length && line.trim()) row[row.length - 1] += " " + line; // a cell that runs over several lines
  }
  return out;
}

const STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti",
  "Enugu", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun",
  "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];
function stateOf(s) {
  if (/federal capital|\bfct\b|abuja/i.test(s)) return "FCT";
  if (/nassarawa/i.test(s)) return "Nasarawa";
  if (/akwa[- ]?ibom/i.test(s)) return "Akwa Ibom";
  return STATES.find((st) => new RegExp(`\\b${st}\\b`, "i").test(s)) || "";
}
const ownershipOf = (s) => /federal/i.test(s) ? "federal" : /state/i.test(s) ? "state" : /private/i.test(s) ? "private"
  : /uniform|military|police|army|navy|air ?force/i.test(s) ? "military" : "";

// ---------- short names ----------
const SMALL = new Set(["of", "and", "the", "for", "in", "at", "&"]);
const acronym = (name) => name.replace(/\([^)]*\)/g, " ").split(/[\s,\-]+/).filter((w) => w && !SMALL.has(w.toLowerCase()) && /^[A-Za-z]/.test(w))
  .map((w) => w[0].toUpperCase()).join("");
function readable(name) {
  let s = name.replace(/\s*,\s*/g, " ").replace(/\s+/g, " ").trim();
  const rules = [
    [/^Federal University of Technology\b/i, "FUT"], [/^Federal Polytechnic\b/i, "Fed Poly"],
    [/^Federal College of Education \(Technical\)/i, "FCE (T)"], [/^Federal College of Education \(Special\)/i, "FCE (Special)"],
    [/^Federal College of Education\b/i, "FCE"], [/\bState College of Education\b/i, "COE"], [/\bCollege of Education\b/i, "COE"],
    [/\bState Polytechnic\b/i, "Poly"], [/\bPolytechnic\b/i, "Poly"], [/\bCollege of Technology\b/i, "Tech"],
    [/\bCollege of Nursing Sciences?\b/i, "CON"], [/\bCollege of Nursing\b/i, "CON"], [/\bSchool of Nursing\b/i, "SON"],
    [/\bCollege of Health (Sciences and )?Technology\b/i, "COHT"], [/\bCollege of Agriculture\b/i, "COA"], [/\bUniversity\b/i, "Uni"],
  ];
  for (const [re, to] of rules) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 80);
const key = (s) => s.toLowerCase().replace(/\bthe\b/g, "").replace(/[^a-z0-9]/g, "");

// ---------- Wikipedia rows ----------
function wikiRows(file, kindOf) {
  const rows = [];
  for (const t of tables(read(file))) {
    const col = (...names) => t.head.findIndex((h) => names.some((n) => h.startsWith(n)));
    const iName = col("name", "institution"), iState = col("state", "host state"), iAbbr = col("abbreviation", "acronym");
    const iLoc = col("location", "city"), iFund = col("funding", "type", "ownership");
    if (iName < 0) continue;
    for (const r of t.rows) {
      const raw = r[iName] || "";
      let name = clean(raw);
      const formerly = name.match(/\s*\((?:formerly|former|now|previously)\s+([^)]+)\)/i);
      if (formerly) name = name.replace(formerly[0], "").trim();
      if (!name || name.length < 6 || /^(name|institution)$/i.test(name)) continue;
      const city = (iLoc >= 0 ? clean(r[iLoc] || "") : "").split(/[,(]/)[0].trim();
      rows.push({ name, target: linkTarget(raw), formerly: formerly ? formerly[1].trim() : "", city, kind: kindOf(name, t.heading),
        state: stateOf(iState >= 0 ? clean(r[iState] || "") : "") || stateOf(city) || stateOf(name),
        ownership: ownershipOf(iFund >= 0 ? clean(r[iFund] || "") : "") || ownershipOf(t.heading) || (/^federal\b/i.test(name) ? "federal" : ""),
        abbr: iAbbr >= 0 ? clean(r[iAbbr] || "").replace(/\s+/g, "") : "" });
    }
  }
  return rows;
}
const wUni = wikiRows("List_of_universities_in_Nigeria.wiki", () => "university");
const wPoly = wikiRows("List_of_polytechnics_in_Nigeria.wiki", (n, h) => /nursing/i.test(h) || /nursing|midwifery/i.test(n) ? "nursing" : /college of education/i.test(n) ? "college" : "polytechnic");
const wCol = wikiRows("List_of_colleges_of_education_in_Nigeria.wiki", (n) => /universit/i.test(n) ? "university" : "college");
// The state colleges are a plain bulleted list on that page.
const colText = read("List_of_colleges_of_education_in_Nigeria.wiki");
for (const line of colText.slice(colText.indexOf("==State colleges=="), colText.indexOf("==See also==")).split("\n")) {
  const m = line.match(/^\*\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  if (!m) continue;
  const name = (m[2] || m[1]).trim();
  wCol.push({ name, target: m[1].trim(), formerly: "", city: (name.match(/,\s*([^,]+)$/) || [])[1] || "", kind: "college", state: stateOf(name), ownership: "state", abbr: "" });
}

// Town -> state, from every Wikipedia row that has both, plus the state capitals and big university towns.
const TOWNS = { Umuahia: "Abia", Aba: "Abia", Uturu: "Abia", Yola: "Adamawa", Mubi: "Adamawa", Uyo: "Akwa Ibom", Awka: "Anambra", Nnewi: "Anambra", Okija: "Anambra",
  Yenagoa: "Bayelsa", Makurdi: "Benue", Otukpo: "Benue", Maiduguri: "Borno", Calabar: "Cross River", Asaba: "Delta", Abraka: "Delta", Warri: "Delta", Oghara: "Delta",
  Abakaliki: "Ebonyi", Benin: "Edo", "Benin City": "Edo", Ekpoma: "Edo", Okada: "Edo", Auchi: "Edo", "Ado-Ekiti": "Ekiti", "Ado Ekiti": "Ekiti", Nsukka: "Enugu",
  Owerri: "Imo", Dutse: "Jigawa", Zaria: "Kaduna", Kafanchan: "Kaduna", "Birnin Kebbi": "Kebbi", Lokoja: "Kogi", Anyigba: "Kogi", Ilorin: "Kwara", Ikeja: "Lagos",
  Akoka: "Lagos", Yaba: "Lagos", Epe: "Lagos", Lekki: "Lagos", Ikorodu: "Lagos", Lafia: "Nasarawa", Keffi: "Nasarawa", Minna: "Niger", Bida: "Niger",
  Abeokuta: "Ogun", Ota: "Ogun", "Ilishan-Remo": "Ogun", "Ago-Iwoye": "Ogun", "Ijebu-Ode": "Ogun", Akure: "Ondo", Owo: "Ondo", Osogbo: "Osun", "Ile-Ife": "Osun",
  Ede: "Osun", Ibadan: "Oyo", Ogbomoso: "Oyo", Jos: "Plateau", "Port Harcourt": "Rivers", "Port-Harcourt": "Rivers", Jalingo: "Taraba", Wukari: "Taraba",
  Damaturu: "Yobe", Gashua: "Yobe", Gusau: "Zamfara", Gwagwalada: "FCT", Kashere: "Gombe", Kabo: "Kano", Wudil: "Kano", Azare: "Bauchi", Misau: "Bauchi",
  Nguru: "Yobe", Akamkpa: "Cross River", Billiri: "Gombe", Ekiadolor: "Edo", Gindiri: "Plateau", Lanlate: "Oyo", Oju: "Benue", "Waka-Biu": "Borno", Biu: "Borno",
  Uburu: "Ebonyi", Tsafe: "Zamfara", "Oke Ila Orangun": "Osun", "Oke-Ila": "Osun" };
// Schools whose name gives no town we know.
const STATE_OF = { "A.D. Rufa'i College of Education, Legal and General Studies": "Bauchi", "Adamu Augie College of Education": "Kebbi",
  "Adamu Tafawa Balewa College of Education": "Bauchi", "Aminu Saleh College of Education": "Bauchi", "Augustine University": "Lagos",
  "Bilyaminu Othman College of Education": "Bauchi", "Isa Kaita College of Education": "Katsina", "Kashim Ibrahim College of Education": "Borno",
  "Michael Otedola College of Primary Education": "Lagos", "Micheal & Cecilia Ibru University": "Delta", "Mohammed Goni College of Legal and Islamic Studies": "Borno",
  "Moje College Of Education": "Kwara", "Nwafor Orizu College of Education": "Anambra", "Sa'adatu Rimi College of Education": "Kano",
  "Shehu Shagari College of Education": "Sokoto", "Southwestern University": "Ogun", "Tansian University": "Anambra", "Umar Suleiman College of Education": "Yobe",
  "Yusuf Bala Usman College of Legal and General Studies": "Kaduna" };
for (const r of [...wUni, ...wPoly, ...wCol]) if (r.city && r.state && !(r.city in TOWNS) && r.city.length > 2) TOWNS[r.city] = r.state;
function townState(text) {
  const parts = text.split(",").map((p) => p.trim().toLowerCase()).reverse();
  for (const part of parts) for (const [t, st] of Object.entries(TOWNS)) if (part === t.toLowerCase() || part.endsWith(" " + t.toLowerCase())) return st;
  return "";
}

// ---------- universities: NUC's lists, with Wikipedia's short name and state where it has them ----------
function nucRows(file, ownership) {
  const h = read("nuc/" + file);
  return [...h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1].replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;|&#039;|&#39;/g, "'").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim()))
    .filter((c) => /^\d+$/.test(c[0] || "") && c[1])
    .map((c) => {
      // NUC's pages have a few typos and old names in brackets: fix the first, keep the second as a search word.
      let name = c[1].replace(/\b(?:Unveristy|Univeristy|Univerisity|Univesity|Universty|university)\b/g, "University").replace(/\s*,\s*/g, ", ")
        .replace(/[.,\s]+$/, "").trim();
      name = NAME_FIX[name] || name;
      const was = name.match(/\s*\((?:formerly|former)[,:]?\s*([^)]+)\)/i);
      if (was) name = name.replace(was[0], "").replace(/\s+,/g, ",").trim();
      return { name, was: was ? was[1].trim() : "", web: c[3] || "", ownership };
    });
}
const NAME_FIX = { "Usumanu Danfodiyo University": "Usmanu Danfodiyo University, Sokoto",
  "Rev. Fr. Moses Orshio Adasu (Formerly, Benue State University), Makurdi": "Rev. Fr. Moses Orshio Adasu University (Formerly, Benue State University), Makurdi" };
// The state from a university's own name: "..., Enugu State", or a part that is a state's name, or a town we know.
function stateFromName(n) {
  const m = n.match(/\b([A-Z][a-z]+(?:[ -][A-Z][a-z]+)?)\s+State\b/i);
  if (m && stateOf(m[1])) return stateOf(m[1]);
  for (const part of n.split(",").map((p) => p.trim())) if (STATES.some((s) => s.toLowerCase() === part.toLowerCase()) || /^fct$|^abuja$/i.test(part)) return stateOf(part);
  const last = n.split(/[\s,]+/).pop();
  if (STATES.some((st) => st.toLowerCase() === last.toLowerCase()) || /^fct$/i.test(last)) return stateOf(last);
  return townState(n);
}
const nuc = [...nucRows("federal-univeristies.html", "federal"), ...nucRows("state-univerisity.html", "state"), ...nucRows("private-univeristies.html", "private")];
// "Federal University, Kashere, Gombe State" -> "Federal University, Kashere" (the state is kept separately).
const noState = (n) => n.replace(/,?\s*(?:[A-Z][a-z]+\s+)?(?:[A-Z][a-z]+\s+)?State$/i, (m) => (stateOf(m) || /federal capital/i.test(m) ? "" : m)).trim()
  .replace(/,\s*([A-Za-z ]+)$/, (m, part) => (STATES.some((st) => st.toLowerCase() === part.trim().toLowerCase()) ? "" : m));
const GENERIC = new Set(["federal", "state", "university", "of", "the", "technology", "science", "sciences", "and", "agriculture", "education", "health", "medical", "nigeria", "nigerian"]);
const distinctive = (n) => n.split(/[\s,]+/).some((w) => w && !GENERIC.has(w.toLowerCase()));
const wIdx = new Map();
for (const r of wUni) {
  for (const n of [r.name, r.target, r.formerly]) {
    if (!n) continue;
    wIdx.set(key(n), r);
    if (r.city) wIdx.set(key(n + " " + r.city), r); // "Igbinedion University" + "Okada"
    const b = n.split(",")[0];
    if (distinctive(b)) wIdx.set(key(b), r);
  }
}
function wikiFor(name) {
  const n = noState(name), b = n.split(",")[0];
  for (const k of [key(name), key(n), distinctive(b) ? key(b) : ""]) if (k && wIdx.has(k)) return wIdx.get(k);
  return null;
}
const shortFromWeb = (web) => { const m = web.match(/^https?:\/\/(?:www\.)?([a-z]+)\./i); return m && m[1].length >= 2 && m[1].length <= 6 ? m[1].toUpperCase() : ""; };
const goodAbbr = (a) => a && /[A-Z]{2,}/.test(a) && a.length <= 12;

const out = [];
const used = new Set();
for (const u of nuc) {
  const w = wikiFor(u.name);
  if (w) used.add(w);
  const n = noState(u.name);
  const base = n.split(",")[0].trim();
  const town = n.includes(",") ? n.split(",")[1].trim() : "";
  const ac = acronym(base);
  const fixed = SHORT[u.name] || SHORT[base] || (w && (SHORT[w.name] || SHORT[w.target]));
  const guess = (ac.length >= 2 ? ac : readable(base)) + (town ? " " + town : "");
  const short = fixed || (goodAbbr(w?.abbr) ? w.abbr : "") || shortFromWeb(u.web) || (guess.length <= 24 ? guess : ac);
  out.push({ slug: slug(u.name), name: u.name, short,
    aliases: [w?.name, w?.target, w?.formerly, u.was, base !== u.name ? base : "", w?.abbr, ac.length >= 3 ? ac : "", readable(base),
      ...(ALIASES[base] || (w && (ALIASES[w.name] || ALIASES[w.target])) || [])],
    kind: "university", ownership: u.ownership, state: w?.state || stateFromName(u.name) || STATE_OF[base] || "", city: w?.city || town,
    short_checked: !!(fixed || goodAbbr(w?.abbr)) });
}
const unmatched = wUni.filter((r) => !used.has(r));

// ---------- polytechnics and colleges: Wikipedia. A college that is now a university is already above. ----------
const have = new Set(out.flatMap((s) => [s.name, ...s.aliases].filter(Boolean).map(key)));
for (const r of [...wPoly, ...wCol]) {
  if (r.kind === "university" || [r.name, r.target].some((n) => n && have.has(key(n)))) continue;
  const ac = acronym(r.name), rd = readable(r.name);
  const fixed = SHORT[r.name] || SHORT[r.target];
  out.push({ slug: slug(r.name), name: r.name, short: fixed || (rd.length <= 24 ? rd : ac),
    aliases: [r.target, r.formerly, ac.length >= 3 ? ac : "", rd, ...(ALIASES[r.name] || ALIASES[r.target] || [])],
    kind: r.kind, ownership: r.ownership, state: r.state || townState(r.name) || townState(r.city) || STATE_OF[r.name] || "", city: r.city, short_checked: !!fixed });
  for (const n of [r.name, r.target]) if (n) have.add(key(n));
}
for (const s of out) s.aliases = [...new Set(s.aliases.filter((x) => x && x.length > 1 && x !== s.name && x !== s.short))];

// Slugs must be unique: add the state when two schools share a name.
const bySlug = new Map();
for (const s of out) { if (bySlug.has(s.slug)) s.slug = slug(`${s.name} ${s.state || s.city}`); bySlug.set(s.slug, s); }
out.sort((a, b) => a.name.localeCompare(b.name));

fs.writeFileSync(new URL("schools.json", DATA), JSON.stringify(out, null, 1));
const q = (s) => (s == null || s === "" ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const arr = (a) => (a.length ? `array[${a.map(q).join(",")}]` : "'{}'::text[]");
const sql = [
  "-- Generated by scripts/make-schools.mjs from NUC's university lists and Wikipedia's lists of polytechnics and colleges.",
  "-- Safe to run again: it updates schools by slug and never removes any. A short name someone has checked is kept.",
  "insert into public.schools (slug, name, short, aliases, kind, ownership, state, city, short_checked) values",
  out.map((s) => `(${q(s.slug)},${q(s.name)},${q(s.short)},${arr(s.aliases)},${q(s.kind)},${q(s.ownership)},${q(s.state)},${q(s.city)},${s.short_checked})`).join(",\n"),
  "on conflict (slug) do update set name = excluded.name, aliases = excluded.aliases, kind = excluded.kind, ownership = excluded.ownership,",
  "  state = excluded.state, city = excluded.city,",
  "  short = case when public.schools.short_checked and not excluded.short_checked then public.schools.short else excluded.short end,",
  "  short_checked = public.schools.short_checked or excluded.short_checked;",
].join("\n");
fs.mkdirSync(new URL("../supabase/seed/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("../supabase/seed/schools.sql", import.meta.url), sql + "\n");
const count = (k) => out.filter((s) => s.kind === k).length;
console.log(`Wikipedia universities not in NUC's lists (left out, ${unmatched.length}): ${unmatched.map((r) => r.name).join("; ")}`);
console.log(`${out.length} schools: ${count("university")} universities, ${count("polytechnic")} polytechnics, ${count("college")} colleges of education, ${count("nursing")} nursing`);
console.log(`no state: ${out.filter((s) => !s.state).length}`);
