import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, CheckSquare, Square } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { TextInput } from '../components/common/FormField';
import { ProgressBar } from '../components/common/ProgressBar';
import { PageSkeleton } from '../components/common/Skeleton';
import { GapStatusLabel } from '../components/common/StatusLabel';
import { useToast } from '../context/ToastContext';
import {
  useActiveRevisionPlanQuery,
  useGenerateRevisionPlanMutation,
  useToggleRevisionTaskMutation,
} from '../hooks/useStudyQueries';
import type { RevisionTaskItem } from '../types';
import { extractErrorMessage, formatHours } from '../utils/formatters';

export function RevisionPlanPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data: plan, isLoading } = useActiveRevisionPlanQuery();
  const generateMutation = useGenerateRevisionPlanMutation();
  const toggleMutation = useToggleRevisionTaskMutation();

  const [daysRemaining, setDaysRemaining] = useState<number>(7);
  const [hoursPerDay, setHoursPerDay] = useState<number>(2.5);

  const schedule = useMemo(
    () => (Array.isArray(plan?.schedule) ? plan.schedule : []),
    [plan?.schedule],
  );

  const { tasksByDay, sortedDays } = useMemo(() => {
    const grouped = new Map<number, RevisionTaskItem[]>();
    for (const task of schedule) {
      const existing = grouped.get(task.day) ?? [];
      existing.push(task);
      grouped.set(task.day, existing);
    }
    return {
      tasksByDay: grouped,
      sortedDays: Array.from(grouped.keys()).sort((a, b) => a - b),
    };
  }, [schedule]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await generateMutation.mutateAsync({
        days_remaining: daysRemaining,
        hours_per_day: hoursPerDay,
      });
      showToast(
        'Revision schedule created',
        'success',
        `${created.total_hours} study hours allocated across ${created.days_remaining} days.`,
      );
    } catch (err) {
      showToast('Could not generate plan', 'error', extractErrorMessage(err));
    }
  };

  const handleToggle = async (task: RevisionTaskItem) => {
    if (!plan) return;
    try {
      await toggleMutation.mutateAsync({
        planId: plan.id,
        taskId: task.task_id,
        completed: !task.completed,
      });
    } catch (err) {
      showToast('Failed to update task', 'error', extractErrorMessage(err));
    }
  };

  if (isLoading) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
          Personalized Revision Planner
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Allocates your available hours before exam day, front-loading Weak and high-weightage topics.
        </p>
      </div>

      <Card padding="lg">
        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <TextInput
            id="plan-days"
            label="Days Remaining Until Exam"
            type="number"
            min={1}
            max={180}
            required
            value={daysRemaining}
            onChange={(e) => setDaysRemaining(Number(e.target.value))}
            className="py-2 font-mono tabular-nums"
          />

          <TextInput
            id="plan-hours"
            label="Study Hours Per Day"
            type="number"
            step={0.5}
            min={0.5}
            max={16}
            required
            value={hoursPerDay}
            onChange={(e) => setHoursPerDay(Number(e.target.value))}
            className="py-2 font-mono tabular-nums"
          />

          <Button
            type="submit"
            isLoading={generateMutation.isPending}
            leftIcon={<CalendarClock className="h-4 w-4" />}
          >
            {plan ? 'Regenerate Schedule' : 'Generate Schedule'}
          </Button>
        </form>
      </Card>

      {!plan ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title="No active revision schedule"
          description="Enter your days remaining and daily study hours above after completing a diagnostic quiz and Gap Report."
          action={
            <Button variant="secondary" onClick={() => navigate('/gap-report')}>
              Check Gap Report
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <Card padding="md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Active {plan.days_remaining}-Day Study Prescription
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {plan.hours_per_day} hr/day · {plan.total_hours} total hours · {schedule.length} blocks
                </p>
              </div>
              <span className="text-sm font-mono tabular-nums font-semibold text-emerald-500">
                {plan.completion_pct.toFixed(0)}% Completed
              </span>
            </div>
            <ProgressBar value={plan.completion_pct} showValue={false} tone="emerald" />
          </Card>

          <div className="space-y-4">
            {sortedDays.map((day) => {
              const dayTasks = tasksByDay.get(day) ?? [];
              const dayHours = dayTasks.reduce((sum, t) => sum + t.allocated_hours, 0);
              return (
                <Card key={day} padding="none" className="overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] px-5 py-3">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white font-mono">
                      Day {day}
                    </h4>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatHours(dayHours)} scheduled
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {dayTasks.map((task) => {
                      const checklist = Array.isArray(task.checklist) ? task.checklist : [];
                      return (
                        <div key={task.task_id} className="px-5 py-4 flex items-start gap-3.5">
                          <button
                            type="button"
                            onClick={() => handleToggle(task)}
                            disabled={toggleMutation.isPending}
                            className="mt-0.5 text-sky-500 hover:text-sky-400 cursor-pointer shrink-0"
                            aria-label={
                              task.completed
                                ? `Mark ${task.topic_name} incomplete`
                                : `Mark ${task.topic_name} complete`
                            }
                          >
                            {task.completed ? (
                              <CheckSquare className="h-5 w-5 text-emerald-500" />
                            ) : (
                              <Square className="h-5 w-5 text-slate-400" />
                            )}
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span
                                  className={`text-sm font-semibold ${
                                    task.completed
                                      ? 'line-through text-slate-500 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {task.topic_name}
                                </span>
                                <GapStatusLabel status={task.gap_status} />
                              </div>
                              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatHours(task.allocated_hours)} · {task.focus_mode}
                              </span>
                            </div>

                            {checklist.length > 0 && (
                              <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                                {checklist.map((step, sIdx) => (
                                  <li key={sIdx} className="flex items-start gap-2">
                                    <span className="text-sky-500">–</span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
