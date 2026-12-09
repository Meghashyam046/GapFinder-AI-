import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowLeft, ClipboardCheck } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { PageSkeleton } from '../components/common/Skeleton';
import { EvaluationBreakdown } from '../components/quiz/EvaluationBreakdown';
import { QUERY_KEYS } from '../hooks/useStudyQueries';
import { quizService } from '../services/quizService';
import { formatDateTime } from '../utils/formatters';

export function QuizResultPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const numericId = Number(attemptId);

  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEYS.quizResults(numericId),
    queryFn: () => quizService.getResults(numericId),
    enabled: Number.isFinite(numericId) && numericId > 0,
  });

  if (isLoading) {
    return <PageSkeleton />;
  }

  if (isError || !data) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="h-5 w-5" />}
        title="Quiz evaluation not found"
        description="This quiz attempt could not be loaded or has not been submitted yet."
        action={<Button onClick={() => navigate('/quiz')}>Return to Diagnostic Quiz</Button>}
      />
    );
  }

  const { attempt } = data;
  const results = Array.isArray(data.results) ? data.results : [];
  const correctCount = results.filter((r) => r.is_correct).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate('/dashboard')}
        >
          Back to Dashboard
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => navigate('/quiz')}>
            New Quiz
          </Button>
          <Button
            leftIcon={<Activity className="h-4 w-4" />}
            onClick={() => navigate('/gap-report')}
          >
            View Gap Report
          </Button>
        </div>
      </div>

      <Card padding="lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
              {attempt.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Completed {formatDateTime(attempt.completed_at)} · Grounded RAG evaluation
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums">
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Score
              </span>
              <span className="text-lg font-semibold text-slate-900 dark:text-white">
                {attempt.score.toFixed(1)} / {attempt.max_score.toFixed(0)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Accuracy
              </span>
              <span className="text-lg font-semibold text-sky-500">
                {attempt.accuracy_pct.toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Correct Items
              </span>
              <span className="text-lg font-semibold text-slate-900 dark:text-white">
                {correctCount} / {results.length}
              </span>
            </div>
          </div>
        </div>
      </Card>

      <EvaluationBreakdown results={results} />
    </div>
  );
}
