import { CheckCircle2, XCircle } from 'lucide-react';
import type { QuizQuestionResult } from '../../types';
import { Card } from '../common/Card';
import { CitationList } from '../common/CitationList';

export function EvaluationBreakdown({ results }: { results: QuizQuestionResult[] }) {
  return (
    <div className="space-y-4">
      {results.map((item) => (
        <Card key={item.question_id} padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                Q{item.question_order}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.question_type === 'mcq' ? 'MCQ' : 'Short Answer'}</span>
              {item.topic_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.topic_name}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                Score {item.score.toFixed(1)} / {item.max_score.toFixed(1)}
              </span>
              {item.is_correct ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Correct
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <XCircle className="h-3.5 w-3.5" />
                  Needs Review
                </span>
              )}
            </div>
          </div>

          <h4 className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
            {item.question_text}
          </h4>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] p-3">
              <span className="block font-medium text-slate-500 dark:text-slate-400 mb-1">
                Your Answer
              </span>
              <p className="text-slate-900 dark:text-slate-100">
                {item.student_answer.trim() || 'No answer submitted'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] p-3">
              <span className="block font-medium text-slate-500 dark:text-slate-400 mb-1">
                Reference Answer
              </span>
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                {item.correct_answer}
              </p>
            </div>
          </div>

          <div className="mt-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              Diagnostic Reason:{' '}
            </span>
            {item.evaluation_reason}
          </div>

          <CitationList citations={item.citations} compact />
        </Card>
      ))}
    </div>
  );
}
