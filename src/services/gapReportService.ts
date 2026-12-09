import type { GapReport, GapReportListResponse } from '../types';
import { apiClient } from './apiClient';

export const gapReportService = {
  async getLatest(): Promise<GapReport> {
    const { data } = await apiClient.get<GapReport>('/gap-reports/latest');
    return data;
  },

  async listReports(): Promise<GapReportListResponse> {
    const { data } = await apiClient.get<GapReportListResponse>('/gap-reports');
    return data;
  },

  async getReport(reportId: number): Promise<GapReport> {
    const { data } = await apiClient.get<GapReport>(`/gap-reports/${reportId}`);
    return data;
  },

  async generateReport(attemptId?: number): Promise<GapReport> {
    const { data } = await apiClient.post<GapReport>('/gap-reports/generate', {
      attempt_id: attemptId ?? null,
    });
    return data;
  },
};
