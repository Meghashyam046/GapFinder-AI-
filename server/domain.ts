import { PDFParse } from 'pdf-parse';
import type {
  GapStatus,
  StoredChunk,
  StoredCitation,
  StoredGapReport,
  StoredGapTopicItem,
  StoredRevisionPlan,
  StoredRevisionTask,
  StoredTopic,
} from './store.ts';
import { getStore, nextId, nowIso } from './store.ts';

const TARGET_CHUNK_WORDS = 380;
const CHUNK_OVERLAP_WORDS = 60;
const TXT_WORDS_PER_PAGE = 800;
const WEAK_THRESHOLD = 50;
const MEDIUM_THRESHOLD = 80;

export interface ParsedPage {
  page_number: number;
  text: string;
}

export interface TextChunk {
  chunk_index: number;
  filename: string;
  page_number: number;
  document_type: string;
  content: string;
  token_count: number;
}

function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function parseDocumentBytes(buffer: Buffer, fileType: string): Promise<ParsedPage[]> {
  if (fileType === 'pdf') {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const data = await parser.getText();
      const pages: ParsedPage[] = [];

      if (Array.isArray(data.pages) && data.pages.length > 0) {
        data.pages.forEach((p, idx) => {
          const cleaned = normalizeText(p.text ?? '');
          if (cleaned) pages.push({ page_number: p.num || idx + 1, text: cleaned });
        });
      } else if (data.text) {
        const cleaned = normalizeText(data.text);
        if (cleaned) pages.push({ page_number: 1, text: cleaned });
      }

      if (!pages.length) {
        throw new Error('No extractable text found in this PDF.');
      }
      return pages;
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  const decoded = normalizeText(buffer.toString('utf-8'));
  if (!decoded) {
    throw new Error('Uploaded TXT file contains no readable text.');
  }

  const words = decoded.split(/\s+/);
  const pages: ParsedPage[] = [];
  for (let i = 0; i < words.length; i += TXT_WORDS_PER_PAGE) {
    const slice = words.slice(i, i + TXT_WORDS_PER_PAGE).join(' ').trim();
    if (slice) {
      pages.push({ page_number: Math.floor(i / TXT_WORDS_PER_PAGE) + 1, text: slice });
    }
  }
  return pages;
}

function createChunkRecord(
  chunkIndex: number,
  filename: string,
  pageNumber: number,
  documentType: string,
  content: string,
): TextChunk {
  const words = content.split(/\s+/).length;
  return {
    chunk_index: chunkIndex,
    filename,
    page_number: pageNumber,
    document_type: documentType,
    content,
    token_count: Math.max(1, Math.round(words * 1.3)),
  };
}

export function chunkParsedPages(
  pages: ParsedPage[],
  filename: string,
  documentType: string,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let idx = 0;

  for (const page of pages) {
    const paragraphs = page.text
      .split('\n\n')
      .map((p) => p.trim())
      .filter(Boolean);
    let currentWords: string[] = [];

    const flushCurrent = () => {
      if (!currentWords.length) return;
      const text = currentWords.join(' ').trim();
      chunks.push(createChunkRecord(idx++, filename, page.page_number, documentType, text));
    };

    for (const para of paragraphs) {
      const pWords = para.split(/\s+/);
      if (pWords.length > TARGET_CHUNK_WORDS) {
        flushCurrent();
        currentWords = [];

        const step = Math.max(1, TARGET_CHUNK_WORDS - CHUNK_OVERLAP_WORDS);
        let lastSlice: string[] = [];
        for (let start = 0; start < pWords.length; start += step) {
          lastSlice = pWords.slice(start, start + TARGET_CHUNK_WORDS);
          chunks.push(
            createChunkRecord(
              idx++,
              filename,
              page.page_number,
              documentType,
              lastSlice.join(' ').trim(),
            ),
          );
          if (start + TARGET_CHUNK_WORDS >= pWords.length) break;
        }
        currentWords = lastSlice.slice(-CHUNK_OVERLAP_WORDS);
        continue;
      }

      if (currentWords.length + pWords.length > TARGET_CHUNK_WORDS && currentWords.length) {
        flushCurrent();
        currentWords = [...currentWords.slice(-CHUNK_OVERLAP_WORDS), ...pWords];
      } else {
        currentWords.push(...pWords);
      }
    }

    flushCurrent();
  }

  return chunks;
}

export function classifyGapStatus(accuracyPct: number): GapStatus {
  if (accuracyPct < WEAK_THRESHOLD) return 'weak';
  if (accuracyPct < MEDIUM_THRESHOLD) return 'medium';
  return 'strong';
}

export function computePriorityScore(accuracyPct: number, examWeightage: number): number {
  const accuracyRatio = Math.max(0, Math.min(1, accuracyPct / 100));
  const weightage = Math.max(0.05, Math.min(1, examWeightage));
  return Number(((1 - accuracyRatio) * weightage).toFixed(4));
}

export function computeGapReportForUser(userId: number, attemptId?: number | null): StoredGapReport {
  const store = getStore();
  let attempts = store.quiz_attempts.filter(
    (a) => a.user_id === userId && a.status === 'completed',
  );
  if (attemptId) {
    attempts = attempts.filter((a) => a.id === attemptId);
  }
  attempts.sort((a, b) =>
    (b.completed_at ?? b.started_at).localeCompare(a.completed_at ?? a.started_at),
  );

  if (!attempts.length) {
    throw new Error('Complete at least one diagnostic quiz before generating a Gap Report.');
  }

  const attemptIds = new Set(attempts.map((a) => a.id));
  const questions = store.quiz_questions.filter((q) => attemptIds.has(q.attempt_id));
  const answerByQid = new Map(store.quiz_answers.map((ans) => [ans.question_id, ans]));
  const topicById = new Map<number, StoredTopic>(
    store.topics.filter((t) => t.user_id === userId).map((t) => [t.id, t]),
  );

  const grouped = new Map<number | null, typeof questions>();
  for (const q of questions) {
    if (!answerByQid.has(q.id)) continue;
    let bucketId = q.topic_id;
    if (bucketId !== null) {
      const parentId = topicById.get(bucketId)?.parent_topic_id;
      if (parentId) bucketId = parentId;
    }
    const list = grouped.get(bucketId) ?? [];
    list.push(q);
    grouped.set(bucketId, list);
  }

  if (!grouped.size) {
    throw new Error('No evaluated quiz answers found to analyze.');
  }

  const breakdown: StoredGapTopicItem[] = [];
  let weakCount = 0;
  let mediumCount = 0;
  let strongCount = 0;
  let totalScore = 0;
  let totalMax = 0;

  for (const [tid, qs] of grouped.entries()) {
    const topic = tid !== null ? topicById.get(tid) : undefined;
    const topicName = topic?.name ?? 'Core Study Material';
    const examWeightage = Number((topic?.exam_weightage ?? 0.25).toFixed(4));

    let tScore = 0;
    let tMax = 0;
    let correctCount = 0;
    const missedReasons: string[] = [];
    const citMap = new Map<number, StoredCitation>();

    for (const q of qs) {
      const ans = answerByQid.get(q.id)!;
      tScore += ans.score;
      tMax += ans.max_score;
      if (ans.is_correct) correctCount += 1;
      else if (ans.evaluation_reason) missedReasons.push(ans.evaluation_reason);
      for (const cit of q.citations_json) {
        if (!citMap.has(cit.chunk_id)) citMap.set(cit.chunk_id, cit);
      }
    }

    totalScore += tScore;
    totalMax += tMax;
    const accuracy = tMax > 0 ? Number(((tScore / tMax) * 100).toFixed(2)) : 0;
    const status = classifyGapStatus(accuracy);
    const priorityScore = computePriorityScore(accuracy, examWeightage);

    if (status === 'weak') weakCount += 1;
    else if (status === 'medium') mediumCount += 1;
    else strongCount += 1;

    const lead =
      status === 'weak'
        ? `Critical knowledge gap (${accuracy.toFixed(0)}% accuracy across ${qs.length} question(s), exam weightage ${(examWeightage * 100).toFixed(0)}%).`
        : status === 'medium'
          ? `Partial mastery (${accuracy.toFixed(0)}% accuracy across ${qs.length} question(s)); targeted review recommended.`
          : `Strong command (${accuracy.toFixed(0)}% accuracy across ${qs.length} question(s)); light spaced reinforcement only.`;

    breakdown.push({
      topic_id: topic?.id ?? null,
      topic_name: topicName,
      accuracy,
      status,
      exam_weightage: examWeightage,
      priority_score: priorityScore,
      questions_answered: qs.length,
      correct_count: correctCount,
      reason: missedReasons.length ? `${lead} Key diagnostic note: ${missedReasons[0]}` : lead,
      citations: Array.from(citMap.values()).slice(0, 4),
    });
  }

  breakdown.sort((a, b) => b.priority_score - a.priority_score || a.accuracy - b.accuracy);

  const overallAccuracy = totalMax > 0 ? Number(((totalScore / totalMax) * 100).toFixed(2)) : 0;
  const urgentNames = breakdown
    .filter((b) => b.status !== 'strong')
    .slice(0, 3)
    .map((b) => b.topic_name);

  const summary = urgentNames.length
    ? `Overall diagnostic accuracy is ${overallAccuracy.toFixed(1)}% (${weakCount} Weak, ${mediumCount} Medium, ${strongCount} Strong). Immediate study prescription: prioritize ${urgentNames.join(', ')}.`
    : `Overall diagnostic accuracy is ${overallAccuracy.toFixed(1)}% across all evaluated topics. Maintain mastery with short retrieval-practice reviews.`;

  const report: StoredGapReport = {
    id: nextId('gap_reports'),
    user_id: userId,
    attempt_id: attemptId ?? attempts[0].id,
    overall_accuracy: overallAccuracy,
    weak_count: weakCount,
    medium_count: mediumCount,
    strong_count: strongCount,
    topics_breakdown: breakdown,
    summary_recommendation: summary,
    created_at: nowIso(),
  };

  store.gap_reports.push(report);
  return report;
}

function buildRevisionChecklist(
  focusMode: string,
  topicName: string,
  sourceRef: string,
): string[] {
  if (focusMode === 'Deep Remediation') {
    return [
      `Open Explain Topic and review '${topicName}' concepts from ${sourceRef}.`,
      `Write concise summary notes for missed mechanisms in ${topicName}.`,
      `Complete a targeted 5-question diagnostic re-test on ${topicName}.`,
    ];
  }
  if (focusMode === 'Targeted Reinforcement') {
    return [
      `Re-read highlighted sections on '${topicName}' in ${sourceRef}.`,
      `Practice 2 short-answer explanations on ${topicName} without notes.`,
    ];
  }
  return [
    `Run a rapid active-recall check on '${topicName}' key definitions.`,
    `Verify any past-paper edge cases referencing ${sourceRef}.`,
  ];
}

export function buildRevisionPlanForUser(
  userId: number,
  daysRemaining: number,
  hoursPerDay: number,
  gapReportId?: number | null,
): StoredRevisionPlan {
  const store = getStore();
  const reports = store.gap_reports
    .filter((r) => r.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const targetReport = gapReportId ? reports.find((r) => r.id === gapReportId) : reports[0];
  if (!targetReport?.topics_breakdown.length) {
    throw new Error(
      'Generate a Gap Report from a completed diagnostic quiz before creating a revision plan.',
    );
  }

  const breakdown = [...targetReport.topics_breakdown].sort(
    (a, b) => b.priority_score - a.priority_score || a.accuracy - b.accuracy,
  );
  const totalHours = Number((daysRemaining * hoursPerDay).toFixed(2));

  const weights = breakdown.map((item) => {
    const priority = Math.max(0.05, item.priority_score);
    if (item.status === 'weak') return priority * 2.2;
    if (item.status === 'medium') return priority * 1.4;
    return Math.max(0.06, priority * 0.5);
  });
  const weightSum = weights.reduce((s, w) => s + w, 0) || 1;
  const rawHours = weights.map((w) =>
    Math.max(0.5, Math.round(((w / weightSum) * totalHours) * 2) / 2),
  );
  const scale = totalHours / (rawHours.reduce((s, h) => s + h, 0) || 1);

  const schedule: StoredRevisionTask[] = [];
  const dayLoads = new Map<number, number>();
  for (let d = 1; d <= daysRemaining; d++) dayLoads.set(d, 0);

  let taskCounter = 1;
  breakdown.forEach((item, idx) => {
    let hoursLeft = Math.max(0.5, Math.round(rawHours[idx] * scale * 2) / 2);
    const focusMode =
      item.status === 'weak'
        ? 'Deep Remediation'
        : item.status === 'medium'
          ? 'Targeted Reinforcement'
          : 'Spaced Recall';

    const sourceRef = item.citations[0]
      ? `${item.citations[0].filename} (p. ${item.citations[0].page_number})`
      : 'your uploaded study material';
    const checklist = buildRevisionChecklist(focusMode, item.topic_name, sourceRef);

    const daysOrder =
      item.status === 'strong' && daysRemaining > 2
        ? Array.from({ length: daysRemaining }, (_, i) => daysRemaining - i)
        : Array.from({ length: daysRemaining }, (_, i) => i + 1);

    for (const day of daysOrder) {
      if (hoursLeft <= 0) break;
      const load = dayLoads.get(day) ?? 0;
      const cap = Number((hoursPerDay - load).toFixed(2));
      if (cap < 0.5) continue;

      let block = Math.min(hoursLeft, cap, Math.max(1.0, Math.round((hoursPerDay / 2) * 10) / 10));
      block = Math.min(cap, Math.round(Math.max(0.5, block) * 2) / 2);

      schedule.push({
        task_id: `task-${day}-${taskCounter++}`,
        day,
        topic_id: item.topic_id,
        topic_name: item.topic_name,
        gap_status: item.status,
        priority_score: item.priority_score,
        allocated_hours: Number(block.toFixed(2)),
        focus_mode: focusMode,
        checklist,
        completed: false,
      });
      dayLoads.set(day, Number((load + block).toFixed(2)));
      hoursLeft = Number((hoursLeft - block).toFixed(2));
    }

    if (hoursLeft >= 0.5) {
      let lightestDay = 1;
      let minLoad = Infinity;
      for (const [d, load] of dayLoads.entries()) {
        if (load < minLoad) {
          minLoad = load;
          lightestDay = d;
        }
      }
      schedule.push({
        task_id: `task-${lightestDay}-${taskCounter++}`,
        day: lightestDay,
        topic_id: item.topic_id,
        topic_name: item.topic_name,
        gap_status: item.status,
        priority_score: item.priority_score,
        allocated_hours: Number(hoursLeft.toFixed(2)),
        focus_mode: focusMode,
        checklist,
        completed: false,
      });
      dayLoads.set(lightestDay, Number((minLoad + hoursLeft).toFixed(2)));
    }
  });

  schedule.sort((a, b) => a.day - b.day || b.priority_score - a.priority_score);

  for (const existing of store.revision_plans) {
    if (existing.user_id === userId && existing.is_active) {
      existing.is_active = false;
    }
  }

  const plan: StoredRevisionPlan = {
    id: nextId('revision_plans'),
    user_id: userId,
    gap_report_id: targetReport.id,
    days_remaining: daysRemaining,
    hours_per_day: hoursPerDay,
    total_hours: totalHours,
    schedule,
    completion_pct: 0,
    is_active: true,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  store.revision_plans.push(plan);
  return plan;
}

export function buildTopicMapResponse(userId: number) {
  const store = getStore();
  const userTopics = store.topics
    .filter((t) => t.user_id === userId)
    .sort((a, b) => b.exam_weightage - a.exam_weightage || a.id - b.id);

  const chunkCountByTopic = new Map<number, number>();
  for (const chunk of store.document_chunks) {
    if (chunk.user_id === userId && chunk.topic_id !== null) {
      chunkCountByTopic.set(chunk.topic_id, (chunkCountByTopic.get(chunk.topic_id) ?? 0) + 1);
    }
  }

  const subtopicsByParent = new Map<number, Array<StoredTopic & { chunk_count: number }>>();
  let totalSubtopics = 0;

  for (const topic of userTopics) {
    if (topic.parent_topic_id !== null) {
      totalSubtopics += 1;
      const list = subtopicsByParent.get(topic.parent_topic_id) ?? [];
      list.push({ ...topic, chunk_count: chunkCountByTopic.get(topic.id) ?? 0 });
      subtopicsByParent.set(topic.parent_topic_id, list);
    }
  }

  const parentNodes = userTopics
    .filter((t) => t.parent_topic_id === null)
    .map((t) => {
      const subtopics = subtopicsByParent.get(t.id) ?? [];
      const chunkCount =
        (chunkCountByTopic.get(t.id) ?? 0) +
        subtopics.reduce((acc, sub) => acc + sub.chunk_count, 0);
      return { ...t, chunk_count: chunkCount, subtopics };
    });

  const pastPapersAnalyzed = store.documents.filter(
    (d) =>
      d.user_id === userId &&
      d.document_type === 'past_paper' &&
      d.processing_status === 'indexed',
  ).length;

  return {
    topics: parentNodes,
    total_topics: parentNodes.length,
    total_subtopics: totalSubtopics,
    past_papers_analyzed: pastPapersAnalyzed,
  };
}

export function stripEmbedding(chunk: StoredChunk) {
  const { embedding: _ignored, ...rest } = chunk;
  return rest;
}
