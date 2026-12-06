/// <reference types="vite/client" />
import type {} from 'react';

declare global {
  const __APP_BUILD_ID__: string;
}

declare module 'react' {
  interface DialogHTMLAttributes<T> {
    closedby?: 'none' | 'closerequest' | 'any';
  }
}
