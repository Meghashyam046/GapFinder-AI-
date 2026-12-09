import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Stethoscope } from 'lucide-react';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      <div className="lg:w-5/12 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-6 py-10 lg:px-12 lg:py-14 flex flex-col justify-between">
        <div>
          <Link to="/login" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500 text-slate-950">
              <Stethoscope className="h-5 w-5" />
            </span>
            <span>GapFinder AI</span>
          </Link>

          <div className="mt-12 max-w-md">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Your diagnostic study doctor, grounded strictly in your materials.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Upload syllabi, lecture notes, textbooks, and past papers. GapFinder AI maps exam
              weightages, diagnoses weak concepts with citation-backed quizzes, and builds a
              prioritized countdown schedule.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sky-500">01</span>
            <span>Retrieval-gated RAG with page-level source citations</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sky-500">02</span>
            <span>Priority scoring via (1 − Accuracy) × Exam Weightage</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sky-500">03</span>
            <span>Personalized daily remediation plans & longitudinal tracking</span>
          </div>
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:px-12">
        <div className="w-full max-w-md animate-enter">
          <div className="mb-7">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
