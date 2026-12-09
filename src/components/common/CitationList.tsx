import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import type { Citation } from '../../types';
import { DOCUMENT_TYPE_LABELS } from '../../utils/constants';

interface CitationListProps {
  citations: Citation[];
  defaultExpanded?: boolean;
  compact?: boolean;
}

export function CitationList({
  citations,
  defaultExpanded = false,
  compact = false,
}: CitationListProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!citations.length) {
    return null;
  }

  return (
    <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-2.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-500 cursor-pointer"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" />
        <span>
          {citations.length} Grounded {citations.length === 1 ? 'Citation' : 'Citations'}
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" />
        )}
      </button>

      {expanded && (
        <ul className={`mt-2.5 space-y-2 ${compact ? 'text-xs' : 'text-sm'}`}>
          {citations.map((cit, idx) => {
            const typeLabel =
              DOCUMENT_TYPE_LABELS[cit.document_type as keyof typeof DOCUMENT_TYPE_LABELS] ??
              cit.document_type;
            return (
              <li
                key={`${cit.chunk_id}-${idx}`}
                className="rounded-lg border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0D1424] px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-medium text-slate-900 dark:text-slate-200">
                    {cit.filename}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Page {cit.page_number}</span>
                  <span aria-hidden="true">·</span>
                  <span>{typeLabel}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  “{cit.excerpt}”
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
