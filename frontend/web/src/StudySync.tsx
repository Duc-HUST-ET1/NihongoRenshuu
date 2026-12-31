import type { AccountStudy } from './useAccountStudy';
import { Button } from '@/components/ui/button';

// Shown on every page, and only when the account and this device may differ.
export function StudySyncNotice({ study: { accountId, sync, unsent, retry } }: { study: AccountStudy }) {
  if (!accountId || sync.status !== 'error') return null;
  return <div data-part="sync-notice" role="status" className="flex flex-wrap items-center justify-between gap-3 border-b bg-secondary px-4 py-3 text-sm md:px-[clamp(20px,3.2vw,46px)]">
    <p className="flex-1 basis-60">{unsent ? 'Chưa lưu được thay đổi vào tài khoản. Thay đổi vẫn được giữ trên thiết bị này.'
      : 'Chưa tải được dữ liệu học từ tài khoản. Bạn đang xem dữ liệu trên thiết bị này.'} {sync.message}</p>
    <Button variant="outline" type="button" onClick={retry}>{sync.sessionEnded ? 'Kiểm tra phiên' : 'Đồng bộ lại'}</Button>
  </div>;
}

export function StudySyncStatus({ study: { accountId, sync, unsent } }: { study: AccountStudy }) {
  if (!accountId || sync.status === 'idle') return null;
  return <p className="text-sm text-muted-foreground">{sync.status === 'error' ? 'Chưa đồng bộ với tài khoản.'
    : unsent || sync.status === 'syncing' ? 'Đang đồng bộ…'
      : 'Bài đã học, danh sách ôn tập và cài đặt đã được lưu vào tài khoản.'}</p>;
}
