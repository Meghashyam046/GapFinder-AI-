import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Network, RefreshCw } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { Skeleton } from '../components/common/Skeleton';
import { TopicTreeNode } from '../components/topics/TopicTreeNode';
import { useToast } from '../context/ToastContext';
import { useGenerateTopicMapMutation, useTopicsQuery } from '../hooks/useStudyQueries';
import { topicService } from '../services/topicService';
import type { TopicDetailResponse } from '../types';
import { extractErrorMessage } from '../utils/formatters';

export function TopicMapPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data, isLoading } = useTopicsQuery();
  const generateMutation = useGenerateTopicMapMutation();

  const [detailModal, setDetailModal] = useState<TopicDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const handleGenerateMap = async () => {
    try {
      const result = await generateMutation.mutateAsync(true);
      showToast(
        'Topic Map generated',
        'success',
        `${result.total_topics} topics and ${result.total_subtopics} subtopics mapped.`,
      );
    } catch (err) {
      showToast('Topic mapping failed', 'error', extractErrorMessage(err));
    }
  };

  const handleInspectTopic = async (topicId: number) => {
    setLoadingDetail(true);
    try {
      const detail = await topicService.getTopicDetail(topicId);
      setDetailModal(detail);
    } catch (err) {
      showToast('Could not load topic sources', 'error', extractErrorMessage(err));
    } finally {
      setLoadingDetail(false);
    }
  };

  const topics = data?.topics ?? [];
  const passages = detailModal?.supporting_passages ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Syllabus Topic Map
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Extracted syllabus hierarchy weighted by past-paper question frequency and document density.
          </p>
        </div>

        <Button
          onClick={handleGenerateMap}
          isLoading={generateMutation.isPending}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          {topics.length > 0 ? 'Rebuild Topic Map' : 'Generate Topic Map'}
        </Button>
      </div>

      {data && topics.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Core Topics</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {data.total_topics}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Subtopics Mapped</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {data.total_subtopics}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Past Papers Analyzed</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {data.past_papers_analyzed}
            </p>
          </Card>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-32 w-full rounded-xl" />
          ))}
        </div>
      ) : topics.length === 0 ? (
        <EmptyState
          icon={<Network className="h-5 w-5" />}
          title="No topic map generated yet"
          description="After uploading your syllabus, lecture notes, or past papers, generate your topic map to compute exam weightages across modules."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="secondary" onClick={() => navigate('/upload')}>
                Upload Materials
              </Button>
              <Button onClick={handleGenerateMap} isLoading={generateMutation.isPending}>
                Generate Topic Map
              </Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          {topics.map((topic) => (
            <TopicTreeNode
              key={topic.id}
              topic={topic}
              onInspect={handleInspectTopic}
              onQuizTopic={(tid) => navigate(`/quiz?topicId=${tid}`)}
              onExplainTopic={(tid) => navigate(`/explain?topicId=${tid}`)}
            />
          ))}
        </div>
      )}

      <Modal
        open={Boolean(detailModal || loadingDetail)}
        onClose={() => setDetailModal(null)}
        title={detailModal ? detailModal.topic.name : 'Loading topic sources...'}
        subtitle={
          detailModal
            ? `Exam Weightage ${(detailModal.topic.exam_weightage * 100).toFixed(0)}% · Past Paper Hits ${detailModal.topic.past_paper_frequency}`
            : undefined
        }
        closeLabel="Close topic sources"
      >
        {loadingDetail ? (
          <Skeleton className="h-32 w-full" />
        ) : passages.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No direct chunk passages tagged yet for this topic.
          </p>
        ) : (
          passages.map((passage) => (
            <div
              key={passage.chunk_id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] p-3.5"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-900 dark:text-slate-200">
                  {passage.filename}
                </span>{' '}
                · <span className="font-mono">Page {passage.page_number}</span> ·{' '}
                <span>{passage.document_type}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {passage.excerpt}
              </p>
            </div>
          ))
        )}
      </Modal>
    </div>
  );
}
