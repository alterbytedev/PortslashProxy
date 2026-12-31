import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Brand } from "@/components/layout/Brand";

vi.mock("@/components/ui/link", () => ({ Link: (props: object) => <a {...props} /> }));

describe("Brand", () => {
  it("shows the Alterbyte mark, in the text colour, beside the name", () => {
    const html = renderToStaticMarkup(<Brand href="/" />);
    expect(html).toContain('viewBox="0 0 148.58 104"');
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain(">portslash</span>");
  });
});
