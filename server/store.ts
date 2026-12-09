import fs from 'node:fs';
import path from 'node:path';

export type DocumentType = 'syllabus' | 'notes' | 'textbook' | 'past_paper';
export type ProcessingStatus = 'pending' | 'indexed' | 'failed';
export type QuizDifficulty = 'diagnostic' | 'targeted' | 'mixed';
export type QuizStatus = 'in_progress' | 'completed';
export type QuestionType = 'mcq' | 'short_answer';
export type GapStatus = 'weak' | 'medium' | 'strong';

export interface StoredUser {
  id: number;
  email: string;
  full_name: string;
  hashed_password: string;
  target_exam: string | null;
  study_goal: string | null;
  preferred_quiz_length: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoredDocument {
  id: number;
  user_id: number;
  filename: string;
  stored_path: string;
  file_type: string;
  document_type: DocumentType;
  file_size_bytes: number;
  page_count: number;
  chunk_count: number;
  processing_status: ProcessingStatus;
  error_message: string | null;
  created_at: string;
}

export interface StoredChunk {
  id: number;
  document_id: number;
  user_id: number;
  topic_id: number | null;
  chroma_id: string;
  filename: string;
  page_number: number;
  document_type: string;
  topic_name: string | null;
  subtopic_name: string | null;
  chunk_index: number;
  content: string;
  token_count: number;
  embedding: number[];
  created_at: string;
}

export interface StoredTopic {
  id: number;
  user_id: number;
  parent_topic_id: number | null;
  name: string;
  description: string | null;
  past_paper_frequency: number;
  exam_weightage: number;
  source_document_ids: number[];
  created_at: string;
}

export interface StoredCitation {
  chunk_id: number;
  filename: string;
  page_number: number;
  document_type: string;
  excerpt: string;
}

export interface StoredQuizAttempt {
  id: number;
  user_id: number;
  topic_id: number | null;
  title: string;
  difficulty: QuizDifficulty;
  total_questions: number;
  score: number;
  max_score: number;
  accuracy_pct: number;
  status: QuizStatus;
  started_at: string;
  completed_at: string | null;
}

export interface StoredQuizQuestion {
  id: number;
  attempt_id: number;
  topic_id: number | null;
  question_order: number;
  question_type: QuestionType;
  question_text: string;
  options_json: string[] | null;
  correct_answer: string;
  rubric: string | null;
  citations_json: StoredCitation[];
}

export interface StoredQuizAnswer {
  id: number;
  attempt_id: number;
  question_id: number;
  student_answer: string;
  is_correct: boolean;
  score: number;
  max_score: number;
  evaluation_reason: string;
  citation_summary: string;
  answered_at: string;
}

export interface StoredGapTopicItem {
  topic_id: number | null;
  topic_name: string;
  accuracy: number;
  status: GapStatus;
  exam_weightage: number;
  priority_score: number;
  questions_answered: number;
  correct_count: number;
  reason: string;
  citations: StoredCitation[];
}

export interface StoredGapReport {
  id: number;
  user_id: number;
  attempt_id: number | null;
  overall_accuracy: number;
  weak_count: number;
  medium_count: number;
  strong_count: number;
  topics_breakdown: StoredGapTopicItem[];
  summary_recommendation: string;
  created_at: string;
}

export interface StoredRevisionTask {
  task_id: string;
  day: number;
  topic_id: number | null;
  topic_name: string;
  gap_status: GapStatus;
  priority_score: number;
  allocated_hours: number;
  focus_mode: string;
  checklist: string[];
  completed: boolean;
}

export interface StoredRevisionPlan {
  id: number;
  user_id: number;
  gap_report_id: number | null;
  days_remaining: number;
  hours_per_day: number;
  total_hours: number;
  schedule: StoredRevisionTask[];
  completion_pct: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoredProgressHistory {
  id: number;
  user_id: number;
  attempt_id: number | null;
  topic_id: number | null;
  recorded_accuracy: number;
  study_minutes: number;
  revision_completion_pct: number;
  recorded_at: string;
}

export interface StoreData {
  counters: Record<string, number>;
  users: StoredUser[];
  documents: StoredDocument[];
  document_chunks: StoredChunk[];
  topics: StoredTopic[];
  quiz_attempts: StoredQuizAttempt[];
  quiz_questions: StoredQuizQuestion[];
  quiz_answers: StoredQuizAnswer[];
  gap_reports: StoredGapReport[];
  revision_plans: StoredRevisionPlan[];
  progress_history: StoredProgressHistory[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'gapfinder_store.json');
export const UPLOAD_ROOT_DIR = path.join(DATA_DIR, 'uploads');

function createEmptyStore(): StoreData {
  return {
    counters: {
      users: 0,
      documents: 0,
      document_chunks: 0,
      topics: 0,
      quiz_attempts: 0,
      quiz_questions: 0,
      quiz_answers: 0,
      gap_reports: 0,
      revision_plans: 0,
      progress_history: 0,
    },
    users: [],
    documents: [],
    document_chunks: [],
    topics: [],
    quiz_attempts: [],
    quiz_questions: [],
    quiz_answers: [],
    gap_reports: [],
    revision_plans: [],
    progress_history: [],
  };
}

let cachedStore: StoreData | null = null;
let dirsInitialized = false;

function ensureDataDirs(): void {
  if (dirsInitialized) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_ROOT_DIR, { recursive: true });
  dirsInitialized = true;
}

export function getStore(): StoreData {
  if (cachedStore) return cachedStore;

  ensureDataDirs();

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      const base = createEmptyStore();
      cachedStore = {
        ...base,
        ...parsed,
        counters: { ...base.counters, ...(parsed.counters ?? {}) },
      };
      return cachedStore;
    } catch {
      cachedStore = createEmptyStore();
      saveStore();
      return cachedStore;
    }
  }

  cachedStore = createEmptyStore();
  saveStore();
  return cachedStore;
}

export function saveStore(): void {
  if (!cachedStore) return;
  ensureDataDirs();
  const tempPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(cachedStore, null, 2), 'utf-8');
  fs.renameSync(tempPath, STORE_PATH);
}

export function nextId(table: keyof StoreData['counters']): number {
  const store = getStore();
  store.counters[table] = (store.counters[table] ?? 0) + 1;
  return store.counters[table];
}

export function nowIso(): string {
  return new Date().toISOString();
}
