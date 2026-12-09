import type { QuizQuestionTake } from '../../types';
import { Card } from '../common/Card';
import { CitationList } from '../common/CitationList';

interface QuestionCardProps {
  question: QuizQuestionTake;
  value: string;
  onChange: (answer: string) => void;
}

export function QuestionCard({ question, value, onChange }: QuestionCardProps) {
  return (
    <Card padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-sky-500 tabular-nums">
            Question {question.question_order}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {question.question_type === 'mcq' ? 'Multiple Choice' : 'Short Answer'}
          </span>
          {question.topic_name && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                {question.topic_name}
              </span>
            </>
          )}
        </div>
      </div>

      <h3 className="mt-3 text-base font-medium leading-relaxed text-slate-900 dark:text-white">
        {question.question_text}
      </h3>

      {question.question_type === 'mcq' && question.options ? (
        <div className="mt-4 space-y-2.5">
          {question.options.map((option, idx) => {
            const selected = value === option;
            const letter = String.fromCharCode(65 + idx);
            return (
              <button
                key={`${question.id}-opt-${idx}`}
                type="button"
                onClick={() => onChange(option)}
                className={`w-full flex items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors cursor-pointer ${
                  selected
                    ? 'border-sky-500 bg-sky-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1424] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-mono font-semibold ${
                    selected
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {letter}
                </span>
                <span className="leading-relaxed">{option}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-4">
          <label
            htmlFor={`q-${question.id}-input`}
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
          >
            Your Grounded Explanation
          </label>
          <textarea
            id={`q-${question.id}-input`}
            rows={4}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Write a clear, concise explanation grounded in your study materials..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>
      )}

      <CitationList citations={question.citations} compact />
    </Card>
  );
}
