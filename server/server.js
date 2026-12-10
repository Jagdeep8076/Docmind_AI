import express from "express"; import cors from "cors"; import multer from "multer";
import pdf from "pdf-parse/lib/pdf-parse.js"; import "dotenv/config";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express(); app.use(cors(), express.json());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10e6 } });
const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const embedder = ai.getGenerativeModel({ model: process.env.EMBED_MODEL || "gemini-embedding-001" });
const llm = ai.getGenerativeModel({ model: process.env.CHAT_MODEL || "gemini-2.5-flash" });
const store = []; // in-memory vector store: { doc, text, vec }

// 1) CHUNKING: overlap rakhte hain taaki context beech mein na kate
const chunk = (t, size = 800, overlap = 150) => {
  const out = []; for (let i = 0; i < t.length; i += size - overlap) out.push(t.slice(i, i + size)); return out;
};
const embed = async (texts) => {
  const vecs = [];
  for (let i = 0; i < texts.length; i += 100) {
    const r = await embedder.batchEmbedContents({ requests: texts.slice(i, i + 100).map(t => ({ content: { role: "user", parts: [{ text: t }] } })) });
    vecs.push(...r.embeddings.map(e => e.values));
  } return vecs;
};
// 2) SIMILARITY: cosine similarity se sabse paas wale chunks
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / Math.sqrt(x * y); };

app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    const f = req.file; if (!f) return res.status(400).json({ error: "File nahi mili" });
    const text = f.originalname.toLowerCase().endsWith(".pdf") ? (await pdf(f.buffer)).text : f.buffer.toString("utf8");
    const parts = chunk(text.replace(/\s+/g, " ").trim()); if (!parts.length) return res.status(400).json({ error: "File khaali hai" });
    const vecs = await embed(parts);
    parts.forEach((t, i) => store.push({ doc: f.originalname, text: t, vec: vecs[i] }));
    res.json({ name: f.originalname, chunks: parts.length });
  } catch (e) { res.status(500).json({ error: "Upload fail: " + e.message }); }
});
app.get("/api/docs", (_, res) => { const m = {}; store.forEach(s => m[s.doc] = (m[s.doc] || 0) + 1); res.json(Object.entries(m).map(([name, chunks]) => ({ name, chunks }))); });

// 3) CHAT: retrieve -> prompt -> stream (SSE)
app.post("/api/chat", async (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  try {
    if (!store.length) { send({ error: "Pehle koi document upload karo." }); return res.end(); }
    const [qv] = await embed([req.body.question]);
    const top = store.map(s => ({ ...s, score: cos(qv, s.vec) })).sort((a, b) => b.score - a.score).slice(0, 4);
    if (top[0].score < 0.45) { send({ error: "Ye jawab aapke documents mein nahi mila." }); return res.end(); } // hallucination guard
    send({ sources: top.map(t => ({ doc: t.doc, score: +t.score.toFixed(2), text: t.text.slice(0, 160) })) });
    const ctx = top.map((t, i) => `[${i + 1}] (${t.doc}) ${t.text}`).join("\n\n");
    const prompt = `Sirf neeche diye context se jawab do. Jawab mein [1], [2] jaise citations lagao. Agar context mein jawab na ho to kaho "nahi mila".\n\nContext:\n${ctx}\n\nSawal: ${req.body.question}`;
    const stream = await llm.generateContentStream(prompt);
    for await (const c of stream.stream) send({ t: c.text() });
  } catch (e) { send({ error: "Error: " + e.message }); }
  res.write("data: {}\n\n"); res.end();
});
app.listen(5000, () => console.log("DocMind server: http://localhost:5000"));
