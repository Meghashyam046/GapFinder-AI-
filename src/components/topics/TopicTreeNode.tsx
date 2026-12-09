import { useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardCheck, Eye, MessageSquareQuote } from 'lucide-react';
import type { TopicNode } from '../../types';
import { Button } from '../common/Button';
import { Card } from '../common/Card';

interface TopicTreeNodeProps {
  topic: TopicNode;
  onInspect: (topicId: number) => void;
  onQuizTopic: (topicId: number) => void;
  onExplainTopic: (topicId: number) => void;
}

export function TopicTreeNode({
  topic,
  onInspect,
  onQuizTopic,
  onExplainTopic,
}: TopicTreeNodeProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 bg-white dark:bg-[#111827]">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-0.5 rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={expanded ? 'Collapse subtopics' : 'Expand subtopics'}
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {topic.name}
            </h3>
            {topic.description && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {topic.description}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400 font-medium">
                Weightage {(topic.exam_weightage * 100).toFixed(0)}%
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Past Paper Hits: {topic.past_paper_frequency}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {topic.subtopics.length} Subtopics
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{topic.chunk_count} Indexed Chunks</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => onInspect(topic.id)}
          >
            Sources
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<MessageSquareQuote className="h-3.5 w-3.5" />}
            onClick={() => onExplainTopic(topic.id)}
          >
            Explain
          </Button>
          <Button
            size="sm"
            leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
            onClick={() => onQuizTopic(topic.id)}
          >
            Quiz Topic
          </Button>
        </div>
      </div>

      {expanded && topic.subtopics.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1424] divide-y divide-slate-200/80 dark:divide-slate-800/70">
          {topic.subtopics.map((sub) => (
            <div
              key={sub.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3 pl-12"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {sub.name}
                </p>
                {sub.description && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {sub.description}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                <span>{(sub.exam_weightage * 100).toFixed(0)}% weight</span>
                <span aria-hidden="true">·</span>
                <span>{sub.chunk_count} chunks</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
