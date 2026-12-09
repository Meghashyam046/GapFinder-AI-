import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TopicAccuracyPoint } from '../../types';

function getBarColor(status: string): string {
  if (status === 'weak') return '#F43F5E';
  if (status === 'strong') return '#10B981';
  return '#F59E0B';
}

export function TopicAccuracyChart({ data }: { data: TopicAccuracyPoint[] }) {
  if (!data.length) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Complete a diagnostic quiz to populate topic accuracy data.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -14, bottom: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
          <XAxis
            dataKey="topic_name"
            tick={{ fill: '#94A3B8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            interval={0}
            tickFormatter={(val: string) => (val.length > 16 ? `${val.slice(0, 15)}…` : val)}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fill: '#94A3B8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => `${v}%`}
          />
          <Tooltip
            cursor={{ fill: 'rgba(56,189,248,0.08)' }}
            contentStyle={{
              backgroundColor: '#0F172A',
              border: '1px solid #1E293B',
              borderRadius: '8px',
              color: '#F8FAFC',
              fontSize: '12px',
            }}
            formatter={(value) => [
              `${Number(value ?? 0).toFixed(1)}%`,
              'Accuracy',
            ]}
          />
          <Bar dataKey="accuracy" radius={[6, 6, 0, 0]} maxBarSize={44}>
            {data.map((entry, idx) => (
              <Cell key={`${entry.topic_name}-${idx}`} fill={getBarColor(entry.status)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
