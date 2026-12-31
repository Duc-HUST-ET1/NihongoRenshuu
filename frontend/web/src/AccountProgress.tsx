import { useCallback, useMemo, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { isCourseLessonId } from './learningApi';
import { useCatalogLessons } from './lessonCatalog';
import { useLearningResource } from './LearningResource';
import { accountAttemptPath, isProgressAttemptType, loadProgressAttempt, loadProgressAttempts, progressFilterSearch, ProgressSessionError, readProgressFilters, type ProgressFilters } from './progressApi';
import { QuizHistory, QuizResultPage } from './QuizResults';
import type { AuthSession } from './useAuthSession';
import type { QuizResult } from './quiz';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

export function RequireProgressAccount({ auth, children }: { auth: AuthSession; children: (accountId: string) => ReactNode }) {
  if (auth.pending || auth.session.status === 'checking') return <p className="empty-state" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (auth.session.status === 'error') return <div className="empty-state">
    <p role="alert">{auth.session.message}</p>
    <Button variant="outline" onClick={auth.retrySession}>Thử lại</Button>
  </div>;
  if (!auth.session.user) return <div className="empty-state">
    <p>Đăng nhập để mở kết quả đã lưu trên tài khoản.</p>
    <ButtonLink variant="outline" to="/auth">Đăng nhập</ButtonLink>
  </div>;
  return children(auth.session.user.id);
}

function ProgressStatus({ resource, label, refreshSession, backTo }: {
  resource: ReturnType<typeof useLearningResource<string, unknown>>; label: string; refreshSession: () => void; backTo?: string;
}) {
  if (resource.state.status === 'loading') return <p className="empty-state" role="status">Đang tải {label}…</p>;
  if (resource.state.status === 'ready') return null;
  const error = resource.state.error;
  return <div className="empty-state">
    <p role="alert">{error.message}</p>
    {error.kind === 'not-found' && backTo ? <ButtonLink variant="outline" to={backTo}>Về Tiến độ</ButtonLink>
      : <Button variant="outline" onClick={error instanceof ProgressSessionError ? refreshSession : resource.retry}>Thử lại</Button>}
  </div>;
}

function AccountProgressHistory({ accountId, refreshSession }: { accountId: string; refreshSession: () => void }) {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readProgressFilters(params), [params]);
  const { lessons } = useCatalogLessons();
  const availableLessons = lessons.filter(lesson => isCourseLessonId(lesson.id));
  const filterSearch = progressFilterSearch(filters);
  const linkSearch = progressFilterSearch(filters, params);
  const updateFilters = (next: ProgressFilters) => setParams(progressFilterSearch(next, params), { replace: true });

  return <>
    <div className="filter-panel account-progress-filters" role="group" aria-label="Lọc kết quả trên tài khoản">
      <label htmlFor="account-progress-type">Loại lượt
        <NativeSelect id="account-progress-type" value={filters.type ?? ''} onChange={event => {
          const value = event.currentTarget.value;
          updateFilters(isProgressAttemptType(value) ? { type: value } : {});
        }}>
          <NativeSelectOption value="">Tất cả</NativeSelectOption>
          <NativeSelectOption value="lesson">Luyện theo bài</NativeSelectOption>
          <NativeSelectOption value="mixed">Luyện tổng hợp N5</NativeSelectOption>
          <NativeSelectOption value="mock">Thi thử</NativeSelectOption>
        </NativeSelect>
      </label>
      {filters.type === 'lesson' && <label htmlFor="account-progress-lesson">Bài N5
        <NativeSelect id="account-progress-lesson" value={filters.lessonId ?? ''} onChange={event => {
          const lessonId = event.currentTarget.value;
          updateFilters(isCourseLessonId(lessonId) ? { type: 'lesson', lessonId } : { type: 'lesson' });
        }}>
          <NativeSelectOption value="">Tất cả bài N5</NativeSelectOption>
          {filters.lessonId && !availableLessons.some(lesson => lesson.id === filters.lessonId)
            && <NativeSelectOption value={filters.lessonId}>Bài {filters.lessonId}</NativeSelectOption>}
          {availableLessons.map(lesson => <NativeSelectOption key={lesson.id} value={lesson.id}>{lesson.title}</NativeSelectOption>)}
        </NativeSelect>
      </label>}
    </div>
    <AccountProgressResults key={filterSearch} accountId={accountId} refreshSession={refreshSession} filters={filters} linkSearch={linkSearch} />
  </>;
}

function AccountProgressResults({ accountId, refreshSession, filters, linkSearch }: {
  accountId: string; refreshSession: () => void; filters: ProgressFilters; linkSearch: string;
}) {
  const load = useCallback((id: string, signal: AbortSignal) => loadProgressAttempts(id, signal, filters), [filters]);
  const resource = useLearningResource(accountId, load);
  if (resource.state.status !== 'ready') return <ProgressStatus resource={resource} label="kết quả trên tài khoản" refreshSession={refreshSession} />;
  if (!resource.state.data.length && filters.type) return <p className="empty-state" role="status">Không có kết quả phù hợp với bộ lọc.</p>;
  return <QuizHistory results={resource.state.data.slice().reverse()} legacy={[]} groupSkillRetries resultPath={id => accountAttemptPath(id) + linkSearch} />;
}

export function AccountProgress({ auth }: { auth: AuthSession }) {
  if (auth.session.status === 'ready' && !auth.session.user) return null;
  return <section aria-labelledby="account-progress-heading">
    <div className="section-title"><div><span className="eyebrow">KẾT QUẢ ĐÁNH GIÁ</span><h2 id="account-progress-heading">Kết quả trên tài khoản</h2></div></div>
    <RequireProgressAccount auth={auth}>
      {accountId => <AccountProgressHistory key={accountId} accountId={accountId} refreshSession={auth.retrySession} />}
    </RequireProgressAccount>
  </section>;
}

export function AccountAttempt({ accountId, resultId, refreshSession, children, backTo = '/progress' }: {
  accountId: string; resultId: string; refreshSession: () => void; children: (attempt: QuizResult) => ReactNode; backTo?: string;
}) {
  const load = useCallback((id: string, signal: AbortSignal) => loadProgressAttempt(id, accountId, signal), [accountId]);
  const resource = useLearningResource(resultId, load);
  if (resource.state.status !== 'ready') return <ProgressStatus resource={resource} label="lượt luyện" refreshSession={refreshSession} backTo={backTo} />;
  return children(resource.state.data);
}

export function AccountResultPage({ auth }: { auth: AuthSession }) {
  const { resultId } = useParams();
  const [params] = useSearchParams();
  if (!resultId) return null;
  const backTo = '/progress' + progressFilterSearch(readProgressFilters(params), params);
  return <RequireProgressAccount auth={auth}>
    {accountId => <AccountAttempt key={`${accountId}:${resultId}`} accountId={accountId} resultId={resultId} refreshSession={auth.retrySession} backTo={backTo}>
      {attempt => <QuizResultPage results={[attempt]} account accountProgressPath={backTo} />}
    </AccountAttempt>}
  </RequireProgressAccount>;
}
