"use client";

import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { button, dangerButton } from "./ui";

export function ContentModal({
  label,
  className = "",
  onClose,
  children,
}: {
  label: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-[#18252c66] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`w-full max-w-[32rem] rounded-xl bg-white px-[1.4rem] pb-[1.4rem] pt-[1.4rem] shadow-[0_16px_50px_#17242c4d] [&>h2]:mt-0 ${className}`} onMouseDown={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ModalHeading({ title, description }: { title: string; description?: string }) {
  return <div className="grid gap-1.5"><h2 className="m-0 text-lg font-semibold text-[#394a54]">{title}</h2>{description && <p className="m-0 text-sm leading-5 text-[#71808a]">{description}</p>}</div>;
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-end gap-2">{children}</div>;
}

export function ConfirmModal({
  label,
  title,
  description,
  confirmLabel = "Delete",
  onClose,
  onConfirm,
}: {
  label: string;
  title: string;
  description: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ContentModal label={label} onClose={onClose}>
      <div className="grid gap-4">
        <ModalHeading title={title} description={description} />
        <ModalActions>
          <button type="button" className={button} onClick={onClose}>Cancel</button>
          <button type="button" className={dangerButton} onClick={onConfirm}>{confirmLabel}</button>
        </ModalActions>
      </div>
    </ContentModal>
  );
}
