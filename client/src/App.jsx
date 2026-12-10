import { useState, useRef, useEffect } from "react";
const TIPS = ["Is document ka summary do", "Mukhya points kya hain?", "Koi important date ya number batao"];

export default function App() {
  const [docs, setDocs] = useState([]); const [msgs, setMsgs] = useState([]);
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false); const [up, setUp] = useState(false);
  const end = useRef();
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);
  useEffect(() => { fetch("/api/docs").then(r => r.json()).then(setDocs).catch(() => {}); }, []);

  async function upload(files) {
    for (const f of files) {
      setUp(true); const fd = new FormData(); fd.append("file", f);
      try { const r = await fetch("/api/upload", { method: "POST", body: fd }); const d = await r.json(); if (!r.ok) throw new Error(d.error); setDocs(x => [...x, d]); }
      catch (e) { alert(e.message); } setUp(false);
    }
  }
  async function ask(text = q) {
    if (!text.trim() || busy) return; setQ(""); setBusy(true);
    setMsgs(m => [...m, { role: "user", text }, { role: "ai", text: "", sources: [] }]);
    const patch = fn => setMsgs(m => { const c = [...m]; c[c.length - 1] = fn(c[c.length - 1]); return c; });
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }) });
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const parts = buf.split("\n\n"); buf = parts.pop();
        for (const p of parts) { if (!p.startsWith("data: ")) continue; const d = JSON.parse(p.slice(6));
          if (d.sources) patch(x => ({ ...x, sources: d.sources }));
          if (d.t) patch(x => ({ ...x, text: x.text + d.t }));
          if (d.error) patch(x => ({ ...x, text: d.error })); }
      }
    } catch { patch(x => ({ ...x, text: "Server se connect nahi ho paya." })); }
    setBusy(false);
  }
  return (<div className="app">
    <div className="aurora"><i /><i /><i /></div>
    <aside className="glass side">
      <h1><span className="logo">◈</span> DocMind <b>AI</b></h1>
      <p className="muted">Apne documents se baat karo. Har jawab ke saath source.</p>
      <label className={"drop" + (drag ? " on" : "") + (up ? " busy" : "")}
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}>
        <input type="file" hidden multiple accept=".pdf,.txt,.md" onChange={e => upload([...e.target.files])} />
        <span className="ring" /> {up ? "Embedding ho rahi hai…" : "PDF / TXT yahan drop karo"}
      </label>
      <div className="docs">{docs.map((d, i) => <div key={i} className="doc" style={{ animationDelay: i * 60 + "ms" }}>📄 <span>{d.name}</span><em>{d.chunks} chunks</em></div>)}</div>
    </aside>
    <main className="glass chat">
      <div className="feed">
        {!msgs.length && <div className="hero"><h2>Kya jaanna hai?</h2><div className="tips">{TIPS.map(t => <button key={t} onClick={() => ask(t)}>{t}</button>)}</div></div>}
        {msgs.map((m, i) => <div key={i} className={"msg " + m.role}>
          <div className="bubble">{m.text || <span className="dots"><i /><i /><i /></span>}{busy && i === msgs.length - 1 && m.text && <span className="cur" />}</div>
          {m.sources?.length > 0 && <div className="srcs">{m.sources.map((s, j) => <span key={j} className="chip" title={s.text}>[{j + 1}] {s.doc} · {s.score}</span>)}</div>}
        </div>)}
        <div ref={end} />
      </div>
      <div className="bar"><input value={q} placeholder="Apna sawal likho…" onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === "Enter" && ask()} /><button onClick={() => ask()} disabled={busy}>➤</button></div>
    </main>
  </div>);
}
