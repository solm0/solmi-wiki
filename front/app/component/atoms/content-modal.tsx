'use client';

import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useEffect, useRef } from 'react';

export default function ContentModal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); closeRef.current(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); previousFocus?.focus(); };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-text-950/40" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={label} className="absolute inset-8 flex min-h-0 flex-col overflow-hidden rounded-xl bg-background shadow-2xl">
        <button type="button" aria-label={`${label} 닫기`} onClick={onClose} className="absolute right-4 top-4 z-10 grid size-8 place-items-center rounded-sm text-text-900 hover:text-text-700 z-20"><X size={18} /></button>
        {children}
      </section>
    </div>, document.body,
  );
}
