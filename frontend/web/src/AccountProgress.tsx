import { useCallback, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLearningResource } from './LearningResource';
import { accountAttemptPath, loadProgressAttempt, loadProgressAttempts, ProgressSessionError } from './progressApi';
import { QuizHistory, QuizResultPage } from './QuizResults';
import type { AuthSession } from './useAuthSession';
import type { QuizResult } from './quiz';

export function RequireProgressAccount({ auth, children }: { auth: AuthSession; children: (accountId: string) => ReactNode }) {
  if (auth.session.status === 'checking') return <p className="empty-state" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (auth.session.status === 'error') return <div className="empty-state">
    <p role="alert">{auth.session.message}</p>
    <button className="button outline" onClick={auth.retrySession}>Thử lại</button>
  </div>;
  if (!auth.session.user) return <div className="empty-state">
    <p>Đăng nhập để mở kết quả đã lưu trên tài khoản.</p>
    <Link className="button outline" to="/auth">Đăng nhập</Link>
  </div>;
  return children(auth.session.user.id);
}

function ProgressStatus({ resource, label, refreshSession }: {
  resource: ReturnType<typeof useLearningResource<string, unknown>>; label: string; refreshSession: () => void;
}) {
  if (resource.state.status === 'loading') return <p className="empty-state" role="status">Đang tải {label}…</p>;
  if (resource.state.status === 'ready') return null;
  const error = resource.state.error;
  return <div className="empty-state">
    <p role="alert">{error.message}</p>
    {error.kind === 'not-found' ? <Link className="button outline" to="/progress">Về Tiến độ</Link>
      : <button className="button outline" onClick={error instanceof ProgressSessionError ? refreshSession : resource.retry}>Thử lại</button>}
  </div>;
}

function AccountProgressHistory({ accountId, refreshSession }: { accountId: string; refreshSession: () => void }) {
  const resource = useLearningResource(accountId, loadProgressAttempts);
  if (resource.state.status !== 'ready') return <ProgressStatus resource={resource} label="kết quả trên tài khoản" refreshSession={refreshSession} />;
  return <QuizHistory results={resource.state.data.slice().reverse()} legacy={[]} groupSkillRetries resultPath={accountAttemptPath} />;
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

export function AccountAttempt({ accountId, resultId, refreshSession, children }: {
  accountId: string; resultId: string; refreshSession: () => void; children: (attempt: QuizResult) => ReactNode;
}) {
  const load = useCallback((id: string, signal: AbortSignal) => loadProgressAttempt(id, accountId, signal), [accountId]);
  const resource = useLearningResource(resultId, load);
  if (resource.state.status !== 'ready') return <ProgressStatus resource={resource} label="lượt luyện" refreshSession={refreshSession} />;
  return children(resource.state.data);
}

export function AccountResultPage({ auth }: { auth: AuthSession }) {
  const { resultId } = useParams();
  if (!resultId) return null;
  return <RequireProgressAccount auth={auth}>
    {accountId => <AccountAttempt key={`${accountId}:${resultId}`} accountId={accountId} resultId={resultId} refreshSession={auth.retrySession}>
      {attempt => <QuizResultPage results={[attempt]} account />}
    </AccountAttempt>}
  </RequireProgressAccount>;
}
