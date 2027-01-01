'use client';
import { InternalLinkComponentNode, InternalLinkNode } from '@/app/lib/type';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export default function InlineInternalLink({ internalLink, internalLinkComponent }: { internalLink?: InternalLinkNode; internalLinkComponent?: InternalLinkComponentNode }) {
  const params = useSearchParams();
  const isPreview = usePathname().startsWith('/preview/');
  const id = internalLink?.id ?? internalLinkComponent?.props.post.id;
  const block = internalLink?.targetBlockId;
  const label = internalLink?.children?.map((child) => child.text).join('') ?? internalLinkComponent?.children?.[0]?.children?.[0]?.text;
  const [position, setPosition] = useState<{ left: number; top: number; size: number; depth: number } | null>(null);
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const hovered = useRef(false);
  const previewId = useRef<string | null>(null);
  const getPreviewId = () => previewId.current ??= crypto.randomUUID();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const removeDescendants = () => {
    if (!previewId.current || !window.top) return;
    const doc = window.top.document;
    const removeChildren = (parentId: string) => {
      const children = doc.querySelectorAll<HTMLElement>(`[data-preview-parent="${CSS.escape(parentId)}"]`);
      children.forEach((child) => {
        if (child.dataset.previewId) removeChildren(child.dataset.previewId);
        child.remove();
      });
    };
    removeChildren(previewId.current);
  };
  const hasChildren = () => Boolean(previewId.current && window.top?.document.querySelector(`[data-preview-parent="${CSS.escape(previewId.current)}"]`));
  const close = () => {
    cancel(); removeDescendants(); setPosition(null); setReady(false);
    const top = window.top;
    if (top) { const event = top.document.createEvent('CustomEvent'); event.initCustomEvent('solmi-preview-child-closed', false, false, previewId.current); top.dispatchEvent(event); }
  };
  const leave = () => {
    cancel();
    timer.current = setTimeout(() => { if (!hovered.current && !hasChildren()) close(); }, 350);
  };
  useEffect(() => {
    const top = window.top;
    if (!top) return;
    const hold = (event: Event) => {
      let activeId = (event as CustomEvent<string>).detail;
      while (activeId) {
        if (activeId === previewId.current) { cancel(); return; }
        activeId = top.document.querySelector<HTMLElement>(`div[data-preview-id="${CSS.escape(activeId)}"]`)?.dataset.previewParent ?? '';
      }
    };
    const release = () => { if (frame.current && !hovered.current) leave(); };
    const childClosed = (event: Event) => { if ((event as CustomEvent).detail !== previewId.current) release(); };
    const message = (event: MessageEvent) => { if (event.origin === location.origin && event.source === frame.current?.contentWindow && event.data?.type === 'solmi-preview-ready') setReady(true); };
    top.addEventListener('solmi-preview-hold', hold);
    top.addEventListener('solmi-preview-leave', release);
    top.addEventListener('solmi-preview-child-closed', childClosed);
    top.addEventListener('message', message);
    return () => { cancel(); removeDescendants(); top.removeEventListener('solmi-preview-hold', hold); top.removeEventListener('solmi-preview-leave', release); top.removeEventListener('solmi-preview-child-closed', childClosed); top.removeEventListener('message', message); };
  }, []);
  if (!id) return <>{label}</>;
  const hash = block ? `#${encodeURIComponent(block)}` : '';
  const query = params.toString();
  const href = `/${id}/${query ? `?${query}` : ''}${hash}`;
  const enter = (element: HTMLElement) => {
    hovered.current = true;
    cancel();
    const top = window.top;
    if (!top || !top.matchMedia('(min-width: 640px)').matches) return;
    let depth = Number((window.frameElement as HTMLElement | null)?.dataset.previewDepth ?? 0);
    let current: Window = window;
    let { left, top: y, bottom } = element.getBoundingClientRect();
    while (current !== top) {
      const parentFrame = current.frameElement;
      if (!parentFrame) return;
      const rect = parentFrame.getBoundingClientRect();
      left += rect.left; y += rect.top; bottom += rect.top;
      current = current.parent;
    }
    if (depth >= 3) return;
    timer.current = setTimeout(() => {
      const spaceAbove = Math.max(0, y - 20);
      const spaceBelow = Math.max(0, top.innerHeight - bottom - 20);
      const size = Math.min(360, top.innerWidth - 24, Math.max(spaceAbove, spaceBelow));
      if (size < 40) return;
      const above = spaceAbove >= size;
      setPosition({ left: Math.max(12, Math.min(left, top.innerWidth - size - 12)), top: above ? y - size - 8 : bottom + 8, size, depth });
    }, 300);
  };
  return <><Link href={href} target={isPreview ? '_top' : undefined} className="inline underline underline-offset-[0.35rem] decoration-text-900 decoration-1 hover:text-text-700 hover:decoration-text-700 transition-colors duration-300" onMouseEnter={(event) => enter(event.currentTarget)} onMouseLeave={() => { hovered.current = false; leave(); }} onClick={close}>{label}</Link>
    {position && window.top && 
      createPortal(
        <div
          data-preview-id={getPreviewId()}
          data-preview-parent={(window.frameElement as HTMLElement | null)?.dataset.previewId}
          onMouseEnter={() => {
            hovered.current = true; cancel();
            const event = window.top!.document.createEvent('CustomEvent');
            event.initCustomEvent('solmi-preview-hold', false, false, getPreviewId());
            window.top!.dispatchEvent(event);
          }}
          onMouseLeave={() => { 
            hovered.current = false;
            const event = window.top!.document.createEvent('Event');
            event.initEvent('solmi-preview-leave', false, false);
            window.top!.dispatchEvent(event); }}
            style={{
              position: 'fixed',
              left: position.left,
              top: position.top,
              width: position.size,
              height: position.size,
              zIndex: 1000 + position.depth,
              visibility: ready ? 'visible' : 'hidden'
            }}
            className="overflow-hidden rounded-sm border border-text-600 bg-background shadow-lg"
        >
          <iframe
            ref={frame}
            data-preview-id={getPreviewId()}
            data-preview-depth={position.depth + 1}
            title="Link preview"
            src={`/preview/${encodeURIComponent(id)}/${hash}`}
            className="h-full w-full border-0"
          />
        </div>,
      window.top.document.body)
    }
  </>;
}
