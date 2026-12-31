import type { VariantProps } from 'class-variance-authority';
import { Link, type LinkProps } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// A link that looks like a Button. It stays a real link: it can open in a new tab and is announced as one.
export function ButtonLink({ className, variant = 'default', size, ...props }: LinkProps & VariantProps<typeof buttonVariants>) {
  return <Link data-slot="button" data-variant={variant} className={cn(buttonVariants({ variant, size }), className as string)} {...props}/>;
}
