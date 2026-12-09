import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  CalendarClock,
  ClipboardCheck,
  MessageSquareQuote,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { CitationList } from '../components/common/CitationList';
import { EmptyState } from '../components/common/EmptyState';
import { ProgressBar } from '../components/common/ProgressBar';
import { PageSkeleton } from '../components/common/Skeleton';
import { GapStatusLabel } from '../components/common/StatusLabel';
import { useToast } from '../context/ToastContext';
import { QUERY_KEYS, useLatestGapReportQuery } from '../hooks/useStudyQueries';
import { gapReportService } from '../services/gapReportService';
import type { GapStatus } from '../types';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

type FilterTab = 'all' | GapStatus;

export function GapReportPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const { data: report, isLoading, isError } = useLatestGapReportQuery();

  const [filter, setFilter] = useState<FilterTab>('all');
  const [regenerating, setRegenerating] = useState(false);

  const breakdown = useMemo(
    () => (Array.isArray(report?.topics_breakdown) ? report.topics_breakdown : []),
    [report?.topics_breakdown],
  );

  const filteredTopics = useMemo(
    () => breakdown.filter((item) => (filter === 'all' ? true : item.status === filter)),
    [breakdown, filter],
  );

  const handleRegenerateCumulative = async () => {
    setRegenerating(true);
    try {
      await gapReportService.generateReport();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.latestGapReport }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard }),
      ]);
      showToast('Cumulative Gap Report updated', 'success');
    } catch (err) {
      showToast('Could not generate Gap Report', 'error', extractErrorMessage(err));
    } finally {
      setRegenerating(false);
    }
  };

  if (isLoading) {
    return <PageSkeleton />;
  }

  if (isError || !report) {
    return (
      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="No Gap Report generated yet"
        description="Complete at least one diagnostic quiz so GapFinder AI can classify your Weak, Medium, and Strong topics and compute exam priority scores."
        action={
          <Button onClick={() => navigate('/quiz')} leftIcon={<ClipboardCheck className="h-4 w-4" />}>
            Take Diagnostic Quiz
          </Button>
        }
      />
    );
  }

  const filterTabs: { id: FilterTab; label: string }[] = [
    { id: 'all', label: `All (${breakdown.length})` },
    { id: 'weak', label: `Weak (${report.weak_count})` },
    { id: 'medium', label: `Medium (${report.medium_count})` },
    { id: 'strong', label: `Strong (${report.strong_count})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Diagnostic Gap Report
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Generated {formatDateTime(report.created_at)} · Priority = (1 − Accuracy) × Exam Weightage
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            isLoading={regenerating}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={handleRegenerateCumulative}
          >
            Recompute Cumulative
          </Button>
          <Button
            size="sm"
            leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
            onClick={() => navigate('/revision-plan')}
          >
            Build Revision Plan
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card padding="sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overall Accuracy</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-sky-500">
            {report.overall_accuracy.toFixed(1)}%
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Weak (&lt;50%)</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-rose-500">
            {report.weak_count}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Medium (50–79%)</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-500">
            {report.medium_count}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Strong (80%+)</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-500">
            {report.strong_count}
          </p>
        </Card>
      </div>

      <Card padding="md">
        <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
          Clinical Summary Prescription
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          {report.summary_recommendation}
        </p>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0F172A] p-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {filteredTopics.map((item, idx) => {
          const tone =
            item.status === 'weak' ? 'rose' : item.status === 'strong' ? 'emerald' : 'amber';
          return (
            <Card key={`${item.topic_name}-${idx}`} padding="lg">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {item.topic_name}
                    </h3>
                    <GapStatusLabel status={item.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>Accuracy {item.accuracy.toFixed(0)}%</span>
                    <span aria-hidden="true">·</span>
                    <span>Exam Weightage {(item.exam_weightage * 100).toFixed(0)}%</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-sky-600 dark:text-sky-400 font-semibold">
                      Priority {item.priority_score.toFixed(3)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.correct_count}/{item.questions_answered} correct
                    </span>
                  </div>

                  <div className="max-w-md pt-1">
                    <ProgressBar value={item.accuracy} showValue={false} tone={tone} />
                  </div>

                  <p className="pt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {item.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<MessageSquareQuote className="h-3.5 w-3.5" />}
                    onClick={() =>
                      navigate(
                        item.topic_id
                          ? `/explain?topicId=${item.topic_id}`
                          : `/explain?q=${encodeURIComponent(item.topic_name)}`,
                      )
                    }
                  >
                    Explain Topic
                  </Button>
                  {item.topic_id && (
                    <Button
                      size="sm"
                      leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                      onClick={() => navigate(`/quiz?topicId=${item.topic_id}`)}
                    >
                      Re-Test
                    </Button>
                  )}
                </div>
              </div>

              <CitationList citations={item.citations ?? []} compact />
            </Card>
          );
        })}
      </div>
    </div>
  );
}
