import { Link } from "@/components/ui/link";
import { siteConfig } from "@/config/site";

/** The mark, a port and a slash, and the name. The same mark is in `docs/images/logo.svg` and the icons, see docs/ai/public-pages.md. */
export function Brand({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-w-0 items-center gap-2 rounded-sm text-[0.9375rem] font-semibold tracking-tight"
    >
      <svg
        viewBox="0 0 20 20"
        className="size-5 shrink-0 text-primary"
        aria-hidden="true"
      >
        <rect width="20" height="20" rx="4.5" fill="currentColor" />
        <circle cx="6" cy="10" r="1.8" className="fill-primary-foreground" />
        <path d="M14 4.8 9.8 15.2" fill="none" className="stroke-primary-foreground" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span className="truncate">{siteConfig.name}</span>
    </Link>
  );
}
