import api from './api';
import { ApiResponse, ProjectMessage } from '@/types';

export const CHAT_PAGE_SIZE = 100;

export const ProjectChatService = {
  /** Pages hold up to CHAT_PAGE_SIZE messages, oldest first. */
  async getMessages(projectId: number, afterId?: number, beforeId?: number): Promise<ApiResponse<ProjectMessage[]>> {
    const params = afterId ? { afterId } : beforeId ? { beforeId } : undefined;
    const { data } = await api.get<ApiResponse<ProjectMessage[]>>(`/projects/${projectId}/messages`, { params });
    return data;
  },

  async sendMessage(projectId: number, body: string): Promise<ApiResponse<ProjectMessage>> {
    const { data } = await api.post<ApiResponse<ProjectMessage>>(`/projects/${projectId}/messages`, { body });
    return data;
  },
};
