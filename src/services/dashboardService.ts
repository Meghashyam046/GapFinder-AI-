import type { DashboardOverview, ProgressHistoryResponse } from '../types';
import { apiClient } from './apiClient';

export const dashboardService = {
  async getOverview(): Promise<DashboardOverview> {
    const { data } = await apiClient.get<DashboardOverview>('/dashboard/overview');
    return data;
  },

  async getProgressHistory(): Promise<ProgressHistoryResponse> {
    const { data } = await apiClient.get<ProgressHistoryResponse>('/progress/history');
    return data;
  },
};
