import { useRef, useState, type DragEvent } from 'react';
import { FileText, UploadCloud } from 'lucide-react';
import type { DocumentType } from '../../types';
import { DOCUMENT_TYPE_OPTIONS } from '../../utils/constants';
import { Button } from '../common/Button';

interface FileDropzoneProps {
  onUpload: (file: File, documentType: DocumentType) => Promise<void>;
  isUploading: boolean;
}

export function FileDropzone({ onUpload, isUploading }: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedDocType, setSelectedDocType] = useState<DocumentType>('notes');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || !files.length) return;
    setSelectedFile(files[0]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleSubmit = async () => {
    if (!selectedFile) return;
    await onUpload(selectedFile, selectedDocType);
    setSelectedFile(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
          Material Classification
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {DOCUMENT_TYPE_OPTIONS.map((option) => {
            const active = selectedDocType === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelectedDocType(option.value)}
                className={`text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-500/10 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1424] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold">{option.label}</div>
                <div className="mt-0.5 text-[11px] opacity-80 truncate">{option.hint}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors cursor-pointer ${
          dragActive
            ? 'border-sky-400 bg-sky-500/10'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#0D1424] hover:border-sky-500/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.txt,application/pdf,text/plain"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <UploadCloud className="h-8 w-8 text-sky-500 mb-3" />
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {selectedFile ? selectedFile.name : 'Drop a PDF or TXT study document here, or browse'}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Supports .pdf and .txt up to 20 MB · Page-indexed for RAG citations
        </p>
      </div>

      {selectedFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1424] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-4 w-4 text-sky-500 shrink-0" />
            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
              {selectedFile.name}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedFile(null)}
              disabled={isUploading}
            >
              Clear
            </Button>
            <Button size="sm" onClick={handleSubmit} isLoading={isUploading}>
              Upload & Index
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
