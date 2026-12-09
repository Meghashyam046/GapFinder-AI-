import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileUp,
} from 'lucide-react';
import { ImprovementTrendChart } from '../components/charts/ImprovementTrendChart';
import { TopicAccuracyChart } from '../components/charts/TopicAccuracyChart';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { ProgressBar } from '../components/common/ProgressBar';
import { PageSkeleton } from '../components/common/Skeleton';
import { useDashboardOverview } from '../hooks/useStudyQueries';
import { formatDateShort, formatStudyMinutes } from '../utils/formatters';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useDashboardOverview();

  if (isLoading) {
    return <PageSkeleton />;
  }

  if (isError || !data) {
    return (
      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="Could not load dashboard metrics"
        description="Verify the backend server is running and try refreshing."
      />
    );
  }

  const { kpis } = data;
  const topicAccuracies = Array.isArray(data.topic_accuracies) ? data.topic_accuracies : [];
  const improvementSeries = Array.isArray(data.improvement_series) ? data.improvement_series : [];
  const recentQuizzes = Array.isArray(data.recent_quizzes) ? data.recent_quizzes : [];
  const hasAnyMaterials = kpis.total_documents > 0;

  const quickActions = [
    { path: '/upload', label: 'Upload Study Materials', icon: <FileUp className="h-4 w-4 text-sky-500" /> },
    { path: '/topics', label: 'Inspect Syllabus Topic Map', icon: <BookOpen className="h-4 w-4 text-sky-500" /> },
    { path: '/gap-report', label: 'Open Latest Gap Report', icon: <Activity className="h-4 w-4 text-sky-500" /> },
    { path: '/explain', label: 'Explain Weak Topic (RAG)', icon: <CalendarClock className="h-4 w-4 text-sky-500" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Average Quiz Accuracy
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.average_score_pct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpis.total_quizzes} completed {kpis.total_quizzes === 1 ? 'diagnostic' : 'diagnostics'}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Topic Gap Breakdown
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.weak_topics_count} Weak
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {kpis.medium_topics_count} Medium · {kpis.strong_topics_count} Strong
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Revision Progress
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.revision_completion_pct.toFixed(0)}%
          </p>
          <div className="mt-2.5">
            <ProgressBar
              value={kpis.revision_completion_pct}
              showValue={false}
              tone="emerald"
            />
          </div>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Logged Study Time
          </p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatStudyMinutes(kpis.total_study_minutes)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {kpis.total_documents} Docs · {kpis.total_topics} Topics
          </p>
        </Card>
      </div>

      {!hasAnyMaterials && (
        <EmptyState
          icon={<FileUp className="h-5 w-5" />}
          title="Begin your clinical study diagnosis"
          description="Upload your syllabus, lecture notes, textbooks, or past papers. GapFinder AI will extract your topic map and build grounded diagnostic quizzes."
          action={
            <Button onClick={() => navigate('/upload')} leftIcon={<FileUp className="h-4 w-4" />}>
              Upload First Material
            </Button>
          }
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Topic Accuracy
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Weak (&lt;50%) · Medium (50–79%) · Strong (80%+)
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/gap-report')}
              leftIcon={<Activity className="h-3.5 w-3.5" />}
            >
              Gap Report
            </Button>
          </div>
          <TopicAccuracyChart data={topicAccuracies} />
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Improvement Curve
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accuracy progression across diagnostic checkpoints
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/revision-plan')}
              leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
            >
              Revision Plan
            </Button>
          </div>
          <ImprovementTrendChart data={improvementSeries} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Quiz History
            </h2>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/quiz')}
              leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
            >
              Take Diagnostic
            </Button>
          </div>

          {!recentQuizzes.length ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No quiz attempts yet. Start a diagnostic quiz once your materials are indexed.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Assessment</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-3 text-right">Accuracy</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
                  {recentQuizzes.map((attempt) => (
                    <tr
                      key={attempt.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {attempt.title}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {attempt.score.toFixed(1)}/{attempt.max_score.toFixed(0)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {attempt.accuracy_pct.toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateShort(attempt.completed_at ?? attempt.started_at)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              attempt.status === 'completed'
                                ? `/quiz/result/${attempt.id}`
                                : `/quiz?attemptId=${attempt.id}`,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          <span>{attempt.status === 'completed' ? 'Review' : 'Resume'}</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Diagnostic Workflow
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Jump directly to any stage of your study cycle.
          </p>

          <div className="mt-4 space-y-2.5">
            {quickActions.map((action) => (
              <button
                key={action.path}
                type="button"
                onClick={() => navigate(action.path)}
                className="w-full flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] px-3.5 py-2.5 text-left text-sm hover:border-sky-500/60 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5 font-medium">
                  {action.icon}
                  {action.label}
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
