import { useEffect, type RefObject } from "react";

export function useComboboxDismiss(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  setOpen: (open: boolean) => void,
) {
  useEffect(() => {
    if (!open) return;
    // Capture before editor blocks or modals stop propagation.
    function dismiss(event: Event) {
      if (root.current && !event.composedPath().includes(root.current))
        setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
    };
  }, [root, open, setOpen]);
}
