import type { RevisionPlan, RevisionPlanGeneratePayload } from '../types';
import { apiClient } from './apiClient';

export const revisionPlanService = {
  async getActivePlan(): Promise<RevisionPlan> {
    const { data } = await apiClient.get<RevisionPlan>('/revision-plan/active');
    return data;
  },

  async generatePlan(payload: RevisionPlanGeneratePayload): Promise<RevisionPlan> {
    const { data } = await apiClient.post<RevisionPlan>('/revision-plan/generate', payload);
    return data;
  },

  async toggleTask(
    planId: number,
    taskId: string,
    completed: boolean,
    studyMinutes?: number,
  ): Promise<RevisionPlan> {
    const { data } = await apiClient.patch<RevisionPlan>(
      `/revision-plan/${planId}/tasks/${encodeURIComponent(taskId)}`,
      {
        completed,
        study_minutes: studyMinutes ?? null,
      },
    );
    return data;
  },
};
