import { useEffect, useState } from 'react';
import { LearningApiError } from './learningApi';
import { Button } from '@/components/ui/button';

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
  return <section className="empty-state" aria-label={label} aria-busy={state.status === 'loading'}>
    {state.status === 'loading' ? <p role="status">Đang tải {label}…</p> : <>
      <div role="alert">
        <h2>{state.error.kind === 'not-found' ? 'Không tìm thấy bài học'
          : state.error.kind === 'contract' ? 'Dữ liệu không hợp lệ' : `Không thể tải ${label}`}</h2>
        <p>{state.error.message}</p>
      </div>
      <Button onClick={retry}>Thử lại</Button>
    </>}
  </section>;
}
