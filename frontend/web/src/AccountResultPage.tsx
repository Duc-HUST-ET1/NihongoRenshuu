import { useParams, useSearchParams } from 'react-router-dom';
import { AccountAttempt, RequireProgressAccount } from './AccountProgress';
import { progressFilterSearch, readProgressFilters } from './progressApi';
import QuizResultPage from './QuizResults';
import type { AuthSession } from './useAuthSession';

export default function AccountResultPage({ auth }: { auth: AuthSession }) {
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
