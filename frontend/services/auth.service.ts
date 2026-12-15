import api from './api';
import { ApiResponse, LoginResponse, User } from '@/types';

export const AuthService = {
  async register(name: string, username: string, email: string, password: string): Promise<ApiResponse<User>> {
    const { data } = await api.post<ApiResponse<User>>('/auth/register', { name, username, email, password });
    return data;
  },

  async login(email: string, password: string): Promise<ApiResponse<LoginResponse>> {
    const { data } = await api.post<ApiResponse<LoginResponse>>('/auth/login', { email, password });
    return data;
  },

  /** Resolves once the server has cleared the session cookie; rejects if it could not be reached. */
  async logout(): Promise<void> {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      // A 401 means the session is already gone, which is the outcome we want.
      if ((err as { response?: { status?: number } })?.response?.status === 401) return;
      throw err;
    }
  },

  async requestPasswordReset(email: string): Promise<ApiResponse<{ delivery: 'gmail' | 'console' }>> {
    const { data } = await api.post<ApiResponse<{ delivery: 'gmail' | 'console' }>>('/auth/forgot-password', { email });
    return data;
  },

  async resetPassword(email: string, code: string, password: string): Promise<ApiResponse> {
    const { data } = await api.post<ApiResponse>('/auth/reset-password', { email, code, password });
    return data;
  },

  async getMe(): Promise<ApiResponse<User>> {
    const { data } = await api.get<ApiResponse<User>>('/auth/me');
    return data;
  },

  async updateProfile(updates: { name?: string; password?: string; current_password?: string }): Promise<ApiResponse<User>> {
    const { data } = await api.put<ApiResponse<User>>('/auth/profile', updates);
    return data;
  },

};
