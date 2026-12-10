import express from "express";
import cors from "cors";
import multer from "multer";
import pdf from "pdf-parse/lib/pdf-parse.js";
import "dotenv/config";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express();

app.use(cors());
app.use(express.json());

// ==========================================
// CONFIGURATION
// ==========================================

const PORT = 5000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowed = [".pdf", ".txt"];
    const ext = file.originalname.toLowerCase().slice(file.originalname.lastIndexOf("."));

    if (!allowed.includes(ext)) {
      return cb(new Error("Only PDF and TXT files are allowed."));
    }

    cb(null, true);
  }
});

// ==========================================
// GEMINI CONFIGURATION
// ==========================================

if (!process.env.GEMINI_API_KEY) {
  console.error("ERROR: GEMINI_API_KEY is missing in .env file");
}

const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const embedder = ai.getGenerativeModel({
  model: process.env.EMBED_MODEL || "gemini-embedding-001"
});

const llm = ai.getGenerativeModel({
  model: process.env.CHAT_MODEL || "gemini-2.5-flash"
});

// In-memory vector store
const store = [];

// ==========================================
// TEXT CHUNKING
// ==========================================

const chunk = (text, size = 800, overlap = 150) => {
  const result = [];

  for (let i = 0; i < text.length; i += size - overlap) {
    const part = text.slice(i, i + size).trim();

    if (part) {
      result.push(part);
    }
  }

  return result;
};

// ==========================================
// GENERATE EMBEDDINGS
// ==========================================

const embed = async (texts) => {
  const vectors = [];

  try {
    for (let i = 0; i < texts.length; i += 100) {
      const batch = texts.slice(i, i + 100);

      const response = await embedder.batchEmbedContents({
        requests: batch.map((text) => ({
          content: {
            role: "user",
            parts: [{ text }]
          }
        }))
      });

      if (!response.embeddings || response.embeddings.length !== batch.length) {
        throw new Error("Invalid embedding response from Gemini API.");
      }

      vectors.push(
        ...response.embeddings.map((item) => item.values)
      );
    }

    return vectors;

  } catch (error) {
    console.error("EMBEDDING ERROR:", error.message);

    throw new Error(
      `Gemini Embedding Failed: ${error.message}`
    );
  }
};

// ==========================================
// COSINE SIMILARITY
// ==========================================

const cosineSimilarity = (a, b) => {
  if (!a || !b || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] ** 2;
    normB += b[i] ** 2;
  }

  const denominator = Math.sqrt(normA * normB);

  return denominator === 0 ? 0 : dot / denominator;
};

// ==========================================
// UPLOAD DOCUMENT API
// ==========================================

app.post("/api/upload", (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {

    if (uploadError) {
      console.error("FILE UPLOAD ERROR:", uploadError.message);

      return res.status(400).json({
        error: uploadError.message
      });
    }

    try {
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          error: "No file uploaded."
        });
      }

      console.log("Uploading document:", file.originalname);

      let extractedText = "";

      // PDF TEXT EXTRACTION
      if (file.originalname.toLowerCase().endsWith(".pdf")) {

        try {
          const parsed = await pdf(file.buffer);
          extractedText = parsed.text;

        } catch (error) {
          console.error("PDF PARSING ERROR:", error);

          return res.status(400).json({
            error: "Unable to read PDF file: " + error.message
          });
        }

      } else {
        extractedText = file.buffer.toString("utf8");
      }

      extractedText = extractedText.replace(/\s+/g, " ").trim();

      if (!extractedText) {
        return res.status(400).json({
          error: "The uploaded document contains no readable text."
        });
      }

      // CHUNKING
      const parts = chunk(extractedText);

      if (!parts.length) {
        return res.status(400).json({
          error: "No text chunks generated."
        });
      }

      console.log("Generated chunks:", parts.length);

      // EMBEDDINGS
      console.log("Generating Gemini embeddings...");

      const vectors = await embed(parts);

      if (vectors.length !== parts.length) {
        throw new Error("Embedding count does not match chunk count.");
      }

      // STORE DOCUMENT
      parts.forEach((text, index) => {
        store.push({
          doc: file.originalname,
          text,
          vec: vectors[index]
        });
      });

      console.log("Document uploaded successfully:", file.originalname);

      return res.json({
        success: true,
        name: file.originalname,
        chunks: parts.length,
        message: "Document uploaded successfully."
      });

    } catch (error) {

      console.error("UPLOAD ERROR:", error);

      return res.status(500).json({
        error: "Upload failed: " + error.message
      });
    }
  });
});

// ==========================================
// GET UPLOADED DOCUMENTS
// ==========================================

app.get("/api/docs", (req, res) => {

  const documents = {};

  store.forEach((item) => {
    documents[item.doc] = (documents[item.doc] || 0) + 1;
  });

  const result = Object.entries(documents).map(([name, chunks]) => ({
    name,
    chunks
  }));

  res.json(result);
});

// ==========================================
// CHAT API WITH RAG + SSE STREAMING
// ==========================================

app.post("/api/chat", async (req, res) => {

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive"
  });

  const send = (data) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {

    const question = req.body?.question;

    if (!question || !question.trim()) {
      send({ error: "Please enter a question." });
      return res.end();
    }

    if (!store.length) {
      send({
        error: "Please upload a document first."
      });

      return res.end();
    }

    // QUERY EMBEDDING
    console.log("Generating question embedding...");

    const [queryVector] = await embed([question]);

    // RETRIEVAL
    const topResults = store
      .map((item) => ({
        ...item,
        score: cosineSimilarity(queryVector, item.vec)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    if (!topResults.length || topResults[0].score < 0.45) {

      send({
        error: "The answer was not found in your uploaded documents."
      });

      return res.end();
    }

    // SOURCE REFERENCES
    send({
      sources: topResults.map((item) => ({
        doc: item.doc,
        score: Number(item.score.toFixed(2)),
        text: item.text.slice(0, 160)
      }))
    });

    // CONTEXT
    const context = topResults
      .map((item, index) => `[${index + 1}] (${item.doc}) ${item.text}`)
      .join("\n\n");

    const prompt = `
You are DocMind AI, a document question-answering assistant.

Answer the user's question ONLY using the provided document context.

Rules:
1. Do not use external knowledge.
2. Do not invent information.
3. Include citations such as [1], [2].
4. If the answer is unavailable in the context, clearly say so.

Document Context:
${context}

User Question:
${question}
`;

    // GEMINI STREAMING
    const result = await llm.generateContentStream(prompt);

    for await (const response of result.stream) {

      if (res.writableEnded) break;

      const text = response.text();

      if (text) {
        send({ t: text });
      }
    }

  } catch (error) {

    console.error("CHAT ERROR:", error);

    send({
      error: "Chat failed: " + error.message
    });
  }

  if (!res.writableEnded) {
    send({});
    res.end();
  }
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {

  console.error("SERVER ERROR:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(500).json({
    error: error.message || "Internal Server Error"
  });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log("----------------------------------");
  console.log("DocMind AI Backend Started");
  console.log(`Server running at http://localhost:${PORT}`);
  console.log("----------------------------------");
});