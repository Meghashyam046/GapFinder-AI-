import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardCheck, Clock, Play } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { SelectField } from '../components/common/FormField';
import { ProgressBar } from '../components/common/ProgressBar';
import { Skeleton } from '../components/common/Skeleton';
import { QuestionCard } from '../components/quiz/QuestionCard';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../hooks/useAuth';
import {
  useGenerateQuizMutation,
  useSubmitQuizMutation,
  useTopicsQuery,
} from '../hooks/useStudyQueries';
import { quizService } from '../services/quizService';
import type { QuizAttemptTake, QuizDifficulty } from '../types';
import { extractErrorMessage } from '../utils/formatters';

export function QuizPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialTopicParam = searchParams.get('topicId');
  const resumeAttemptParam = searchParams.get('attemptId');

  const { data: topicMap } = useTopicsQuery();
  const generateQuizMutation = useGenerateQuizMutation();
  const submitQuizMutation = useSubmitQuizMutation();

  const [selectedTopicId, setSelectedTopicId] = useState<string>(initialTopicParam ?? '');
  const [numQuestions, setNumQuestions] = useState<number>(user?.preferred_quiz_length ?? 6);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('diagnostic');
  const [includeShortAnswer, setIncludeShortAnswer] = useState<boolean>(true);

  const [activeAttempt, setActiveAttempt] = useState<QuizAttemptTake | null>(null);
  const [loadingAttempt, setLoadingAttempt] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!resumeAttemptParam) return;
    const id = Number(resumeAttemptParam);
    if (!Number.isFinite(id) || id <= 0) return;

    setLoadingAttempt(true);
    quizService
      .getAttempt(id)
      .then((attempt) => {
        if (!attempt || !Array.isArray(attempt.questions)) {
          showToast('Could not load quiz attempt', 'error', 'Received an invalid quiz payload.');
          return;
        }
        if (attempt.status === 'completed') {
          navigate(`/quiz/result/${attempt.id}`, { replace: true });
          return;
        }
        setActiveAttempt(attempt);
      })
      .catch((err) => {
        showToast('Could not load quiz attempt', 'error', extractErrorMessage(err));
      })
      .finally(() => setLoadingAttempt(false));
  }, [resumeAttemptParam, navigate, showToast]);

  useEffect(() => {
    if (!activeAttempt) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt]);

  const handleGenerateQuiz = async () => {
    try {
      const attempt = await generateQuizMutation.mutateAsync({
        topic_id: selectedTopicId ? Number(selectedTopicId) : null,
        num_questions: numQuestions,
        difficulty,
        include_short_answer: includeShortAnswer,
      });
      if (!attempt || !Array.isArray(attempt.questions)) {
        throw new Error('Quiz generator returned an incomplete payload without questions.');
      }
      setAnswers({});
      setElapsedSeconds(0);
      setActiveAttempt(attempt);
      showToast('Diagnostic quiz ready', 'success', `${attempt.total_questions} grounded questions generated.`);
    } catch (err) {
      showToast('Quiz generation failed', 'error', extractErrorMessage(err));
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeAttempt) return;
    const activeQuestions = Array.isArray(activeAttempt.questions) ? activeAttempt.questions : [];
    try {
      const result = await submitQuizMutation.mutateAsync({
        attemptId: activeAttempt.id,
        payload: {
          answers: activeQuestions.map((q) => ({
            question_id: q.id,
            student_answer: answers[q.id] ?? '',
          })),
          study_minutes: Math.max(1, Math.round(elapsedSeconds / 60)),
        },
      });
      showToast(
        'Diagnostic complete',
        'success',
        `Score ${result.attempt.accuracy_pct.toFixed(0)}% · Gap Report updated.`,
      );
      navigate(`/quiz/result/${activeAttempt.id}`);
    } catch (err) {
      showToast('Submission failed', 'error', extractErrorMessage(err));
    }
  };

  if (loadingAttempt) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (activeAttempt) {
    const questions = Array.isArray(activeAttempt.questions) ? activeAttempt.questions : [];
    const answeredCount = questions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    const totalCount = activeAttempt.total_questions ?? questions.length;

    return (
      <div className="space-y-6">
        <Card padding="md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {activeAttempt.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {answeredCount} of {totalCount} answered · Grounded RAG questions
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-sky-500" />
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
              <Button onClick={handleSubmitQuiz} isLoading={submitQuizMutation.isPending}>
                Submit & Run Gap Analysis
              </Button>
            </div>
          </div>
          <div className="mt-4">
            <ProgressBar
              value={answeredCount}
              max={Math.max(1, totalCount)}
              showValue={false}
              tone="sky"
            />
          </div>
        </Card>

        <div className="space-y-4">
          {questions.map((question) => (
            <QuestionCard
              key={question.id}
              question={question}
              value={answers[question.id] ?? ''}
              onChange={(val) => setAnswers((prev) => ({ ...prev, [question.id]: val }))}
            />
          ))}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            variant="secondary"
            onClick={() => setActiveAttempt(null)}
            disabled={submitQuizMutation.isPending}
          >
            Cancel Session
          </Button>
          <Button onClick={handleSubmitQuiz} isLoading={submitQuizMutation.isPending}>
            Submit & Generate Gap Report
          </Button>
        </div>
      </div>
    );
  }

  const parentTopics = topicMap?.topics ?? [];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
          Configure Diagnostic Quiz
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Questions are retrieved strictly from your uploaded documents with verified page citations.
        </p>
      </div>

      <Card padding="lg" className="space-y-5">
        <SelectField
          id="quiz-topic"
          label="Syllabus Scope"
          value={selectedTopicId}
          onChange={(e) => setSelectedTopicId(e.target.value)}
        >
          <option value="">Full Syllabus Diagnostic (All Indexed Topics)</option>
          {parentTopics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.name} ({(topic.exam_weightage * 100).toFixed(0)}% weight)
            </option>
          ))}
        </SelectField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="quiz-count"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Number of Questions ({numQuestions})
            </label>
            <input
              id="quiz-count"
              type="range"
              min={3}
              max={15}
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[11px] font-mono text-slate-500">
              <span>3</span>
              <span>9</span>
              <span>15</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Assessment Mode
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B1120] p-1">
              {(['diagnostic', 'targeted', 'mixed'] as QuizDifficulty[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDifficulty(mode)}
                  className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                    difficulty === mode
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeShortAnswer}
            onChange={(e) => setIncludeShortAnswer(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-sky-500 focus:ring-sky-500"
          />
          <span>Include Short Answer explanations alongside Multiple Choice questions</span>
        </label>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ClipboardCheck className="h-4 w-4 text-sky-500" />
            Auto-generates an updated Gap Report upon submission
          </span>
          <Button
            onClick={handleGenerateQuiz}
            isLoading={generateQuizMutation.isPending}
            leftIcon={<Play className="h-4 w-4" />}
          >
            Generate Grounded Quiz
          </Button>
        </div>
      </Card>
    </div>
  );
}
