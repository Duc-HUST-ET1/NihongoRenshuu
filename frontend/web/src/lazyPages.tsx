import { lazy, type ComponentType, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/page';
import { LoadBoundary } from './LoadBoundary';

// Every page is its own file, downloaded when it is first needed.
const loaders: (() => Promise<unknown>)[] = [];

// `any`, as every page has its own props.
function page<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  loaders.push(load);
  return lazy(load);
}

export const DashboardPage = page(() => import('./DashboardPage'));
export const LibraryPage = page(() => import('./LibraryPage'));
export const LessonPage = page(() => import('./LessonPage'));
export const ReviewPage = page(() => import('./ReviewPage'));
export const ReviewSession = page(() => import('./ReviewSession'));
export const QuizPage = page(() => import('./QuizPage'));
export const QuizResultPage = page(() => import('./QuizResults'));
export const MockExamPage = page(() => import('./MockExam'));
export const ProgressPage = page(() => import('./ProgressPage'));
export const AccountResultPage = page(() => import('./AccountResultPage'));
export const SettingsPage = page(() => import('./SettingsPage'));
export const AuthPage = page(() => import('./AuthPage'));
export const OnboardingPages = page(() => import('./OnboardingPages'));

// Once the first page is on screen the others follow in the background, so opening one is
// instant and still works after the connection drops.
export function preloadPages() {
  const start = () => { for (const load of loaders) load().catch(() => { /* Opening the page tries again. */ }); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 3000 });
  else setTimeout(start, 1500);
}

export function PageBoundary({ path, children }: { path: string; children: ReactNode }) {
  return <LoadBoundary resetKey={path} fallback={<EmptyState page role="alert" title="Không mở được trang này"
    action={<Button onClick={() => window.location.reload()}>Tải lại trang</Button>}>Kiểm tra kết nối mạng rồi tải lại. Dữ liệu đã lưu vẫn còn.</EmptyState>}>{children}</LoadBoundary>;
}
