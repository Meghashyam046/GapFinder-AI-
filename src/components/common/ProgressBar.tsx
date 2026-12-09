interface ProgressBarProps {
  value: number;
  max?: number;
  label?: string;
  tone?: 'sky' | 'emerald' | 'amber' | 'rose';
  showValue?: boolean;
}

const TONE_MAP = {
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
};

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = 'sky',
  showValue = true,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));

  return (
    <div className="w-full">
      {(label || showValue) && (
        <div className="mb-1.5 flex items-center justify-between text-xs">
          {label ? (
            <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
          ) : (
            <span />
          )}
          {showValue && (
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
              {pct.toFixed(0)}%
            </span>
          )}
        </div>
      )}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${TONE_MAP[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
