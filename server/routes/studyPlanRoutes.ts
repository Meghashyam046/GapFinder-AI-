import { Router, type Response } from 'express';
import { Type } from '@google/genai';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { buildRevisionPlanForUser, computeGapReportForUser } from '../domain.ts';
import { generateGroundedJson, resolveCitations, retrieveUserChunks } from '../gemini.ts';
import { getStore, nextId, nowIso, saveStore } from '../store.ts';
import {
  asyncRoute,
  formatShortDate,
  HttpError,
  parseOptionalPositiveId,
  parsePositiveId,
  sortDescByIso,
} from '../utils/http.ts';

interface ExplainPayload {
  answer: string;
  key_takeaways: string[];
  cited_chunk_ids: number[];
}

export function createGapReportRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/generate', (req: AuthenticatedRequest, res: Response) => {
    const attemptId = parseOptionalPositiveId(req.body?.attempt_id, 'attempt ID');
    try {
      const report = computeGapReportForUser(req.user!.id, attemptId);
      saveStore();
      res.status(201).json(report);
    } catch (err) {
      throw new HttpError(422, err instanceof Error ? err.message : 'Could not compute Gap Report.');
    }
  });

  router.get('/latest', (req: AuthenticatedRequest, res: Response) => {
    const report = sortDescByIso(
      getStore().gap_reports.filter((r) => r.user_id === req.user!.id),
      (r) => r.created_at,
    )[0];

    if (!report) {
      throw new HttpError(
        404,
        'No Gap Report found yet. Complete a diagnostic quiz to generate your first report.',
      );
    }
    res.json(report);
  });

  router.get('/', (req: AuthenticatedRequest, res: Response) => {
    const reports = sortDescByIso(
      getStore().gap_reports.filter((r) => r.user_id === req.user!.id),
      (r) => r.created_at,
    );
    res.json({ reports, total_count: reports.length });
  });

  router.get('/:reportId', (req: AuthenticatedRequest, res: Response) => {
    const reportId = parsePositiveId(req.params.reportId, 'gap report ID');
    const report = getStore().gap_reports.find(
      (r) => r.id === reportId && r.user_id === req.user!.id,
    );
    if (!report) {
      throw new HttpError(404, 'Gap Report was not found.');
    }
    res.json(report);
  });

  return router;
}

export function createRevisionPlanRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/generate', (req: AuthenticatedRequest, res: Response) => {
    const daysRemaining = Number(req.body?.days_remaining);
    const hoursPerDay = Number(req.body?.hours_per_day);
    const gapReportId = parseOptionalPositiveId(req.body?.gap_report_id, 'gap report ID');

    if (!Number.isFinite(daysRemaining) || daysRemaining < 1 || daysRemaining > 180) {
      throw new HttpError(422, 'days_remaining must be between 1 and 180.');
    }
    if (!Number.isFinite(hoursPerDay) || hoursPerDay < 0.5 || hoursPerDay > 16) {
      throw new HttpError(422, 'hours_per_day must be between 0.5 and 16.');
    }

    try {
      const plan = buildRevisionPlanForUser(
        req.user!.id,
        Math.round(daysRemaining),
        hoursPerDay,
        gapReportId,
      );
      saveStore();
      res.status(201).json(plan);
    } catch (err) {
      throw new HttpError(422, err instanceof Error ? err.message : 'Could not build revision plan.');
    }
  });

  router.get('/active', (req: AuthenticatedRequest, res: Response) => {
    const plan = sortDescByIso(
      getStore().revision_plans.filter((p) => p.user_id === req.user!.id && p.is_active),
      (p) => p.created_at,
    )[0];

    if (!plan) {
      throw new HttpError(404, 'No active revision plan found.');
    }
    res.json(plan);
  });

  router.patch('/:planId/tasks/:taskId', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const planId = parsePositiveId(req.params.planId, 'revision plan ID');
    const taskId = String(req.params.taskId);
    const completed = Boolean(req.body?.completed);
    const store = getStore();

    const plan = store.revision_plans.find((p) => p.id === planId && p.user_id === user.id);
    if (!plan) {
      throw new HttpError(404, 'Revision plan was not found.');
    }

    const task = plan.schedule.find((t) => t.task_id === taskId);
    if (!task) {
      throw new HttpError(404, 'Specified revision task was not found.');
    }

    task.completed = completed;
    const doneCount = plan.schedule.filter((t) => t.completed).length;
    plan.completion_pct = Number(
      ((doneCount / Math.max(1, plan.schedule.length)) * 100).toFixed(2),
    );
    plan.updated_at = nowIso();

    if (completed) {
      const latestReport = sortDescByIso(
        store.gap_reports.filter((r) => r.user_id === user.id),
        (r) => r.created_at,
      )[0];
      const mins =
        req.body?.study_minutes !== null && req.body?.study_minutes !== undefined
          ? Number(req.body.study_minutes)
          : Math.round(task.allocated_hours * 60);

      store.progress_history.push({
        id: nextId('progress_history'),
        user_id: user.id,
        attempt_id: null,
        topic_id: task.topic_id,
        recorded_accuracy: latestReport?.overall_accuracy ?? 0,
        study_minutes: Math.max(0, mins),
        revision_completion_pct: plan.completion_pct,
        recorded_at: nowIso(),
      });
    }

    saveStore();
    res.json(plan);
  });

  return router;
}

export function createExplainRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/',
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const question = String(req.body?.question ?? '').trim();
      const topicId = parseOptionalPositiveId(req.body?.topic_id, 'topic ID');
      const documentId = parseOptionalPositiveId(req.body?.document_id, 'document ID');
      const history: Array<{ role: string; content: string }> = Array.isArray(req.body?.history)
        ? req.body.history
        : [];

      if (question.length < 2) {
        throw new HttpError(422, 'Question must be at least 2 characters.');
      }

      const store = getStore();
      const userChunks = store.document_chunks.filter((c) => c.user_id === user.id);
      if (!userChunks.length) {
        throw new HttpError(
          422,
          'You have not uploaded any indexed study materials yet. Upload a syllabus, notes, textbook, or past paper first.',
          'INSUFFICIENT_CONTEXT',
        );
      }

      let topicName: string | null = null;
      let searchQuery = question;
      if (topicId) {
        const topic = store.topics.find((t) => t.id === topicId && t.user_id === user.id);
        if (!topic) {
          throw new HttpError(404, 'Selected topic was not found.');
        }
        topicName = topic.name;
        searchQuery = `${topic.name}: ${question}`;
      }

      try {
        const hits = await retrieveUserChunks({
          chunks: userChunks,
          query: searchQuery,
          topK: 6,
          minSimilarity: 0.58,
          topicId,
          documentId,
        });
        saveStore();

        if (!hits.length) {
          throw new HttpError(
            422,
            'No sufficiently relevant passages were found in your uploaded study materials. Please upload notes, textbooks, or syllabus documents covering this topic.',
            'INSUFFICIENT_CONTEXT',
          );
        }

        const retrievedChunks = hits.map((h) => h.chunk);
        const historyBlock = history.length
          ? `CONVERSATION CONTEXT:\n${history
              .slice(-6)
              .map((h) => `${h.role.toUpperCase()}: ${h.content}`)
              .join('\n')}\n\n`
          : '';

        const generated = await generateGroundedJson<ExplainPayload>(
          retrievedChunks,
          `${historyBlock}STUDENT QUESTION: ${question}\n\n` +
            'Instructions:\n' +
            '1. Explain the concept clearly like a diagnostic tutor using ONLY the retrieved chunks.\n' +
            '2. Cite supporting sources inline (e.g. [filename, p. X]) and return integer CHUNK_IDs in cited_chunk_ids.\n' +
            '3. Provide 2 to 4 concise key_takeaways directly grounded in the text.\n' +
            '4. If part of the question is not covered in the retrieved chunks, explicitly state that gap.',
          {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              key_takeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
              cited_chunk_ids: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            },
            required: ['answer', 'key_takeaways', 'cited_chunk_ids'],
          },
        );

        res.json({
          answer: generated.answer.trim(),
          key_takeaways: (generated.key_takeaways ?? []).map((k) => k.trim()).filter(Boolean),
          citations: resolveCitations(generated.cited_chunk_ids ?? [], retrievedChunks),
          retrieved_chunk_count: retrievedChunks.length,
          topic_name: topicName,
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        res.status(502).json({
          detail: err instanceof Error ? err.message : 'Explain request failed.',
        });
      }
    }),
  );

  return router;
}

export function createAnalyticsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/progress/history', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const userId = req.user!.id;
    const topicById = new Map(
      store.topics.filter((t) => t.user_id === userId).map((t) => [t.id, t.name]),
    );
    const records = store.progress_history
      .filter((p) => p.user_id === userId)
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));

    let totalMinutes = 0;
    let accuracySum = 0;
    const history = records.map((rec) => {
      totalMinutes += rec.study_minutes;
      accuracySum += rec.recorded_accuracy;
      return {
        date_label: formatShortDate(rec.recorded_at),
        recorded_at: rec.recorded_at,
        accuracy: Number(rec.recorded_accuracy.toFixed(2)),
        study_minutes: rec.study_minutes,
        revision_completion_pct: Number(rec.revision_completion_pct.toFixed(2)),
        topic_name: rec.topic_id ? topicById.get(rec.topic_id) ?? null : null,
      };
    });

    res.json({
      history,
      total_study_minutes: totalMinutes,
      average_accuracy: records.length ? Number((accuracySum / records.length).toFixed(2)) : 0,
    });
  });

  router.get('/dashboard/overview', (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const store = getStore();

    const totalDocuments = store.documents.filter((d) => d.user_id === userId).length;
    const totalTopics = store.topics.filter(
      (t) => t.user_id === userId && t.parent_topic_id === null,
    ).length;

    const completedAttempts = store.quiz_attempts.filter(
      (a) => a.user_id === userId && a.status === 'completed',
    );
    const averageScorePct = completedAttempts.length
      ? Number(
          (
            completedAttempts.reduce((sum, a) => sum + a.accuracy_pct, 0) /
            completedAttempts.length
          ).toFixed(2),
        )
      : 0;

    const latestGap = sortDescByIso(
      store.gap_reports.filter((r) => r.user_id === userId),
      (r) => r.created_at,
    )[0];

    const topicAccuracies = (latestGap?.topics_breakdown ?? []).map((item) => ({
      topic_id: item.topic_id,
      topic_name: item.topic_name,
      accuracy: item.accuracy,
      status: item.status,
      exam_weightage: item.exam_weightage,
      priority_score: item.priority_score,
    }));

    const activePlan = sortDescByIso(
      store.revision_plans.filter((p) => p.user_id === userId && p.is_active),
      (p) => p.created_at,
    )[0];

    const topicById = new Map(
      store.topics.filter((t) => t.user_id === userId).map((t) => [t.id, t.name]),
    );
    const progressRecords = store.progress_history
      .filter((p) => p.user_id === userId)
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));

    const totalStudyMinutes = progressRecords.reduce((sum, r) => sum + r.study_minutes, 0);
    const improvementSeries = progressRecords.map((rec) => ({
      date_label: formatShortDate(rec.recorded_at),
      recorded_at: rec.recorded_at,
      accuracy: Number(rec.recorded_accuracy.toFixed(2)),
      study_minutes: rec.study_minutes,
      revision_completion_pct: Number(rec.revision_completion_pct.toFixed(2)),
      topic_name: rec.topic_id ? topicById.get(rec.topic_id) ?? null : null,
    }));

    const recentQuizzes = sortDescByIso(
      store.quiz_attempts.filter((a) => a.user_id === userId),
      (a) => a.started_at,
    ).slice(0, 6);

    res.json({
      kpis: {
        average_score_pct: averageScorePct,
        total_quizzes: completedAttempts.length,
        total_documents: totalDocuments,
        total_topics: totalTopics,
        weak_topics_count: latestGap?.weak_count ?? 0,
        medium_topics_count: latestGap?.medium_count ?? 0,
        strong_topics_count: latestGap?.strong_count ?? 0,
        revision_completion_pct: activePlan?.completion_pct ?? 0,
        total_study_minutes: totalStudyMinutes,
      },
      topic_accuracies: topicAccuracies,
      improvement_series: improvementSeries,
      recent_quizzes: recentQuizzes,
      latest_gap_report_id: latestGap?.id ?? null,
      active_revision_plan_id: activePlan?.id ?? null,
    });
  });

  return router;
}
