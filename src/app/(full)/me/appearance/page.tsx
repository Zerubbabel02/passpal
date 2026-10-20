"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { applyTheme, applyComfort } from "@/components/ThemeSync";
import { Icon } from "@/components/Icon";
import { PageHead } from "@/components/Sheet";

const ACCENTS: [string, string, string][] = [["green", "Kiki Green", "#0F9E54"], ["ocean", "Ocean", "#1E8EF0"], ["sunset", "Sunset", "#D4600A"], ["grape", "Grape", "#8B5CF6"], ["rose", "Rose", "#EC4880"]];

// Appearance (blueprint p.22): Light, Dark or Auto, five accents with a live preview, and comfort options.
export default function Appearance() {
  const sb = createClient();
  const router = useRouter();
  const [uid, setUid] = useState("");
  const [theme, setTheme] = useState("auto");
  const [accent, setAccent] = useState("green");
  const [motion, setMotion] = useState(false);
  const [big, setBig] = useState(false);

  useEffect(() => {
    try { setTheme(localStorage.getItem("pp-theme") || "auto"); setAccent(localStorage.getItem("pp-accent") || "green"); setMotion(!!localStorage.getItem("pp-motion")); setBig(!!localStorage.getItem("pp-text")); } catch {}
    sb.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      setUid(user.id);
      const { data } = await sb.from("profiles").select("theme,accent").eq("id", user.id).maybeSingle();
      if (data?.theme) setTheme(data.theme);
      if (data?.accent) setAccent(data.accent);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(t: string, a: string) {
    setTheme(t); setAccent(a);
    applyTheme(t, a, true);
    // Save, then drop the app's saved copies of pages so every page shows the new colours.
    if (uid) sb.from("profiles").update({ theme: t, accent: a }).eq("id", uid).then(() => router.refresh());
  }
  const comfort = (m: boolean, b: boolean) => { setMotion(m); setBig(b); applyComfort(m, b); };

  const Mini = ({ dark, half }: { dark?: boolean; half?: boolean }) => (
    <div style={{ height: 64, borderRadius: 12, overflow: "hidden", position: "relative", background: dark ? "#0D151B" : "#F2F5F8", border: "2px solid var(--cb)" }}>
      {half && <div style={{ position: "absolute", inset: 0, background: "#0D151B", clipPath: "polygon(60% 0, 100% 0, 100% 100%, 40% 100%)" }} />}
      <div style={{ position: "absolute", left: 8, right: 8, top: 8, height: 10, borderRadius: 5, background: dark ? "#16232C" : "#fff" }} />
      <div style={{ position: "absolute", left: 8, right: 22, top: 24, height: 14, borderRadius: 5, background: dark ? "#16232C" : "#fff" }} />
      <div style={{ position: "absolute", left: 8, width: 30, bottom: 8, height: 7, borderRadius: 4, background: ACCENTS.find((x) => x[0] === accent)?.[2] }} />
    </div>
  );

  return (
    <main className="pgf flex flex-col gap-4">
      <PageHead title="Appearance" back="/me/settings" />
      <div>
        <p className="h3" style={{ marginBottom: 10 }}>Theme</p>
        <div className="grid grid-cols-3 gap-3">
          {(["light", "dark", "auto"] as const).map((t) => (
            <button key={t} className="card" style={{ padding: 8, borderColor: theme === t ? "var(--p)" : undefined }} onClick={() => choose(t, accent)} aria-pressed={theme === t}>
              <Mini dark={t === "dark"} half={t === "auto"} />
              <p className="sm b9 flex items-center justify-center gap-1" style={{ marginTop: 6, color: theme === t ? "var(--p)" : "var(--muted)" }}>
                {t[0].toUpperCase() + t.slice(1)}{theme === t && <Icon name="check" size={14} sw={3.2} />}
              </p>
            </button>
          ))}
        </div>
        <p className="xs mu" style={{ marginTop: 8 }}>Auto follows your phone and switches at sunset without a restart.</p>
      </div>
      <div>
        <p className="h3" style={{ marginBottom: 10 }}>Accent colour</p>
        <div className="flex justify-between">
          {ACCENTS.map(([k, l, c]) => (
            <button key={k} className="flex flex-col items-center gap-1" onClick={() => choose(theme, k)} aria-pressed={accent === k}>
              <span className="av" style={{ width: 46, height: 46, background: c, color: "#fff", boxShadow: accent === k ? `0 0 0 3px var(--bg), 0 0 0 6px ${c}` : "inset 0 -4px 0 rgba(0,0,0,.15)" }}>
                {accent === k && <Icon name="check" size={22} sw={3.2} />}
              </span>
              <span className="xs b8 mu" style={{ fontSize: 11 }}>{l}</span>
            </button>
          ))}
        </div>
        <p className="xs mu" style={{ marginTop: 8 }}>Gold always means streaks and red always means mistakes, whatever colour you pick.</p>
      </div>
      <div className="card" style={{ padding: 14 }}>
        <p className="xs mu b8">Preview</p>
        <div className="flex items-center gap-3" style={{ marginTop: 10 }}>
          <div className="bar" style={{ flex: 1 }}><i style={{ width: "62%" }} /></div>
          <button className="btn sm2" style={{ width: 120, marginBottom: 4 }}>Continue</button>
        </div>
        <div className="flex gap-2" style={{ marginTop: 8 }}><span className="chip on">CS 324</span><span className="chip">CS 325</span><span className="tag g">Verified</span></div>
      </div>
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <button className="lrow" onClick={() => comfort(!motion, big)}><span className="b8" style={{ flex: 1 }}>Reduce motion</span><span className={`tog${motion ? " on" : ""}`} /></button>
        <div className="sep" style={{ marginLeft: 14 }} />
        <button className="lrow" onClick={() => comfort(motion, !big)}><span className="b8" style={{ flex: 1 }}>Larger text</span><span className={`tog${big ? " on" : ""}`} /></button>
      </div>
      <p className="xs fa">Comfort options are saved on this phone.</p>
    </main>
  );
}
