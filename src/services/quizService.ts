import type {
  QuizAttemptTake,
  QuizGeneratePayload,
  QuizHistoryResponse,
  QuizResultResponse,
  QuizSubmitPayload,
} from '../types';
import { apiClient } from './apiClient';

export const quizService = {
  async generateQuiz(payload: QuizGeneratePayload): Promise<QuizAttemptTake> {
    const { data } = await apiClient.post<QuizAttemptTake>('/quiz/generate', payload, {
      timeout: 120000,
    });
    return data;
  },

  async getAttempt(attemptId: number): Promise<QuizAttemptTake> {
    const { data } = await apiClient.get<QuizAttemptTake>(`/quiz/${attemptId}`);
    return data;
  },

  async submitQuiz(attemptId: number, payload: QuizSubmitPayload): Promise<QuizResultResponse> {
    const { data } = await apiClient.post<QuizResultResponse>(
      `/quiz/${attemptId}/submit`,
      payload,
      { timeout: 120000 },
    );
    return data;
  },

  async getResults(attemptId: number): Promise<QuizResultResponse> {
    const { data } = await apiClient.get<QuizResultResponse>(`/quiz/${attemptId}/results`);
    return data;
  },

  async getHistory(): Promise<QuizHistoryResponse> {
    const { data } = await apiClient.get<QuizHistoryResponse>('/quiz/history');
    return data;
  },
};
