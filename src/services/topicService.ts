import type { TopicDetailResponse, TopicMapResponse } from '../types';
import { apiClient } from './apiClient';

export const topicService = {
  async listTopics(): Promise<TopicMapResponse> {
    const { data } = await apiClient.get<TopicMapResponse>('/topics');
    return data;
  },

  async generateTopicMap(forceRebuild = true): Promise<TopicMapResponse> {
    const { data } = await apiClient.post<TopicMapResponse>(
      '/topics/generate',
      { force_rebuild: forceRebuild },
      { timeout: 120000 },
    );
    return data;
  },

  async getTopicDetail(topicId: number): Promise<TopicDetailResponse> {
    const { data } = await apiClient.get<TopicDetailResponse>(`/topics/${topicId}`);
    return data;
  },
};
