# DocMind AI – RAG Document Chat (React + Express + Gemini)

Upload documents and ask questions about their content. Get real-time streaming answers with source citations.

## How to Run

```bash
cd server
npm install
cp .env.example .env
```

Add your Gemini API key to the `.env` file. You can get your API key from [Google AI Studio](https://aistudio.google.com/apikey).

Start the backend:

```bash
npm start
```

Open a new terminal and start the frontend:

```bash
cd client
npm install
npm run dev
```

Open the application at: `http://localhost:5173`

## How It Works (For Interviews)

1. **Document Upload** → Extract text from PDF/TXT files using `pdf-parse` and split it into 800-character chunks with a 150-character overlap.
2. **Embeddings** → Generate Gemini embedding vectors for each chunk and store them in memory.
3. **Question Processing** → Convert the user's question into an embedding and use cosine similarity to retrieve the top 4 relevant chunks.
4. **Similarity Guardrail** → If the best similarity score is below 0.45, return a "not found" response to reduce hallucinations.
5. **Answer Generation** → Generate answers using the retrieved context, include source citations like [1] and [2], and stream responses token by token using Server-Sent Events (SSE).

## Resume Highlights

- Built a Retrieval-Augmented Generation (RAG) document Q&A application using React, Express, and Google Gemini, featuring document chunking, embeddings, cosine similarity-based retrieval, and source-cited streaming responses.
- Implemented a similarity-threshold guardrail to reduce hallucinations and integrated Server-Sent Events (SSE) for real-time response streaming.

## Future Improvements

- Integrate MongoDB Atlas Vector Search for persistent document storage.
- Create an evaluation dataset of 25 test questions and measure answer accuracy.
- Implement hybrid search and reranking for improved retrieval quality.
- Add JWT-based user authentication.
- Deploy the application using Vercel and Render.
- Create a project demo video.
