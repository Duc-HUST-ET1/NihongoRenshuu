import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { readActivity } from './activity';
import { LoadBoundary } from './LoadBoundary';
import { useLearningResource } from './LearningResource';
import type { Prefs } from './prefs';
import { loadProgressAttempts } from './progressApi';
import type { QuizResult } from './quiz';
import type { AuthSession } from './useAuthSession';

// The chart library is larger than the rest of the app, so only this page asks for it.
const ProgressCharts = lazy(() => import('./ProgressCharts'));

const Loading = () => <div role="status" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
  <span className="sr-only">Đang mở biểu đồ…</span><Skeleton className="h-80"/><Skeleton className="h-80"/></div>;

function Charts({ prefs, results = [], note }: { prefs: Prefs; results?: QuizResult[]; note?: string }) {
  return <LoadBoundary fallback={<p role="status" className="rounded-xl border border-dashed bg-card p-5 text-muted-foreground">Chưa mở được biểu đồ. Hãy kiểm tra kết nối rồi tải lại trang.</p>}>
    <Suspense fallback={<Loading/>}>
      <ProgressCharts results={[...prefs.quizResults, ...results]} activity={readActivity(localStorage)} review={prefs.review} schedule={prefs.schedule} goal={prefs.dailyQuizzes} note={note}/>
    </Suspense>
  </LoadBoundary>;
}

const loadAttempts = (accountId: string, signal: AbortSignal) => loadProgressAttempts(accountId, signal);

function AccountCharts({ prefs, accountId }: { prefs: Prefs; accountId: string }) {
  const { state } = useLearningResource(accountId, loadAttempts);
  if (state.status === 'loading') return <Loading/>;
  return state.status === 'ready' ? <Charts prefs={prefs} results={state.data}/>
    : <Charts prefs={prefs} note="Chưa tải được kết quả trên tài khoản, nên biểu đồ chỉ tính kết quả lưu trên thiết bị này."/>;
}

export function ProgressInsights({ prefs, auth }: { prefs: Prefs; auth: AuthSession }) {
  if (auth.session.status === 'checking') return <Loading/>;
  const accountId = auth.session.status === 'ready' ? auth.session.user?.id : undefined;
  return accountId ? <AccountCharts key={accountId} prefs={prefs} accountId={accountId}/> : <Charts prefs={prefs}/>;
}
