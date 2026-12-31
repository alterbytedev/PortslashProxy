import { Link } from "@/components/ui/link";
import { siteConfig } from "@/config/site";

/** The Alterbyte "A", from the logo pack. Takes the text colour, so it works on light and dark. */
const MARK =
  "M62.4 0L86.18 0L148.58 104L124.09 104L74.29 21L37.09 83L81.49 83L94.09 104L0 104Z";

/** The mark and the name. The same mark is in `docs/images/logo.svg` and the icons, see docs/ai/public-pages.md. */
export function Brand({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-w-0 items-center gap-2 rounded-sm text-[0.9375rem] font-semibold tracking-tight"
    >
      <svg viewBox="0 0 148.58 104" className="h-3.5 w-auto shrink-0" fill="currentColor" aria-hidden="true">
        <path d={MARK} />
      </svg>
      <span className="truncate">{siteConfig.name}</span>
    </Link>
  );
}
