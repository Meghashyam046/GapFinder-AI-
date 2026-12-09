import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dashboardService } from '../services/dashboardService';
import { documentService } from '../services/documentService';
import { gapReportService } from '../services/gapReportService';
import { quizService } from '../services/quizService';
import { revisionPlanService } from '../services/revisionPlanService';
import { topicService } from '../services/topicService';
import type {
  DocumentType,
  QuizGeneratePayload,
  QuizSubmitPayload,
  RevisionPlanGeneratePayload,
} from '../types';

export const QUERY_KEYS = {
  dashboard: ['dashboard', 'overview'] as const,
  progress: ['progress', 'history'] as const,
  documents: ['documents'] as const,
  topics: ['topics'] as const,
  quizHistory: ['quiz', 'history'] as const,
  quizResults: (id: number) => ['quiz', 'results', id] as const,
  latestGapReport: ['gapReports', 'latest'] as const,
  activeRevisionPlan: ['revisionPlan', 'active'] as const,
};

export function useDashboardOverview() {
  return useQuery({
    queryKey: QUERY_KEYS.dashboard,
    queryFn: () => dashboardService.getOverview(),
  });
}

export function useDocumentsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.documents,
    queryFn: () => documentService.listDocuments(),
  });
}

export function useUploadDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, documentType }: { file: File; documentType: DocumentType }) =>
      documentService.uploadDocument(file, documentType),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.documents });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
  });
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: number) => documentService.deleteDocument(documentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.documents });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.topics });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
  });
}

export function useTopicsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.topics,
    queryFn: () => topicService.listTopics(),
  });
}

export function useGenerateTopicMapMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (forceRebuild: boolean) => topicService.generateTopicMap(forceRebuild),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.topics });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
  });
}

export function useGenerateQuizMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: QuizGeneratePayload) => quizService.generateQuiz(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quizHistory });
    },
  });
}

export function useSubmitQuizMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ attemptId, payload }: { attemptId: number; payload: QuizSubmitPayload }) =>
      quizService.submitQuiz(attemptId, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quizHistory });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.quizResults(variables.attemptId) });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.latestGapReport });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.progress });
    },
  });
}

export function useLatestGapReportQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.latestGapReport,
    queryFn: () => gapReportService.getLatest(),
    retry: false,
  });
}

export function useActiveRevisionPlanQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.activeRevisionPlan,
    queryFn: () => revisionPlanService.getActivePlan(),
    retry: false,
  });
}

export function useGenerateRevisionPlanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RevisionPlanGeneratePayload) =>
      revisionPlanService.generatePlan(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.activeRevisionPlan });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
  });
}

export function useToggleRevisionTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      planId,
      taskId,
      completed,
      studyMinutes,
    }: {
      planId: number;
      taskId: string;
      completed: boolean;
      studyMinutes?: number;
    }) => revisionPlanService.toggleTask(planId, taskId, completed, studyMinutes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.activeRevisionPlan });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.progress });
    },
  });
}
