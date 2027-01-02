// 임시 웹앱을 iPhone의 브라우저에서 열었을 때만 막는다. 앱에서는 아무것도 하지 않는다 (InstallGate.web.tsx)
import type { ReactNode } from 'react';

export const InstallGate = ({ children }: { children: ReactNode }) => children;
