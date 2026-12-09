/** Strict TypeScript domain models matching GapFinder AI FastAPI schemas. */

export type DocumentType = 'syllabus' | 'notes' | 'textbook' | 'past_paper';
export type ProcessingStatus = 'pending' | 'indexed' | 'failed';
export type QuizDifficulty = 'diagnostic' | 'targeted' | 'mixed';
export type QuizStatus = 'in_progress' | 'completed';
export type QuestionType = 'mcq' | 'short_answer';
export type GapStatus = 'weak' | 'medium' | 'strong';

export interface User {
  id: number;
  email: string;
  full_name: string;
  target_exam: string | null;
  study_goal: string | null;
  preferred_quiz_length: number;
  is_demo: boolean;
  created_at: string;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
  target_exam?: string;
  study_goal?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ProfileUpdatePayload {
  full_name?: string;
  target_exam?: string;
  study_goal?: string;
  preferred_quiz_length?: number;
  current_password?: string;
  new_password?: string;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface AccessTokenResponse {
  access_token: string;
  token_type: string;
}

export interface DocumentItem {
  id: number;
  filename: string;
  file_type: string;
  document_type: DocumentType;
  file_size_bytes: number;
  page_count: number;
  chunk_count: number;
  processing_status: ProcessingStatus;
  error_message: string | null;
  created_at: string;
}

export interface DocumentListResponse {
  documents: DocumentItem[];
  total_count: number;
}

export interface DocumentChunkItem {
  id: number;
  document_id: number;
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
}

export interface DocumentChunksResponse {
  document: DocumentItem;
  chunks: DocumentChunkItem[];
}

export interface DeleteDocumentResponse {
  deleted_document_id: number;
  deleted_chunks_count: number;
  message: string;
}

export interface SubtopicNode {
  id: number;
  parent_topic_id: number | null;
  name: string;
  description: string | null;
  past_paper_frequency: number;
  exam_weightage: number;
  source_document_ids: number[];
  chunk_count: number;
  created_at: string;
}

export interface TopicNode extends SubtopicNode {
  subtopics: SubtopicNode[];
}

export interface TopicMapResponse {
  topics: TopicNode[];
  total_topics: number;
  total_subtopics: number;
  past_papers_analyzed: number;
}

export interface TopicCitation {
  chunk_id: number;
  filename: string;
  page_number: number;
  document_type: string;
  excerpt: string;
}

export interface TopicDetailResponse {
  topic: TopicNode;
  supporting_passages: TopicCitation[];
}

export interface Citation {
  chunk_id: number;
  filename: string;
  page_number: number;
  document_type: string;
  excerpt: string;
}

export interface QuizGeneratePayload {
  topic_id?: number | null;
  num_questions: number;
  difficulty: QuizDifficulty;
  include_short_answer: boolean;
}

export interface QuizQuestionTake {
  id: number;
  topic_id: number | null;
  topic_name: string | null;
  question_order: number;
  question_type: QuestionType;
  question_text: string;
  options: string[] | null;
  citations: Citation[];
}

export interface QuizAttemptTake {
  id: number;
  title: string;
  topic_id: number | null;
  difficulty: QuizDifficulty;
  total_questions: number;
  status: QuizStatus;
  started_at: string;
  questions: QuizQuestionTake[];
}

export interface QuizAnswerSubmitItem {
  question_id: number;
  student_answer: string;
}

export interface QuizSubmitPayload {
  answers: QuizAnswerSubmitItem[];
  study_minutes: number;
}

export interface QuizQuestionResult {
  question_id: number;
  question_order: number;
  topic_id: number | null;
  topic_name: string | null;
  question_type: QuestionType;
  question_text: string;
  options: string[] | null;
  student_answer: string;
  correct_answer: string;
  is_correct: boolean;
  score: number;
  max_score: number;
  evaluation_reason: string;
  citation_summary: string;
  citations: Citation[];
}

export interface QuizAttemptSummary {
  id: number;
  title: string;
  topic_id: number | null;
  difficulty: QuizDifficulty;
  total_questions: number;
  score: number;
  max_score: number;
  accuracy_pct: number;
  status: QuizStatus;
  started_at: string;
  completed_at: string | null;
}

export interface QuizResultResponse {
  attempt: QuizAttemptSummary;
  results: QuizQuestionResult[];
  gap_report_id: number | null;
}

export interface QuizHistoryResponse {
  attempts: QuizAttemptSummary[];
  total_count: number;
}

export interface GapTopicItem {
  topic_id: number | null;
  topic_name: string;
  accuracy: number;
  status: GapStatus;
  exam_weightage: number;
  priority_score: number;
  questions_answered: number;
  correct_count: number;
  reason: string;
  citations: Citation[];
}

export interface GapReport {
  id: number;
  attempt_id: number | null;
  overall_accuracy: number;
  weak_count: number;
  medium_count: number;
  strong_count: number;
  topics_breakdown: GapTopicItem[];
  summary_recommendation: string;
  created_at: string;
}

export interface GapReportListResponse {
  reports: GapReport[];
  total_count: number;
}

export interface RevisionPlanGeneratePayload {
  days_remaining: number;
  hours_per_day: number;
  gap_report_id?: number | null;
}

export interface RevisionTaskItem {
  task_id: string;
  day: number;
  topic_id: number | null;
  topic_name: string;
  gap_status: GapStatus | string;
  priority_score: number;
  allocated_hours: number;
  focus_mode: string;
  checklist: string[];
  completed: boolean;
}

export interface RevisionPlan {
  id: number;
  gap_report_id: number | null;
  days_remaining: number;
  hours_per_day: number;
  total_hours: number;
  schedule: RevisionTaskItem[];
  completion_pct: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExplainTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ExplainRequestPayload {
  question: string;
  topic_id?: number | null;
  document_id?: number | null;
  history: ExplainTurn[];
}

export interface ExplainResponse {
  answer: string;
  key_takeaways: string[];
  citations: Citation[];
  retrieved_chunk_count: number;
  topic_name: string | null;
}

export interface DashboardKpis {
  average_score_pct: number;
  total_quizzes: number;
  total_documents: number;
  total_topics: number;
  weak_topics_count: number;
  medium_topics_count: number;
  strong_topics_count: number;
  revision_completion_pct: number;
  total_study_minutes: number;
}

export interface TopicAccuracyPoint {
  topic_id: number | null;
  topic_name: string;
  accuracy: number;
  status: string;
  exam_weightage: number;
  priority_score: number;
}

export interface ImprovementPoint {
  date_label: string;
  recorded_at: string;
  accuracy: number;
  study_minutes: number;
  revision_completion_pct: number;
  topic_name: string | null;
}

export interface DashboardOverview {
  kpis: DashboardKpis;
  topic_accuracies: TopicAccuracyPoint[];
  improvement_series: ImprovementPoint[];
  recent_quizzes: QuizAttemptSummary[];
  latest_gap_report_id: number | null;
  active_revision_plan_id: number | null;
}

export interface ProgressHistoryResponse {
  history: ImprovementPoint[];
  total_study_minutes: number;
  average_accuracy: number;
}

export interface ApiErrorBody {
  detail?: string;
  error_code?: string;
}
