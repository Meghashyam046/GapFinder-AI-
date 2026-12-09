import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Modal } from '../components/common/Modal';
import { Skeleton } from '../components/common/Skeleton';
import { DocumentList } from '../components/upload/DocumentList';
import { FileDropzone } from '../components/upload/FileDropzone';
import { useToast } from '../context/ToastContext';
import {
  useDeleteDocumentMutation,
  useDocumentsQuery,
  useUploadDocumentMutation,
} from '../hooks/useStudyQueries';
import { documentService } from '../services/documentService';
import type { DocumentChunksResponse, DocumentType } from '../types';
import { extractErrorMessage } from '../utils/formatters';

export function UploadPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data, isLoading } = useDocumentsQuery();
  const uploadMutation = useUploadDocumentMutation();
  const deleteMutation = useDeleteDocumentMutation();

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [chunkModalData, setChunkModalData] = useState<DocumentChunksResponse | null>(null);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const handleUpload = async (file: File, documentType: DocumentType) => {
    try {
      const created = await uploadMutation.mutateAsync({ file, documentType });
      showToast(
        'Document indexed',
        'success',
        `${created.filename} (${created.chunk_count} chunks across ${created.page_count} page(s)).`,
      );
    } catch (err) {
      showToast('Upload failed', 'error', extractErrorMessage(err));
    }
  };

  const handleDelete = async (documentId: number) => {
    setDeletingId(documentId);
    try {
      await deleteMutation.mutateAsync(documentId);
      showToast('Document removed', 'info', 'Vector embeddings and chunks were deleted.');
    } catch (err) {
      showToast('Delete failed', 'error', extractErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleInspectChunks = async (documentId: number) => {
    setLoadingChunks(true);
    try {
      const response = await documentService.getDocumentChunks(documentId);
      setChunkModalData(response);
    } catch (err) {
      showToast('Could not load chunks', 'error', extractErrorMessage(err));
    } finally {
      setLoadingChunks(false);
    }
  };

  const documents = data?.documents ?? [];
  const chunks = chunkModalData?.chunks ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Upload Study Materials
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every PDF or TXT file is parsed page-by-page, embedded, and isolated in your private RAG vector store.
          </p>
        </div>
        {documents.length > 0 && (
          <Button
            variant="secondary"
            rightIcon={<ArrowRight className="h-4 w-4" />}
            onClick={() => navigate('/topics')}
          >
            Generate Topic Map
          </Button>
        )}
      </div>

      <Card padding="lg">
        <FileDropzone onUpload={handleUpload} isUploading={uploadMutation.isPending} />
      </Card>

      <Card padding="lg">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Indexed Repository
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {documents.length} {documents.length === 1 ? 'document' : 'documents'}
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <DocumentList
            documents={documents}
            onInspectChunks={handleInspectChunks}
            onDelete={handleDelete}
            deletingId={deletingId}
          />
        )}
      </Card>

      <Modal
        open={Boolean(chunkModalData || loadingChunks)}
        onClose={() => setChunkModalData(null)}
        title={chunkModalData ? chunkModalData.document.filename : 'Loading chunks...'}
        subtitle={
          chunkModalData
            ? `${chunks.length} indexed chunks · ${chunkModalData.document.page_count} page(s)`
            : undefined
        }
        closeLabel="Close chunk inspector"
        maxWidthClass="max-w-3xl"
      >
        {loadingChunks ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : (
          chunks.map((chunk) => (
            <div
              key={chunk.id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span className="text-sky-500 font-medium">Chunk #{chunk.chunk_index + 1}</span>
                <span>·</span>
                <span>Page {chunk.page_number}</span>
                <span>·</span>
                <span>~{chunk.token_count} tokens</span>
                {chunk.topic_name && (
                  <>
                    <span>·</span>
                    <span className="text-slate-700 dark:text-slate-300 font-sans">
                      {chunk.topic_name}
                    </span>
                  </>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {chunk.content}
              </p>
            </div>
          ))
        )}
      </Modal>
    </div>
  );
}
