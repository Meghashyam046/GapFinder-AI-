import type {
  DeleteDocumentResponse,
  DocumentChunksResponse,
  DocumentItem,
  DocumentListResponse,
  DocumentType,
} from '../types';
import { apiClient } from './apiClient';

export const documentService = {
  async listDocuments(): Promise<DocumentListResponse> {
    const { data } = await apiClient.get<DocumentListResponse>('/documents');
    return data;
  },

  async uploadDocument(file: File, documentType: DocumentType): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('document_type', documentType);
    const { data } = await apiClient.post<DocumentItem>('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return data;
  },

  async getDocumentChunks(documentId: number): Promise<DocumentChunksResponse> {
    const { data } = await apiClient.get<DocumentChunksResponse>(
      `/documents/${documentId}/chunks`,
    );
    return data;
  },

  async deleteDocument(documentId: number): Promise<DeleteDocumentResponse> {
    const { data } = await apiClient.delete<DeleteDocumentResponse>(`/documents/${documentId}`);
    return data;
  },
};
