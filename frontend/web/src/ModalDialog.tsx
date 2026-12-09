import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

export function ModalDialog({ titleId, descriptionId, returnFocus, onClose, children, className = '' }: {
  titleId: string;
  descriptionId?: string;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    const overflow = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    node.querySelector<HTMLElement>('[data-dialog-initial-focus]')?.focus();
    return () => {
      node.close();
      document.body.style.overflow = overflow;
      const opener = returnFocus.current;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [returnFocus]);

  return <dialog ref={dialog} className={`modal kotoba-dialog ${className}`} aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClose={event => { if (!event.currentTarget.open) onClose(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const node = dialog.current!;
      const controls = Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
        .filter(control => control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    }}>{children}</dialog>;
}
