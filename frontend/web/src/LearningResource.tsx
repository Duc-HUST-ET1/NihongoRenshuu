import { useEffect, useState } from 'react';
import { LearningApiError } from './learningApi';
import { EmptyState } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

type ResourceState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: LearningApiError };

type LearningResource<T> = { state: ResourceState<T>; retry: () => void };

export function useLearningResource<Key, T>(
  key: Key,
  load: (key: Key, signal: AbortSignal) => Promise<T>,
): LearningResource<T> {
  const [state, setState] = useState<ResourceState<T>>({ status: 'loading' });
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({ status: 'loading' });
    load(key, controller.signal).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(error => {
      if (!active) return;
      setState({ status: 'error', error: error instanceof LearningApiError ? error
        : new LearningApiError('network', 'Không thể tải dữ liệu từ API. Vui lòng thử lại.') });
    });
    return () => { active = false; controller.abort(); };
  }, [key, load, request]);
  return {
    state,
    retry: () => {
      setState({ status: 'loading' });
      setRequest(value => value + 1);
    },
  };
}

export function LearningResourceStatus<T>({ resource, label }: {
  resource: LearningResource<T>;
  label: string;
}) {
  const { state, retry } = resource;
  if (state.status === 'ready') return null;
  return <section aria-label={label} aria-busy={state.status === 'loading'}>
    {state.status === 'loading' ? <div className="grid gap-3 rounded-xl border bg-card p-6">
      <p role="status" className="text-sm text-muted-foreground">Đang tải {label}…</p>
      <Skeleton className="h-5 w-2/3"/><Skeleton className="h-5 w-1/2"/>
    </div> : <EmptyState role="alert" action={<Button onClick={retry}>Thử lại</Button>}
      title={state.error.kind === 'not-found' ? 'Không tìm thấy bài học'
        : state.error.kind === 'contract' ? 'Dữ liệu không hợp lệ' : `Không thể tải ${label}`}>{state.error.message}</EmptyState>}
  </section>;
}
