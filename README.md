# DocMind AI – RAG Document Chat (React + Express + Gemini)
Documents upload karo, unse sawal pucho. Jawab streaming mein aata hai, source citations ke saath.

## Run
```
cd server && npm i && cp .env.example .env   # .env mein GEMINI_API_KEY daalo (aistudio.google.com/apikey)
npm start
cd ../client && npm i && npm run dev          # http://localhost:5173
```
## Kaise kaam karta hai (interview ke liye)
1. **Upload** -> text nikalo (pdf-parse) -> 800 char ke chunks (150 overlap).
2. **Embeddings** -> har chunk ka Gemini embedding vector -> memory store.
3. **Question** -> embed -> cosine similarity -> top 4 chunks.
4. **Guard** -> best score < 0.45 ho to "nahi mila" (hallucination rokta hai).
5. **Generate** -> sirf context se jawab, [1][2] citations, SSE se token-by-token stream.

## Resume bullets
- Built a RAG document Q&A app (React, Express, Gemini) with chunking, embeddings, cosine-similarity retrieval and source-cited streaming answers.
- Added a similarity-threshold guardrail to reduce hallucinations and SSE streaming for real-time responses.

## Next steps (project aur strong banane ke liye)
MongoDB Atlas Vector Search (persistent store) · 25 test sawal ka eval set + accuracy number · hybrid search + reranking · JWT login · Vercel/Render deploy · demo video.
