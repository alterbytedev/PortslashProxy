import { act } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/toaster";

// jsdom has no popovers.
const show = vi.fn<() => void>();
const hide = vi.fn<() => void>();
HTMLElement.prototype.showPopover = show;
HTMLElement.prototype.hidePopover = hide;

it("goes to the front again for every toast, so that an open dialog does not cover it", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(<Toaster />));
  expect(container.firstElementChild?.getAttribute("popover")).toBe("manual");
  for (const text of ["Connected", "Saved"]) {
    show.mockClear();
    await act(async () => {
      toast.success(text);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // Off and on again: the last one shown is on top.
    expect(show).toHaveBeenCalled();
    expect(hide.mock.invocationCallOrder.at(-1)).toBeLessThan(show.mock.invocationCallOrder.at(-1)!);
  }
  act(() => root.unmount());
  container.remove();
});
