import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeWordMath,
  expandConceptNeighbors,
  generateSemanticAtlas,
} from './server/semanticEngine.ts';
import type { WordMathTerm } from './src/types/semantic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Streaming NDJSON endpoint for semantic atlas generation (10 to 1,000 words)
  app.post('/api/semantic/explore-stream', async (req, res) => {
    const { query, wordCount } = req.body as { query?: string; wordCount?: number };

    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Please enter a valid concept or word to search.' });
      return;
    }

    const parsedCount = Number(wordCount);
    const safeCount = Number.isFinite(parsedCount)
      ? Math.max(10, Math.min(1000, Math.round(parsedCount)))
      : 80;

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(JSON.stringify(payload) + '\n');
      }
    };

    try {
      const data = await generateSemanticAtlas(query, safeCount, (stage, percent, detail) => {
        writeEvent({ type: 'progress', stage, percent, detail });
      });
      writeEvent({ type: 'complete', data });
      res.end();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while generating semantic atlas.';
      console.error('Semantic explore error:', err);
      writeEvent({ type: 'error', error: message });
      res.end();
    }
  });

  // Word Math conceptual vector arithmetic endpoint
  app.post('/api/semantic/word-math', async (req, res) => {
    try {
      const { terms, existingWords } = req.body as {
        terms?: WordMathTerm[];
        existingWords?: string[];
      };

      if (!Array.isArray(terms) || terms.length < 2) {
        res.status(400).json({ error: 'Provide at least two terms for a word math equation.' });
        return;
      }

      const result = await computeWordMath(
        terms,
        Array.isArray(existingWords) ? existingWords : []
      );
      res.json(result);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to compute word math relationships.';
      console.error('Word math error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Expand live concept neighbors in the knowledge graph
  app.post('/api/semantic/expand', async (req, res) => {
    try {
      const { seed, focusWord, categoryName, existingWords } = req.body as {
        seed?: string;
        focusWord?: string;
        categoryName?: string;
        existingWords?: string[];
      };

      if (!focusWord || !seed) {
        res.status(400).json({ error: 'Missing seed or focusWord.' });
        return;
      }

      const result = await expandConceptNeighbors(
        seed,
        focusWord,
        categoryName || 'General',
        Array.isArray(existingWords) ? existingWords : []
      );
      res.json(result);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to expand concept neighbors.';
      console.error('Expand error:', err);
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lexicon Atlas server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Lexicon Atlas server:', err);
  process.exit(1);
});
