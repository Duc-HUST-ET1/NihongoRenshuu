import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SaveButton({ saved, title, onToggle, className }: { saved: boolean; title: string; onToggle: () => void; className?: string }) {
  return <Button variant="outline" size="icon" data-save="" aria-pressed={saved} onClick={onToggle}
    aria-label={saved ? `Bỏ lưu bài ${title} khỏi danh sách ôn tập` : `Lưu bài ${title} để ôn tập`}
    title={saved ? 'Đã lưu · Bỏ lưu bài học' : 'Lưu bài học để ôn tập'}
    className={cn('text-primary aria-pressed:border-transparent aria-pressed:bg-secondary', className)}>
    <Bookmark fill={saved ? 'currentColor' : 'none'} aria-hidden="true"/>
  </Button>;
}
