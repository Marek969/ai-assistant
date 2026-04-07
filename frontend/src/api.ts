import axios, { AxiosError } from 'axios';

const apiBaseUrl = process.env.REACT_APP_API_URL || 'http://localhost:3001';

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
});

export const getErrorMessage = (error: unknown): string => {
  const fallback = 'Request failed. Please try again.';
  if (error instanceof AxiosError) {
    const data = error.response?.data as { message?: string | string[] } | string | undefined;
    if (typeof data === 'string' && data.trim().length > 0) {
      return data;
    }
    if (typeof data === 'object' && data && Array.isArray(data.message)) {
      return data.message.join(', ');
    }
    if (typeof data === 'object' && data && typeof data.message === 'string') {
      return data.message;
    }
    if (typeof error.message === 'string') {
      return error.message;
    }
  }
  return fallback;
};

export const setAuthToken = (token: string | null): void => {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
};
