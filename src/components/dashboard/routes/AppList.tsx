import { AppWindow } from "lucide-react";
import { EmptyState } from "@/components/ui";

/** For people who only open apps. Says nothing about where they run. */
export function AppList({ names, origin }: { names: string[]; origin: string }) {
  if (names.length === 0) {
    return <EmptyState icon={AppWindow} title="No apps yet" description="An admin adds them. They show up here." />;
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {names.map((name) => (
        <li key={name}>
          <a
            href={`${origin}/${name && `${name}/`}`}
            target="_blank"
            rel="noopener"
            className="flex min-h-11 items-center px-3 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {name || "/"}
          </a>
        </li>
      ))}
    </ul>
  );
}
