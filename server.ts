import 'dotenv/config';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createAuthRouter } from './server/routes/authRoutes.ts';
import { createDocumentRouter } from './server/routes/documentRoutes.ts';
import { createQuizRouter } from './server/routes/quizRoutes.ts';
import {
  createAnalyticsRouter,
  createExplainRouter,
  createGapReportRouter,
  createRevisionPlanRouter,
} from './server/routes/studyPlanRoutes.ts';
import { createTopicRouter } from './server/routes/topicRoutes.ts';
import { getStore } from './server/store.ts';
import { errorMiddleware } from './server/utils/http.ts';

const PORT = Number(process.env.PORT || 3000);
const execFileAsync = promisify(execFile);

const ARCHIVE_SCRIPT = [
  'import os, sys, zipfile',
  'root, out_path = sys.argv[1], sys.argv[2]',
  "skip_dirs = {'node_modules', 'dist', '.git', 'data', '__pycache__', '.venv', 'venv', '.pytest_cache'}",
  'with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:',
  '    for cur, dirs, files in os.walk(root):',
  '        dirs[:] = sorted(d for d in dirs if d not in skip_dirs)',
  '        for name in sorted(files):',
  "            if name == '.env' or (name.startswith('.env.') and name != '.env.example'): continue",
  "            if name.endswith(('.pyc', '.pyo', '.db', '.sqlite', '.sqlite3', '.zip')): continue",
  '            full = os.path.join(cur, name)',
  '            zf.write(full, os.path.join("gapfinder-ai", os.path.relpath(full, root)))',
].join('\n');

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  getStore();

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'GapFinder AI' });
  });

  app.get('/download/gapfinder-ai.zip', async (_req: Request, res: Response) => {
    const tmpZip = path.join(
      os.tmpdir(),
      `gapfinder-ai-${Date.now()}-${Math.random().toString(36).slice(2)}.zip`,
    );
    try {
      await execFileAsync('python3', ['-c', ARCHIVE_SCRIPT, process.cwd(), tmpZip], {
        maxBuffer: 10 * 1024 * 1024,
      });
      res.download(tmpZip, 'gapfinder-ai.zip', () => {
        fs.unlink(tmpZip, () => undefined);
      });
    } catch (err) {
      fs.unlink(tmpZip, () => undefined);
      res.status(500).json({
        detail: err instanceof Error ? err.message : 'Failed to build source archive.',
      });
    }
  });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/documents', createDocumentRouter());
  app.use('/api/topics', createTopicRouter());
  app.use('/api/quiz', createQuizRouter());
  app.use('/api/gap-reports', createGapReportRouter());
  app.use('/api/revision-plan', createRevisionPlanRouter());
  app.use('/api/explain', createExplainRouter());
  app.use('/api', createAnalyticsRouter());

  app.use(errorMiddleware);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GapFinder AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GapFinder AI server:', err);
  process.exit(1);
});
