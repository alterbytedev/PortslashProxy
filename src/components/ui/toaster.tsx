"use client";

import { useEffect, useRef } from "react";
import { Toaster as Sonner, useSonner } from "sonner";

/**
 * Where every `toast` shows. An open <dialog> lies above the whole page, whatever its z-index. A popover that is shown
 * after it lies above the dialog, so this one is shown anew for each toast.
 */
export function Toaster() {
  const front = useRef<HTMLDivElement>(null);
  const { toasts } = useSonner();

  useEffect(() => {
    const layer = front.current;
    // An old browser has no popovers: there the toasts show as before.
    if (!layer?.showPopover || toasts.length === 0) return;
    layer.hidePopover();
    layer.showPopover();
  }, [toasts]);

  return (
    // Without size or look of its own: the toasts place themselves on the screen.
    <div ref={front} popover="manual" className="m-0 size-0 overflow-visible border-0 bg-transparent p-0">
      <Sonner position="top-right" richColors />
    </div>
  );
}
