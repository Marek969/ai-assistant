declare module '*.css';

declare namespace NodeJS {
  interface ProcessEnv {
    REACT_APP_API_URL?: string;
    REACT_APP_BACKEND_URL?: string;
  }
}