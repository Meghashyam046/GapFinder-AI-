import { Eye, FileText, Trash2 } from 'lucide-react';
import type { DocumentItem } from '../../types';
import { DOCUMENT_TYPE_LABELS } from '../../utils/constants';
import { formatBytes, formatDateShort } from '../../utils/formatters';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { ProcessingStatusLabel } from '../common/StatusLabel';

interface DocumentListProps {
  documents: DocumentItem[];
  onInspectChunks: (documentId: number) => void;
  onDelete: (documentId: number) => void;
  deletingId: number | null;
}

export function DocumentList({
  documents,
  onInspectChunks,
  onDelete,
  deletingId,
}: DocumentListProps) {
  if (!documents.length) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="No study materials uploaded yet"
        description="Upload your course syllabus, lecture notes, textbook chapters, or past exam papers above to index them into your diagnostic vector store."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
            <th className="py-3 pr-4">Document</th>
            <th className="py-3 px-3">Category</th>
            <th className="py-3 px-3 text-right">Pages</th>
            <th className="py-3 px-3 text-right">Chunks</th>
            <th className="py-3 px-3 text-right">Size</th>
            <th className="py-3 px-3">Status</th>
            <th className="py-3 pl-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 text-sm">
          {documents.map((doc) => (
            <tr
              key={doc.id}
              className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
            >
              <td className="py-3 pr-4">
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-xs">
                  {doc.filename}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {doc.file_type.toUpperCase()} · Uploaded {formatDateShort(doc.created_at)}
                </div>
              </td>
              <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {DOCUMENT_TYPE_LABELS[doc.document_type]}
              </td>
              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                {doc.page_count}
              </td>
              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                {doc.chunk_count}
              </td>
              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {formatBytes(doc.file_size_bytes)}
              </td>
              <td className="py-3 px-3">
                <ProcessingStatusLabel status={doc.processing_status} />
              </td>
              <td className="py-3 pl-3 text-right">
                <div className="inline-flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onInspectChunks(doc.id)}
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                  >
                    Chunks
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    isLoading={deletingId === doc.id}
                    onClick={() => onDelete(doc.id)}
                    aria-label={`Delete ${doc.filename}`}
                    className="text-rose-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
