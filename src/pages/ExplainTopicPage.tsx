import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpenCheck, Send } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { CitationList } from '../components/common/CitationList';
import { SelectField } from '../components/common/FormField';
import { useToast } from '../context/ToastContext';
import { useDocumentsQuery, useTopicsQuery } from '../hooks/useStudyQueries';
import { explainService } from '../services/explainService';
import type { Citation, ExplainTurn } from '../types';
import { extractErrorMessage } from '../utils/formatters';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  keyTakeaways?: string[];
  citations?: Citation[];
  retrievedChunkCount?: number;
}

export function ExplainTopicPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const { data: topicMap } = useTopicsQuery();
  const { data: docList } = useDocumentsQuery();

  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    searchParams.get('topicId') ?? '',
  );
  const [selectedDocumentId, setSelectedDocumentId] = useState<string>('');
  const [question, setQuestion] = useState<string>(() => {
    const qParam = searchParams.get('q');
    return qParam ? `Explain the core concepts and exam pitfalls in ${qParam}.` : '';
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const tid = searchParams.get('topicId');
    if (tid) setSelectedTopicId(tid);
  }, [searchParams]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const historyPayload: ExplainTurn[] = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const response = await explainService.explainTopic({
        question: trimmed,
        topic_id: selectedTopicId ? Number(selectedTopicId) : null,
        document_id: selectedDocumentId ? Number(selectedDocumentId) : null,
        history: historyPayload,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: response.answer,
          keyTakeaways: response.key_takeaways,
          citations: response.citations,
          retrievedChunkCount: response.retrieved_chunk_count,
        },
      ]);
    } catch (err) {
      const msg = extractErrorMessage(err);
      showToast('Retrieval blocked or failed', 'error', msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-err-${Date.now()}`,
          role: 'assistant',
          content: msg,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
          Explain Topic (Strict RAG Tutor)
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Answers exclusively from your uploaded study chunks — zero internet knowledge, mandatory citations.
        </p>
      </div>

      <Card padding="sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            id="explain-topic-filter"
            label="Filter by Topic (Optional)"
            value={selectedTopicId}
            onChange={(e) => setSelectedTopicId(e.target.value)}
            className="px-3 py-2 text-xs"
          >
            <option value="">All Topics</option>
            {(topicMap?.topics ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            id="explain-doc-filter"
            label="Filter by Document (Optional)"
            value={selectedDocumentId}
            onChange={(e) => setSelectedDocumentId(e.target.value)}
            className="px-3 py-2 text-xs"
          >
            <option value="">All Indexed Documents</option>
            {(docList?.documents ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename}
              </option>
            ))}
          </SelectField>
        </div>
      </Card>

      <Card padding="none" className="flex flex-col min-h-[420px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[55vh]">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <BookOpenCheck className="h-8 w-8 text-sky-500 mb-3" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Ask about any concept from your uploaded materials
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                GapFinder AI embeds your question, retrieves matching passages from your vector
                store, and synthesizes an explanation citing the exact filenames and page numbers.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl border px-4 py-3.5 ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-2xl border-sky-500/40 bg-sky-500/10 text-slate-900 dark:text-slate-100'
                    : 'mr-auto max-w-3xl border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>{msg.role === 'user' ? 'Student Question' : 'Grounded Tutor'}</span>
                  {msg.retrievedChunkCount !== undefined && (
                    <span className="font-mono tabular-nums">
                      Retrieved {msg.retrievedChunkCount} chunks
                    </span>
                  )}
                </div>

                <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>

                {msg.keyTakeaways && msg.keyTakeaways.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white mb-1">
                      Key Takeaways
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {msg.keyTakeaways.map((point, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-sky-500">–</span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <CitationList citations={msg.citations} defaultExpanded compact />
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a focused study question (e.g., Why does FIFO suffer from Belady's anomaly?)..."
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
          <Button type="submit" isLoading={loading} leftIcon={<Send className="h-4 w-4" />}>
            Ask Grounded Tutor
          </Button>
        </form>
      </Card>
    </div>
  );
}
