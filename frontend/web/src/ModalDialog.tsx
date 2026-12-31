import type { ReactNode, RefObject } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';

// Rendered only while it is open. A click outside does nothing: it must not end a running exam by accident.
export function ModalDialog({ title, description, closeLabel, busy = false, returnFocus, onClose, footer, children }: {
  title: string;
  description?: ReactNode;
  closeLabel: string;
  busy?: boolean;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  footer: ReactNode;
  children?: ReactNode;
}) {
  return <Dialog open disablePointerDismissal onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent finalFocus={returnFocus} initialFocus={() => document.querySelector<HTMLElement>('[data-dialog-initial-focus]')}>
      <DialogTitle className="pr-10">{title}</DialogTitle>
      {description && <DialogDescription render={<div/>}>{description}</DialogDescription>}
      {children}
      <DialogFooter>{footer}</DialogFooter>
      <Button variant="ghost" size="icon" className="absolute top-2 right-2" aria-label={closeLabel} disabled={busy} onClick={onClose}><X aria-hidden="true"/></Button>
    </DialogContent>
  </Dialog>;
}
