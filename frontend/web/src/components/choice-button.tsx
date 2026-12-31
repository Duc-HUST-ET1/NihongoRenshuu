import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// One of a few large options, of which one is on.
export function ChoiceButton({ selected, className, ...props }: ComponentProps<typeof Button> & { selected: boolean }) {
  return <Button variant="outline" aria-pressed={selected} {...props}
    className={cn(`h-auto flex-col items-start justify-start gap-1 rounded-xl p-4 text-left font-normal whitespace-normal
      aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-foreground dark:aria-pressed:bg-secondary aria-pressed:ring-1 aria-pressed:ring-primary`, className as string)}/>;
}
