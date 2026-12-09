import type {
  AuthTokenResponse,
  LoginPayload,
  ProfileUpdatePayload,
  RegisterPayload,
  User,
} from '../types';
import { apiClient } from './apiClient';

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/register', payload);
    return data;
  },

  async login(payload: LoginPayload): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/login', payload);
    return data;
  },

  async demoLogin(): Promise<AuthTokenResponse> {
    const { data } = await apiClient.post<AuthTokenResponse>('/auth/demo-login');
    return data;
  },

  async getMe(): Promise<User> {
    const { data } = await apiClient.get<User>('/auth/me');
    return data;
  },

  async updateProfile(payload: ProfileUpdatePayload): Promise<User> {
    const { data } = await apiClient.put<User>('/auth/profile', payload);
    return data;
  },
};
