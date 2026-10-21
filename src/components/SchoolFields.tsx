"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "@/components/Icon";
import { BottomSheet } from "@/components/Sheet";
import { KIND, STATES, loadDepartments, loadSchools, requestError, searchSchools, type Department, type School } from "@/lib/schools";

export type PickedSchool = { id: string; short: string; name: string };
export type PickedDept = { id: string; name: string };

const KIND_ICON: Record<string, [string, string]> = {
  university: ["grad", "var(--sky)"], polytechnic: ["gear", "var(--gold-d)"], college: ["book", "var(--grape)"], nursing: ["heart", "var(--tail)"], other: ["home", "var(--p)"],
};

// "School" and "Department" on onboarding and Edit profile. Each opens a searchable list. Picking a school opens
// its departments straight away. Students who can't find theirs can add it (an admin checks it later).
export function SchoolFields({ school, dept, onSchool, onDept, openFirst }: {
  school: PickedSchool | null; dept: PickedDept | null;
  onSchool: (s: PickedSchool) => void; onDept: (d: PickedDept) => void; openFirst?: boolean;
}) {
  const [open, setOpen] = useState<"school" | "dept" | null>(null);
  useEffect(() => { if (openFirst) setOpen(school ? "dept" : "school"); }, [openFirst]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>School</p>
        <button type="button" className="inp pickbtn" onClick={() => setOpen("school")} aria-haspopup="dialog">
          {school ? <><span className="tag s" style={{ flex: "none" }}>{school.short}</span><span className="pick-t">{school.name}</span></>
            : <span className="pick-t fa">Find your school</span>}
          <Icon name="chevd" size={18} sw={2.6} className="fa" />
        </button>
      </div>
      <div>
        <p className="xs mu b8" style={{ marginBottom: 6 }}>Department</p>
        <button type="button" className="inp pickbtn" disabled={!school} onClick={() => setOpen("dept")} aria-haspopup="dialog">
          <span className={`pick-t${dept ? "" : " fa"}`}>{dept ? dept.name : school ? "Pick your department" : "Pick your school first"}</span>
          <Icon name="chevd" size={18} sw={2.6} className="fa" />
        </button>
      </div>
      <SchoolSheet open={open === "school"} onClose={() => setOpen(null)} onPick={(s) => { onSchool({ id: s.id, short: s.short, name: s.name }); setOpen("dept"); }} />
      {school && <DeptSheet open={open === "dept"} school={school} onClose={() => setOpen(null)} onPick={(d) => { onDept({ id: d.id, name: d.name }); setOpen(null); }} />}
    </>
  );
}

const SHEET: React.CSSProperties = { height: "min(88dvh, 700px)", display: "flex", flexDirection: "column", overflow: "hidden", paddingBottom: 0 };

function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
      <p className="h2">{title}</p>
      <button type="button" className="fa" style={{ padding: 4 }} onClick={onClose} aria-label="Close"><Icon name="close" size={24} sw={3} /></button>
    </div>
  );
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative" style={{ flex: "none" }}>
      <Icon name="search" size={18} className="fa" style={{ position: "absolute", left: 14, top: 17 }} />
      <input className="inp" style={{ paddingLeft: 40 }} autoFocus placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
    </div>
  );
}

export function SchoolSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (s: School) => void }) {
  const sb = createClient();
  const [list, setList] = useState<School[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(60);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!open || list) return;
    loadSchools(sb).then(setList).catch(() => setErr("Couldn't load the list of schools. Check your connection and try again."));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = useMemo(() => (list ? searchSchools(list, q) : []), [list, q]);

  // The request returns the school itself (maybe a classmate asked for it first), so it can be picked at once.
  async function added(s: School) {
    loadSchools(sb, true).then(setList).catch(() => {});
    setAsking(false);
    onPick(s);
  }

  return (
    <BottomSheet open={open} onClose={onClose} style={SHEET}>
      <SheetHead title={asking ? "Add your school" : "Your school"} onClose={onClose} />
      {asking ? <AskSchool initial={q} onBack={() => setAsking(false)} onAdded={added} /> : <>
        <Search value={q} onChange={(v) => { setQ(v); setLimit(60); }} placeholder="Name, short name or town" />
        <div className="pick-list">
          {!list && !err && [0, 1, 2, 3, 4].map((i) => <div key={i} className="shim" style={{ height: 52, borderRadius: 14, margin: "8px 0" }} />)}
          {err && <p className="sm b8" style={{ color: "var(--tail)", padding: "16px 0" }}>{err}</p>}
          {list && !q && <p className="xs mu b8" style={{ padding: "10px 0 2px" }}>All {list.length} schools, A to Z. Type to find yours faster, e.g. ATBU, UNILAG or Bauchi.</p>}
          {res.slice(0, limit).map((s) => {
            const [ic, col] = KIND_ICON[s.kind] || KIND_ICON.other;
            return (
              <button key={s.id} type="button" className="pick-row" onClick={() => onPick(s)}>
                <span className="ico-t" style={{ width: 36, height: 36, borderRadius: 11, background: col, color: "var(--onc)" }}><Icon name={ic} size={18} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="b8 fx" style={{ display: "block", fontSize: 14.5, lineHeight: 1.25 }}>{s.name}</span>
                  <span className="xs mu b7">{KIND[s.kind] || "School"}{s.state ? ` · ${s.state === "FCT" ? "Abuja (FCT)" : s.state + " State"}` : ""}</span>
                  {s.status === "pending" && <span className="tag y" style={{ marginLeft: 6, height: 19, fontSize: 10.5 }}>Waiting for a check</span>}
                </span>
                <span className="tag s" style={{ flex: "none", maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis" }}>{s.short}</span>
              </button>
            );
          })}
          {res.length > limit && <button type="button" className="chip" style={{ margin: "12px auto 0", display: "flex" }} onClick={() => setLimit((l) => l + 120)}>Show more</button>}
          {list && q && !res.length && <p className="sm mu b7" style={{ padding: "18px 0 4px", textAlign: "center" }}>No school matches &ldquo;{q}&rdquo; yet.</p>}
          {list && (
            <button type="button" className="pick-ask" onClick={() => setAsking(true)}>
              <Icon name="plus" size={18} sw={3} /><span>Can&apos;t find your school? <b>Add it</b></span>
            </button>
          )}
        </div>
      </>}
    </BottomSheet>
  );
}

function AskSchool({ initial, onBack, onAdded }: { initial: string; onBack: () => void; onAdded: (s: School) => void }) {
  const sb = createClient();
  const [f, setF] = useState({ name: initial.trim().length > 5 ? initial.trim() : "", short: "", kind: "university", state: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    // No short name given: use the initials ("Federal University of Kashere" -> "FUK").
    const initials = f.name.replace(/\([^)]*\)/g, " ").split(/[\s,-]+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(of|and|the|for|in|at)$/i.test(w))
      .map((w) => w[0].toUpperCase()).join("");
    const short = f.short.trim() || (initials.length >= 2 ? initials : f.name.trim().split(" ")[0]);
    const { data, error } = await sb.rpc("request_school", { p_name: f.name, p_short: short, p_kind: f.kind, p_state: f.state || null, p_city: null })
      .then((r) => r, () => ({ data: null, error: { message: "network" } }));
    setBusy(false);
    if (error || !data) { setErr(requestError(error?.message || "")); return; }
    onAdded({ aliases: [], ...(data as Omit<School, "aliases">) } as School);
  }
  return (
    <form onSubmit={send} className="pick-list flex flex-col gap-3" style={{ paddingTop: 2 }}>
      <p className="sm mu b7">We&apos;ll add it to the list for everyone after a quick check. You can use it straight away.</p>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Full name</p>
        <input className="inp" required minLength={5} maxLength={120} placeholder="e.g. Federal University of Kashere" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Short name (if it has one)</p>
        <input className="inp" maxLength={24} placeholder="e.g. FUK" value={f.short} onChange={(e) => setF({ ...f, short: e.target.value })} /></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>Type</p>
        <select className="inp" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      <label><p className="xs mu b8" style={{ marginBottom: 6 }}>State</p>
        <select className="inp" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
          <option value="">Choose a state</option>
          {STATES.map((s) => <option key={s} value={s}>{s === "FCT" ? "Abuja (FCT)" : s}</option>)}
        </select></label>
      {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
      <button className="btn" disabled={busy || f.name.trim().length < 5}>{busy ? "Adding..." : "Add my school"}</button>
      <button type="button" className="btn sec" onClick={onBack}>Back to the list</button>
      <div style={{ height: 16 }} />
    </form>
  );
}

function DeptSheet({ open, school, onClose, onPick }: { open: boolean; school: PickedSchool; onClose: () => void; onPick: (d: Department) => void }) {
  const sb = createClient();
  const [data, setData] = useState<{ id: string; list: Department[]; own: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open || data?.id === school.id) return;
    setData(null);
    loadDepartments(sb, school.id).then((r) => setData({ id: school.id, ...r })).catch(() => setErr("Couldn't load the departments. Check your connection."));
  }, [open, school.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const needle = q.trim().toLowerCase();
  const shown = (data?.list ?? []).filter((d) => !needle || d.name.toLowerCase().includes(needle) || (d.faculty || "").toLowerCase().includes(needle));
  // A school's own list is grouped by faculty; the common list (and search results) is one A to Z list.
  const byFaculty = !!data?.own && !needle;
  const groups: [string, Department[]][] = [];
  for (const d of byFaculty ? [...shown].sort((a, b) => (a.faculty || "~").localeCompare(b.faculty || "~") || a.name.localeCompare(b.name)) : shown) {
    const g = byFaculty ? d.faculty || "Other" : "";
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(d); else groups.push([g, [d]]);
  }

  async function add() {
    setBusy(true); setErr("");
    const { data, error } = await sb.rpc("request_department", { p_school: school.id, p_name: q.trim() })
      .then((r) => r, () => ({ data: null, error: { message: "network" } }));
    setBusy(false);
    if (error || !data) { setErr(requestError(error?.message || "")); return; }
    // The department itself comes back (it may already exist, or a classmate may have asked for it first).
    onPick(data as Department);
    setData(null); setAdding(false); setQ("");
  }

  return (
    <BottomSheet open={open} onClose={onClose} style={SHEET}>
      <SheetHead title={`Department at ${school.short}`} onClose={onClose} />
      <Search value={q} onChange={(v) => { setQ(v); setErr(""); }} placeholder="Search departments" />
      <div className="pick-list">
        {!data && !err && [0, 1, 2, 3].map((i) => <div key={i} className="shim" style={{ height: 44, borderRadius: 14, margin: "8px 0" }} />)}
        {!data && err && <p className="sm b8" style={{ color: "var(--tail)", padding: "16px 0" }}>{err}</p>}
        {groups.map(([g, ds]) => (
          <div key={g || "all"}>
            {g && <p className="xs b9" style={{ color: "var(--muted)", letterSpacing: ".06em", textTransform: "uppercase", padding: "14px 0 4px" }}>{g}</p>}
            {ds.map((d) => (
              <button key={d.id} type="button" className="pick-row" style={{ minHeight: 50 }} onClick={() => onPick(d)}>
                <span className="b8 fx" style={{ flex: 1, fontSize: 15 }}>{d.name}</span>
                {d.status === "pending" && <span className="tag y" style={{ height: 19, fontSize: 10.5 }}>Waiting for a check</span>}
              </button>
            ))}
          </div>
        ))}
        {data && needle && !shown.length && <p className="sm mu b7" style={{ padding: "18px 0 4px", textAlign: "center" }}>No department matches &ldquo;{q}&rdquo;.</p>}
        {data && (adding || (needle && !shown.length) ? (
          <div className="card flat flex flex-col gap-2" style={{ padding: 12, margin: "12px 0" }}>
            <p className="sm b8">Add &ldquo;{q.trim() || "your department"}&rdquo; to {school.short}?</p>
            <p className="xs mu b7">You can use it now. We check new departments before others see them.</p>
            {!q.trim() && <p className="xs mu b7">Type its name in the search box above first.</p>}
            {err && <p className="xs b8" style={{ color: "var(--tail)" }}>{err}</p>}
            <button type="button" className="btn sm2" disabled={busy || q.trim().length < 3} onClick={add}>{busy ? "Adding..." : "Add my department"}</button>
          </div>
        ) : (
          <button type="button" className="pick-ask" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} sw={3} /><span>Can&apos;t find your department? <b>Add it</b></span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}
