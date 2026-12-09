import { Router, type Response } from 'express';
import { Type } from '@google/genai';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { buildTopicMapResponse } from '../domain.ts';
import { generateGroundedJson, toCitation } from '../gemini.ts';
import { getStore, nextId, nowIso, saveStore, type StoredChunk } from '../store.ts';
import { asyncRoute, HttpError, parsePositiveId } from '../utils/http.ts';

interface ExtractedTopicPayload {
  topics: Array<{
    name: string;
    description: string;
    supporting_chunk_ids: number[];
    subtopics: Array<{
      name: string;
      description: string;
      supporting_chunk_ids: number[];
    }>;
  }>;
}

interface PastPaperMappingPayload {
  mappings: Array<{
    chunk_id: number;
    matched_topic_names: string[];
  }>;
}

export function createTopicRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req: AuthenticatedRequest, res: Response) => {
    res.json(buildTopicMapResponse(req.user!.id));
  });

  router.post(
    '/generate',
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const store = getStore();
      const userChunks = store.document_chunks.filter((c) => c.user_id === user.id);

      if (!userChunks.length) {
        throw new HttpError(
          422,
          'Upload and index at least one study document before generating a Topic Map.',
          'INSUFFICIENT_CONTEXT',
        );
      }

      const syllabusChunks = userChunks.filter((c) => c.document_type === 'syllabus');
      const coreChunks = userChunks.filter(
        (c) => c.document_type === 'notes' || c.document_type === 'textbook',
      );
      const pastPaperChunks = userChunks.filter((c) => c.document_type === 'past_paper');
      const pool = [...syllabusChunks, ...coreChunks, ...pastPaperChunks].slice(0, 18);

      let extracted: ExtractedTopicPayload;
      try {
        extracted = await generateGroundedJson<ExtractedTopicPayload>(
          pool,
          'Extract 3 to 10 distinct syllabus topics and 2 to 5 subtopics per topic grounded ONLY in the retrieved chunks. ' +
            'Attach the exact integer CHUNK_ID(s) supporting each topic/subtopic in supporting_chunk_ids.',
          {
            type: Type.OBJECT,
            properties: {
              topics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                    supporting_chunk_ids: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                    subtopics: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          description: { type: Type.STRING },
                          supporting_chunk_ids: {
                            type: Type.ARRAY,
                            items: { type: Type.INTEGER },
                          },
                        },
                        required: ['name', 'description', 'supporting_chunk_ids'],
                      },
                    },
                  },
                  required: ['name', 'description', 'supporting_chunk_ids', 'subtopics'],
                },
              },
            },
            required: ['topics'],
          },
        );
      } catch (err) {
        res.status(502).json({
          detail: err instanceof Error ? err.message : 'Topic mapping failed.',
        });
        return;
      }

      const topicNames = extracted.topics.map((t) => t.name.trim()).filter(Boolean);
      const freqByTopic = new Map<string, number>();

      if (pastPaperChunks.length && topicNames.length) {
        try {
          const ppResult = await generateGroundedJson<PastPaperMappingPayload>(
            pastPaperChunks.slice(0, 18),
            `Map each past-paper chunk to matching syllabus topics from: ${topicNames.join(', ')}.`,
            {
              type: Type.OBJECT,
              properties: {
                mappings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      chunk_id: { type: Type.INTEGER },
                      matched_topic_names: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['chunk_id', 'matched_topic_names'],
                  },
                },
              },
              required: ['mappings'],
            },
          );

          const lookup = new Map(topicNames.map((n) => [n.toLowerCase(), n]));
          for (const mapping of ppResult.mappings ?? []) {
            for (const rawName of mapping.matched_topic_names ?? []) {
              const canonical = lookup.get(rawName.trim().toLowerCase());
              if (canonical) {
                freqByTopic.set(canonical, (freqByTopic.get(canonical) ?? 0) + 1);
              }
            }
          }
        } catch (err) {
          res.status(502).json({
            detail: err instanceof Error ? err.message : 'Past-paper topic mapping failed.',
          });
          return;
        }
      }

      if (req.body?.force_rebuild !== false) {
        store.topics = store.topics.filter((t) => t.user_id !== user.id);
        for (const chunk of store.document_chunks) {
          if (chunk.user_id === user.id) {
            chunk.topic_id = null;
            chunk.topic_name = null;
            chunk.subtopic_name = null;
          }
        }
      }

      const chunkMap = new Map<number, StoredChunk>(userChunks.map((c) => [c.id, c]));
      const allDocIds = Array.from(new Set(userChunks.map((c) => c.document_id)));
      const rawScores = extracted.topics.map((t) => {
        const freq = freqByTopic.get(t.name.trim()) ?? 0;
        const support = Math.max(
          1,
          (t.supporting_chunk_ids?.length ?? 0) +
            t.subtopics.reduce((acc, s) => acc + (s.supporting_chunk_ids?.length ?? 0), 0),
        );
        return freq * 3 + support;
      });
      const scoreSum = rawScores.reduce((a, b) => a + b, 0) || 1;
      const createdAt = nowIso();

      extracted.topics.forEach((tItem, idx) => {
        const topicName = tItem.name.trim();
        const freq = freqByTopic.get(topicName) ?? 0;
        const weightage = Number(Math.max(0.05, rawScores[idx] / scoreSum).toFixed(4));
        const parentId = nextId('topics');
        const tChunkIds = (tItem.supporting_chunk_ids ?? []).filter((id) => chunkMap.has(id));
        const sourceDocIds = Array.from(
          new Set(tChunkIds.map((id) => chunkMap.get(id)!.document_id)),
        );

        store.topics.push({
          id: parentId,
          user_id: user.id,
          parent_topic_id: null,
          name: topicName.slice(0, 200),
          description: tItem.description.trim(),
          past_paper_frequency: freq,
          exam_weightage: weightage,
          source_document_ids: sourceDocIds.length ? sourceDocIds : allDocIds,
          created_at: createdAt,
        });

        for (const cid of tChunkIds) {
          const chunk = chunkMap.get(cid)!;
          chunk.topic_id = parentId;
          chunk.topic_name = topicName;
        }

        const subWeight = Number((weightage / Math.max(1, tItem.subtopics.length)).toFixed(4));
        for (const sub of tItem.subtopics) {
          const subId = nextId('topics');
          const subName = sub.name.trim();
          const subChunkIds = (sub.supporting_chunk_ids ?? []).filter((id) => chunkMap.has(id));
          store.topics.push({
            id: subId,
            user_id: user.id,
            parent_topic_id: parentId,
            name: subName.slice(0, 200),
            description: sub.description.trim(),
            past_paper_frequency: freq,
            exam_weightage: subWeight,
            source_document_ids: sourceDocIds.length ? sourceDocIds : allDocIds,
            created_at: createdAt,
          });
          for (const cid of subChunkIds) {
            const chunk = chunkMap.get(cid)!;
            chunk.topic_id = subId;
            chunk.topic_name = topicName;
            chunk.subtopic_name = subName;
          }
        }
      });

      saveStore();
      res.json(buildTopicMapResponse(user.id));
    }),
  );

  router.get('/:topicId', (req: AuthenticatedRequest, res: Response) => {
    const topicId = parsePositiveId(req.params.topicId, 'topic ID');
    const mapResponse = buildTopicMapResponse(req.user!.id);
    const found = mapResponse.topics.find((t) => t.id === topicId);
    const store = getStore();
    const rawTopic = store.topics.find((t) => t.id === topicId && t.user_id === req.user!.id);

    if (!found && !rawTopic) {
      throw new HttpError(404, 'Topic was not found.');
    }

    const topicNode = found ?? { ...rawTopic!, chunk_count: 0, subtopics: [] };
    const targetIds = new Set([topicNode.id, ...topicNode.subtopics.map((s) => s.id)]);
    const passages = store.document_chunks
      .filter((c) => c.user_id === req.user!.id && c.topic_id !== null && targetIds.has(c.topic_id))
      .slice(0, 8)
      .map((c) => toCitation(c, 240));

    res.json({ topic: topicNode, supporting_passages: passages });
  });

  return router;
}
