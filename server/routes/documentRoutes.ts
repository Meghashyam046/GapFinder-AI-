import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { chunkParsedPages, parseDocumentBytes, stripEmbedding } from '../domain.ts';
import { embedTexts } from '../gemini.ts';
import {
  getStore,
  nextId,
  nowIso,
  saveStore,
  UPLOAD_ROOT_DIR,
  type DocumentType,
  type StoredDocument,
} from '../store.ts';
import { asyncRoute, HttpError, parsePositiveId, sortDescByIso } from '../utils/http.ts';

const VALID_DOC_TYPES = new Set<DocumentType>(['syllabus', 'notes', 'textbook', 'past_paper']);
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

function sanitizeFilename(raw: string): string {
  const base = path.basename(raw || 'study_material');
  return base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '') || 'study_material';
}

export function createDocumentRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/upload',
    upload.single('file'),
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const file = req.file;
      const docType = String(req.body?.document_type ?? '') as DocumentType;

      if (!file) {
        throw new HttpError(422, 'A .pdf or .txt file is required.');
      }
      if (!VALID_DOC_TYPES.has(docType)) {
        throw new HttpError(422, 'Invalid document_type classification.');
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (ext !== '.pdf' && ext !== '.txt') {
        throw new HttpError(422, 'Only .pdf and .txt files are supported.');
      }

      const fileType = ext.slice(1);
      if (fileType === 'pdf' && !file.buffer.subarray(0, 8).toString('utf-8').includes('%PDF-')) {
        throw new HttpError(422, 'Invalid PDF file signature.');
      }

      const safeFilename = sanitizeFilename(file.originalname);
      const userDir = path.join(UPLOAD_ROOT_DIR, `user_${user.id}`);
      fs.mkdirSync(userDir, { recursive: true });
      const storedPath = path.join(userDir, `${Date.now()}_${safeFilename}`);
      fs.writeFileSync(storedPath, file.buffer);

      const store = getStore();
      const docId = nextId('documents');
      const doc: StoredDocument = {
        id: docId,
        user_id: user.id,
        filename: safeFilename,
        stored_path: storedPath,
        file_type: fileType,
        document_type: docType,
        file_size_bytes: file.size,
        page_count: 0,
        chunk_count: 0,
        processing_status: 'pending',
        error_message: null,
        created_at: nowIso(),
      };
      store.documents.push(doc);

      try {
        const pages = await parseDocumentBytes(file.buffer, fileType);
        const textChunks = chunkParsedPages(pages, safeFilename, docType);
        if (!textChunks.length) {
          throw new Error('No indexable text chunks could be extracted.');
        }

        const vectors = await embedTexts(textChunks.map((chunk) => chunk.content));
        if (vectors.length !== textChunks.length) {
          throw new Error('Embedding count mismatch during indexing.');
        }

        const createdAt = nowIso();
        textChunks.forEach((tc, idx) => {
          store.document_chunks.push({
            id: nextId('document_chunks'),
            document_id: docId,
            user_id: user.id,
            topic_id: null,
            chroma_id: `u${user.id}_d${docId}_c${tc.chunk_index}`,
            filename: tc.filename,
            page_number: tc.page_number,
            document_type: tc.document_type,
            topic_name: null,
            subtopic_name: null,
            chunk_index: tc.chunk_index,
            content: tc.content,
            token_count: tc.token_count,
            embedding: vectors[idx] ?? [],
            created_at: createdAt,
          });
        });

        doc.page_count = Math.max(...pages.map((p) => p.page_number));
        doc.chunk_count = textChunks.length;
        doc.processing_status = 'indexed';
        saveStore();
        res.status(201).json(doc);
      } catch (err) {
        doc.processing_status = 'failed';
        doc.error_message = err instanceof Error ? err.message : 'Document processing failed.';
        saveStore();
        res.status(502).json({ detail: doc.error_message });
      }
    }),
  );

  router.get('/', (req: AuthenticatedRequest, res: Response) => {
    const docs = sortDescByIso(
      getStore().documents.filter((d) => d.user_id === req.user!.id),
      (d) => d.created_at,
    );
    res.json({ documents: docs, total_count: docs.length });
  });

  router.get('/:documentId/chunks', (req: AuthenticatedRequest, res: Response) => {
    const docId = parsePositiveId(req.params.documentId, 'document ID');
    const store = getStore();
    const doc = store.documents.find((d) => d.id === docId && d.user_id === req.user!.id);
    if (!doc) {
      throw new HttpError(404, 'Document was not found.');
    }

    const chunks = store.document_chunks
      .filter((c) => c.document_id === doc.id && c.user_id === req.user!.id)
      .sort((a, b) => a.chunk_index - b.chunk_index)
      .map(stripEmbedding);

    res.json({ document: doc, chunks });
  });

  router.delete('/:documentId', (req: AuthenticatedRequest, res: Response) => {
    const docId = parsePositiveId(req.params.documentId, 'document ID');
    const store = getStore();
    const idx = store.documents.findIndex((d) => d.id === docId && d.user_id === req.user!.id);
    if (idx === -1) {
      throw new HttpError(404, 'Document was not found.');
    }

    const doc = store.documents[idx];
    if (doc.stored_path && fs.existsSync(doc.stored_path)) {
      fs.unlinkSync(doc.stored_path);
    }

    const beforeCount = store.document_chunks.length;
    store.document_chunks = store.document_chunks.filter(
      (c) => !(c.document_id === doc.id && c.user_id === req.user!.id),
    );
    const deletedChunksCount = beforeCount - store.document_chunks.length;
    store.documents.splice(idx, 1);
    saveStore();

    res.json({
      deleted_document_id: docId,
      deleted_chunks_count: deletedChunksCount,
      message: 'Document and associated vector embeddings deleted successfully.',
    });
  });

  return router;
}
