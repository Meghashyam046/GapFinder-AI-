import { Router, type Response } from 'express';
import { Type } from '@google/genai';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { computeGapReportForUser } from '../domain.ts';
import { generateGroundedJson, resolveCitations, retrieveUserChunks } from '../gemini.ts';
import {
  getStore,
  nextId,
  nowIso,
  saveStore,
  type QuestionType,
  type QuizDifficulty,
  type StoredChunk,
  type StoredQuizQuestion,
  type StoredTopic,
} from '../store.ts';
import {
  asyncRoute,
  HttpError,
  parseOptionalPositiveId,
  parsePositiveId,
  sortDescByIso,
} from '../utils/http.ts';

interface GeneratedQuizPayload {
  title: string;
  questions: Array<{
    question_type: 'mcq' | 'short_answer';
    question_text: string;
    options: string[] | null;
    correct_answer: string;
    rubric: string | null;
    topic_name: string | null;
    cited_chunk_ids: number[];
  }>;
}

interface ShortAnswerGradeResult {
  score: number;
  is_correct: boolean;
  reason: string;
}

function resolveTopicIdByName(
  rawName: string | null,
  topicLookup: Map<string, StoredTopic>,
): number | null {
  if (!rawName) return null;
  const normalized = rawName.trim().toLowerCase();
  const exact = topicLookup.get(normalized);
  if (exact) return exact.id;

  for (const [candidateName, topic] of topicLookup.entries()) {
    if (normalized.includes(candidateName) || candidateName.includes(normalized)) {
      return topic.id;
    }
  }
  return null;
}

function buildQuizQuestionResults(userId: number, attemptId: number) {
  const store = getStore();
  const topicNameById = new Map(
    store.topics.filter((t) => t.user_id === userId).map((t) => [t.id, t.name]),
  );
  const answerByQuestionId = new Map(
    store.quiz_answers.filter((a) => a.attempt_id === attemptId).map((a) => [a.question_id, a]),
  );
  const questions = store.quiz_questions
    .filter((q) => q.attempt_id === attemptId)
    .sort((a, b) => a.question_order - b.question_order);

  return questions.map((q) => {
    const answer = answerByQuestionId.get(q.id);
    return {
      question_id: q.id,
      question_order: q.question_order,
      topic_id: q.topic_id,
      topic_name: q.topic_id ? topicNameById.get(q.topic_id) ?? null : null,
      question_type: q.question_type,
      question_text: q.question_text,
      options: q.options_json,
      student_answer: answer?.student_answer ?? '',
      correct_answer: q.correct_answer,
      is_correct: answer?.is_correct ?? false,
      score: answer?.score ?? 0,
      max_score: answer?.max_score ?? 1,
      evaluation_reason: answer?.evaluation_reason ?? '',
      citation_summary: answer?.citation_summary ?? 'Uploaded study material',
      citations: q.citations_json,
    };
  });
}

async function evaluateQuestion(
  question: StoredQuizQuestion,
  studentAnswer: string,
  chunkById: Map<number, StoredChunk>,
): Promise<{ isCorrect: boolean; score: number; reason: string; citationSummary: string }> {
  const citationSummary = question.citations_json.length
    ? question.citations_json.map((c) => `${c.filename} (p. ${c.page_number})`).join('; ')
    : 'Uploaded study material';

  const trimmed = studentAnswer.trim();

  if (question.question_type === 'mcq') {
    const isCorrect =
      Boolean(trimmed) && trimmed.toLowerCase() === question.correct_answer.trim().toLowerCase();
    const score = isCorrect ? 1.0 : 0.0;
    const excerpt = question.citations_json[0]?.excerpt ?? '';

    let reason = isCorrect
      ? `Correct. '${question.correct_answer}' matches the source material [${citationSummary}].`
      : !trimmed
        ? `No answer submitted. According to [${citationSummary}], the correct answer is '${question.correct_answer}'.`
        : `Incorrect. You answered '${trimmed}', whereas [${citationSummary}] establishes '${question.correct_answer}'.`;

    if (!isCorrect && excerpt) {
      reason += ` Evidence: "${excerpt}"`;
    }
    return { isCorrect, score, reason, citationSummary };
  }

  if (!trimmed) {
    return {
      isCorrect: false,
      score: 0.0,
      reason: `No answer provided. Expected key concept from [${citationSummary}]: ${question.correct_answer}`,
      citationSummary,
    };
  }

  const citedChunks = question.citations_json
    .map((c) => chunkById.get(c.chunk_id))
    .filter((c): c is StoredChunk => Boolean(c));

  if (citedChunks.length) {
    const graded = await generateGroundedJson<ShortAnswerGradeResult>(
      citedChunks,
      `Evaluate the student's short answer strictly against the retrieved chunks.\n` +
        `QUESTION: ${question.question_text}\nREFERENCE ANSWER: ${question.correct_answer}\n` +
        `RUBRIC: ${question.rubric ?? 'Verify factual alignment.'}\n` +
        `STUDENT ANSWER: ${trimmed}\n` +
        `Return score 0.0 to 1.0, is_correct=true if score>=0.7, and clear reason citing source.`,
      {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.NUMBER },
          is_correct: { type: Type.BOOLEAN },
          reason: { type: Type.STRING },
        },
        required: ['score', 'is_correct', 'reason'],
      },
    );
    const score = Number(Math.max(0, Math.min(1, graded.score)).toFixed(2));
    return {
      isCorrect: score >= 0.7,
      score,
      reason: `${graded.reason.trim()} [Source: ${citationSummary}]`,
      citationSummary,
    };
  }

  const expectedWords = new Set(question.correct_answer.toLowerCase().split(/\s+/));
  const studentWords = new Set(trimmed.toLowerCase().split(/\s+/));
  let overlap = 0;
  expectedWords.forEach((word) => {
    if (studentWords.has(word)) overlap += 1;
  });
  const score = Number(Math.min(1, (overlap / Math.max(1, expectedWords.size)) * 1.4).toFixed(2));
  return {
    isCorrect: score >= 0.7,
    score,
    reason: `Evaluated against model answer (${citationSummary}). Reference: ${question.correct_answer}`,
    citationSummary,
  };
}

export function createQuizRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/generate',
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const store = getStore();
      const topicId = parseOptionalPositiveId(req.body?.topic_id, 'topic ID');
      const numQuestions = Math.max(3, Math.min(25, Number(req.body?.num_questions ?? 6) || 6));
      const difficulty = (req.body?.difficulty || 'diagnostic') as QuizDifficulty;
      const includeShortAnswer = req.body?.include_short_answer !== false;

      const userTopics = store.topics.filter((t) => t.user_id === user.id);
      const targetTopic = topicId ? userTopics.find((t) => t.id === topicId) ?? null : null;
      if (topicId && !targetTopic) {
        throw new HttpError(404, 'Selected topic was not found.');
      }

      const userChunks = store.document_chunks.filter((c) => c.user_id === user.id);
      if (!userChunks.length) {
        throw new HttpError(
          422,
          'Please upload at least one study document before generating a quiz.',
          'INSUFFICIENT_CONTEXT',
        );
      }

      try {
        const probeQuery = targetTopic
          ? `${targetTopic.name}: ${targetTopic.description ?? ''} key concepts and exam questions`
          : userTopics.length
            ? `Core concepts and exam questions covering: ${userTopics.map((t) => t.name).join(', ')}`
            : 'Core concepts, definitions, principles, and exam questions';

        const hits = await retrieveUserChunks({
          chunks: userChunks,
          query: probeQuery,
          topK: Math.min(14, Math.max(6, numQuestions * 2)),
          minSimilarity: 0.1,
          topicId: targetTopic?.id ?? null,
        });

        const contextChunks = hits.length
          ? hits.map((h) => h.chunk)
          : userChunks.slice(0, Math.min(12, userChunks.length));
        saveStore();

        const shortCount = includeShortAnswer ? Math.max(1, Math.floor(numQuestions / 3)) : 0;
        const mcqCount = Math.max(1, numQuestions - shortCount);
        const formatInstruction = includeShortAnswer
          ? `Generate exactly ${numQuestions} questions: ${mcqCount} 'mcq' questions (4 options each, correct_answer matching one option verbatim) and ${shortCount} 'short_answer' questions (options=null, plus rubric).`
          : `Generate exactly ${numQuestions} 'mcq' questions (4 options each, correct_answer matching one option verbatim).`;
        const topicScope = targetTopic
          ? `Focus strictly on topic '${targetTopic.name}'.`
          : userTopics.length
            ? `Tag each question's topic_name using these topics when relevant: ${userTopics.map((t) => t.name).join(', ')}.`
            : 'Assign a short topic_name from the chunks.';

        const generated = await generateGroundedJson<GeneratedQuizPayload>(
          contextChunks,
          `Create a ${difficulty} diagnostic quiz.\n${formatInstruction}\n${topicScope}\n` +
            'Every question, option, correct_answer, and rubric MUST come ONLY from the retrieved chunks. Include cited_chunk_ids.',
          {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question_type: { type: Type.STRING },
                    question_text: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING }, nullable: true },
                    correct_answer: { type: Type.STRING },
                    rubric: { type: Type.STRING, nullable: true },
                    topic_name: { type: Type.STRING, nullable: true },
                    cited_chunk_ids: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                  },
                  required: ['question_type', 'question_text', 'correct_answer', 'cited_chunk_ids'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        );

        const attemptId = nextId('quiz_attempts');
        const items = generated.questions.slice(0, numQuestions);
        const attempt = {
          id: attemptId,
          user_id: user.id,
          topic_id: targetTopic?.id ?? null,
          title: targetTopic
            ? `${targetTopic.name} Diagnostic`
            : generated.title.trim() || 'Syllabus Diagnostic Quiz',
          difficulty,
          total_questions: items.length,
          score: 0,
          max_score: items.length,
          accuracy_pct: 0,
          status: 'in_progress' as const,
          started_at: nowIso(),
          completed_at: null,
        };
        store.quiz_attempts.push(attempt);

        const topicLookup = new Map(userTopics.map((t) => [t.name.toLowerCase(), t]));
        const topicNameById = new Map(userTopics.map((t) => [t.id, t.name]));

        const questionsOut = items.map((item, idx) => {
          let qType: QuestionType =
            item.question_type === 'short_answer' ? 'short_answer' : 'mcq';
          let options: string[] | null = null;
          const correct = item.correct_answer.trim();

          if (qType === 'mcq') {
            const rawOpts = (item.options ?? []).map((o) => o.trim()).filter(Boolean);
            if (rawOpts.length < 2) {
              qType = 'short_answer';
            } else {
              options = rawOpts.slice(0, 4);
              if (!options.includes(correct)) options[0] = correct;
            }
          }

          const resolvedTopicId =
            targetTopic?.id ?? resolveTopicIdByName(item.topic_name, topicLookup);
          const citations = resolveCitations(item.cited_chunk_ids ?? [], contextChunks);
          const qId = nextId('quiz_questions');

          store.quiz_questions.push({
            id: qId,
            attempt_id: attemptId,
            topic_id: resolvedTopicId,
            question_order: idx + 1,
            question_type: qType,
            question_text: item.question_text.trim(),
            options_json: options,
            correct_answer: correct,
            rubric: item.rubric?.trim() || null,
            citations_json: citations,
          });

          return {
            id: qId,
            topic_id: resolvedTopicId,
            topic_name: resolvedTopicId ? topicNameById.get(resolvedTopicId) ?? null : null,
            question_order: idx + 1,
            question_type: qType,
            question_text: item.question_text.trim(),
            options,
            citations,
          };
        });

        saveStore();
        res.status(201).json({
          id: attempt.id,
          title: attempt.title,
          topic_id: attempt.topic_id,
          difficulty: attempt.difficulty,
          total_questions: attempt.total_questions,
          status: attempt.status,
          started_at: attempt.started_at,
          questions: questionsOut,
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        res.status(502).json({
          detail: err instanceof Error ? err.message : 'Quiz generation failed.',
        });
      }
    }),
  );

  router.get('/history', (req: AuthenticatedRequest, res: Response) => {
    const attempts = sortDescByIso(
      getStore().quiz_attempts.filter((a) => a.user_id === req.user!.id),
      (a) => a.started_at,
    );
    res.json({ attempts, total_count: attempts.length });
  });

  router.get('/:attemptId', (req: AuthenticatedRequest, res: Response) => {
    const attemptId = parsePositiveId(req.params.attemptId, 'quiz attempt ID');
    const store = getStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.user_id === req.user!.id,
    );
    if (!attempt) {
      throw new HttpError(404, 'Quiz attempt was not found.');
    }

    const topicNameById = new Map(
      store.topics.filter((t) => t.user_id === req.user!.id).map((t) => [t.id, t.name]),
    );
    const questions = store.quiz_questions
      .filter((q) => q.attempt_id === attempt.id)
      .sort((a, b) => a.question_order - b.question_order)
      .map((q) => ({
        id: q.id,
        topic_id: q.topic_id,
        topic_name: q.topic_id ? topicNameById.get(q.topic_id) ?? null : null,
        question_order: q.question_order,
        question_type: q.question_type,
        question_text: q.question_text,
        options: q.options_json,
        citations: q.citations_json,
      }));

    res.json({
      id: attempt.id,
      title: attempt.title,
      topic_id: attempt.topic_id,
      difficulty: attempt.difficulty,
      total_questions: attempt.total_questions,
      status: attempt.status,
      started_at: attempt.started_at,
      questions,
    });
  });

  router.post(
    '/:attemptId/submit',
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const attemptId = parsePositiveId(req.params.attemptId, 'quiz attempt ID');
      const store = getStore();
      const attempt = store.quiz_attempts.find(
        (a) => a.id === attemptId && a.user_id === user.id,
      );

      if (!attempt) {
        throw new HttpError(404, 'Quiz attempt was not found.');
      }
      if (attempt.status === 'completed') {
        throw new HttpError(422, 'This quiz attempt has already been submitted.');
      }

      const questions = store.quiz_questions
        .filter((q) => q.attempt_id === attempt.id)
        .sort((a, b) => a.question_order - b.question_order);

      const submittedList: Array<{ question_id: number; student_answer: string }> =
        Array.isArray(req.body?.answers) ? req.body.answers : [];
      const answerMap = new Map(
        submittedList.map((a) => [Number(a.question_id), String(a.student_answer ?? '')]),
      );
      const studyMinutes = Math.max(1, Math.min(300, Number(req.body?.study_minutes ?? 10) || 10));
      const chunkById = new Map(
        store.document_chunks.filter((c) => c.user_id === user.id).map((c) => [c.id, c]),
      );

      try {
        let totalScore = 0;
        for (const question of questions) {
          const studentAnswer = answerMap.get(question.id) ?? '';
          const evaluated = await evaluateQuestion(question, studentAnswer, chunkById);
          totalScore += evaluated.score;
          store.quiz_answers.push({
            id: nextId('quiz_answers'),
            attempt_id: attempt.id,
            question_id: question.id,
            student_answer: studentAnswer,
            is_correct: evaluated.isCorrect,
            score: evaluated.score,
            max_score: 1.0,
            evaluation_reason: evaluated.reason,
            citation_summary: evaluated.citationSummary,
            answered_at: nowIso(),
          });
        }

        const maxScore = questions.length;
        const accuracyPct = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(2)) : 0;
        attempt.score = Number(totalScore.toFixed(2));
        attempt.max_score = maxScore;
        attempt.accuracy_pct = accuracyPct;
        attempt.status = 'completed';
        attempt.completed_at = nowIso();

        const activePlan = store.revision_plans.find((p) => p.user_id === user.id && p.is_active);
        store.progress_history.push({
          id: nextId('progress_history'),
          user_id: user.id,
          attempt_id: attempt.id,
          topic_id: attempt.topic_id,
          recorded_accuracy: accuracyPct,
          study_minutes: studyMinutes,
          revision_completion_pct: activePlan?.completion_pct ?? 0,
          recorded_at: nowIso(),
        });

        const report = computeGapReportForUser(user.id, attempt.id);
        saveStore();

        res.json({
          attempt,
          results: buildQuizQuestionResults(user.id, attempt.id),
          gap_report_id: report.id,
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        res.status(502).json({
          detail: err instanceof Error ? err.message : 'Quiz evaluation failed.',
        });
      }
    }),
  );

  router.get('/:attemptId/results', (req: AuthenticatedRequest, res: Response) => {
    const attemptId = parsePositiveId(req.params.attemptId, 'quiz attempt ID');
    const store = getStore();
    const attempt = store.quiz_attempts.find(
      (a) => a.id === attemptId && a.user_id === req.user!.id,
    );

    if (!attempt) {
      throw new HttpError(404, 'Quiz attempt was not found.');
    }
    if (attempt.status !== 'completed') {
      throw new HttpError(422, 'Quiz attempt has not been submitted yet.');
    }

    const linkedReport = sortDescByIso(
      store.gap_reports.filter((r) => r.user_id === req.user!.id && r.attempt_id === attempt.id),
      (r) => r.created_at,
    )[0];

    res.json({
      attempt,
      results: buildQuizQuestionResults(req.user!.id, attempt.id),
      gap_report_id: linkedReport?.id ?? null,
    });
  });

  return router;
}
