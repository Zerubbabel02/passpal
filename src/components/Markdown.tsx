import { Fragment, type ReactNode } from "react";

// A tiny, safe Markdown renderer for Kiki's replies: paragraphs, headings, lists, **bold**, *italic*,
// `code` and fenced code blocks (used for small diagrams). It never injects raw HTML.
function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export default function Markdown({ text }: { text: string }) {
  const parts = text.split(/```[a-zA-Z]*\n?/);
  const blocks: ReactNode[] = [];
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      blocks.push(<pre key={`c${pi}`}><code>{part.replace(/\n$/, "")}</code></pre>);
      return;
    }
    const lines = part.split("\n");
    let list: { ordered: boolean; start: number; sub: boolean; items: string[] } | null = null;
    let para: string[] = [];
    const flushPara = () => {
      if (para.length) blocks.push(<p key={`p${pi}-${blocks.length}`}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l, `p${pi}-${blocks.length}-${i}`)}</Fragment>)}</p>);
      para = [];
    };
    const flushList = () => {
      if (!list) return;
      const items = list.items.map((it, i) => <li key={i}>{inline(it, `l${pi}-${blocks.length}-${i}`)}</li>);
      blocks.push(list.ordered ? <ol key={`o${pi}-${blocks.length}`} start={list.start}>{items}</ol> : <ul key={`u${pi}-${blocks.length}`} className={list.sub ? "sub" : undefined}>{items}</ul>);
      list = null;
    };
    for (const raw of lines) {
      const line = raw.trimEnd();
      const ul = line.match(/^\s*[-*•]\s+(.*)$/);
      const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
      const h = line.match(/^#{1,6}\s+(.*)$/);
      if (!line.trim()) { flushPara(); flushList(); continue; }
      if (h) { flushPara(); flushList(); blocks.push(<h4 key={`h${pi}-${blocks.length}`}>{inline(h[1], `h${pi}`)}</h4>); continue; }
      if (ul || ol) {
        flushPara();
        // A list broken up by a gap or by smaller points carries on from its own number (start), not from 1 again.
        const ordered = !!ol, sub = !ordered && /^\s{2,}/.test(line);
        if (list && (list.ordered !== ordered || list.sub !== sub)) flushList();
        if (!list) list = { ordered, sub, start: ol ? Number(ol[1]) : 1, items: [] };
        list.items.push(ol ? ol[2] : ul![1]);
        continue;
      }
      flushList();
      para.push(line);
    }
    flushPara();
    flushList();
  });
  return <div className="md">{blocks}</div>;
}
