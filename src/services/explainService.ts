import type { ExplainRequestPayload, ExplainResponse } from '../types';
import { apiClient } from './apiClient';

export const explainService = {
  async explainTopic(payload: ExplainRequestPayload): Promise<ExplainResponse> {
    const { data } = await apiClient.post<ExplainResponse>('/explain', payload, {
      timeout: 90000,
    });
    return data;
  },
};
