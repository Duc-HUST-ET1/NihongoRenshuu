import type { ComponentProps, ReactNode, Ref } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export function Eyebrow({ className, ...props }: ComponentProps<'span'>) {
  return <span data-part="eyebrow" className={cn('block text-[11px] font-bold tracking-[.11em] text-primary', className)} {...props}/>;
}

export function Heading({ eyebrow, title, sub, action }: { eyebrow: string; title: string; sub?: ReactNode; action?: ReactNode }) {
  return <header data-part="page-heading" className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between md:mb-8">
    <div className="min-w-0">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-1.5 text-[27px] leading-tight font-bold tracking-tight wrap-anywhere md:text-[32px]">{title}</h1>
      {sub && <p className="mt-2 max-w-[65ch] text-[15px] text-muted-foreground">{sub}</p>}
    </div>
    {action}
  </header>;
}

export function SectionHeading({ eyebrow, title, id, headingRef, action }: {
  eyebrow?: string; title: string; id?: string; headingRef?: Ref<HTMLHeadingElement>; action?: ReactNode;
}) {
  return <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
    <div>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="mt-1 text-xl font-bold tracking-tight outline-none">{title}</h2>
    </div>
    {action}
  </div>;
}

export const BackLink = ({ children, ...props }: LinkProps) => <Link data-part="back-link"
  className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline" {...props}>
  <ArrowLeft className="size-4" aria-hidden="true"/>{children}</Link>;

// Nothing to show here: still loading, empty or failed. `page` when it is all the page has.
export function EmptyState({ title, page = false, action, children, ...props }: Omit<ComponentProps<'div'>, 'title'> & {
  title?: string; page?: boolean; action?: ReactNode;
}) {
  const Title = page ? 'h1' : 'h2';
  return <Empty data-part="empty-state" {...props} className={cn('border border-dashed bg-card px-5 py-12', props.className)}>
    <EmptyHeader className="max-w-xl">
      {title && <EmptyTitle className="text-lg font-bold"><Title>{title}</Title></EmptyTitle>}
      {children && <EmptyDescription className="text-[15px]">{children}</EmptyDescription>}
    </EmptyHeader>
    {action && <EmptyContent className="max-w-xl flex-row flex-wrap justify-center">{action}</EmptyContent>}
  </Empty>;
}
