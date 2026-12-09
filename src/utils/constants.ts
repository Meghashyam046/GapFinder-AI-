import type { DocumentType } from '../types';

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api';

export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'gapfinder_access_token',
  REFRESH_TOKEN: 'gapfinder_refresh_token',
  THEME: 'gapfinder_theme',
} as const;

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  syllabus: 'Syllabus',
  notes: 'Notes',
  textbook: 'Textbook',
  past_paper: 'Past Paper',
};

export const DOCUMENT_TYPE_OPTIONS: { value: DocumentType; label: string; hint: string }[] = [
  { value: 'syllabus', label: 'Syllabus', hint: 'Course outline & exam objectives' },
  { value: 'notes', label: 'Notes', hint: 'Lecture notes & summaries' },
  { value: 'textbook', label: 'Textbook', hint: 'Chapters & reference readings' },
  { value: 'past_paper', label: 'Past Paper', hint: 'Previous exams & sample questions' },
];
