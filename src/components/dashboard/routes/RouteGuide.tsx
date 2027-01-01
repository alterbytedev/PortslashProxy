import { ContentSection } from "@/components/layout/ContentSection";
import { CodeBlock, DescriptionList, Disclosure, InlineCode, Link } from "@/components/ui";
import { getAppHost, getRouteAddress } from "@/lib/route-address";
import type { AppsDomain } from "@/lib/types";

/** Only for the examples, while there is no domain for apps. */
const EXAMPLE: AppsDomain = { kind: "tunnel", domain: "example.com" };

const linkClass = "underline underline-offset-4";

/** What a route is, and which address suits an app, for someone who sees this for the first time. */
export function RouteGuide({ apps, origin }: { apps: AppsDomain | null; origin: string }) {
  const domain = apps ?? EXAMPLE;
  const shared = getRouteAddress(origin, apps, { name: "shop", own_address: false });
  const own = getRouteAddress(origin, domain, { name: "shop", own_address: true });

  const steps = [
    { title: "Someone opens a web address", text: `Such as ${apps ? own : shared}` },
    { title: "portslash checks who may enter", text: "You choose: people with an account, people with a password, or everyone." },
    { title: "Your app answers", text: "It keeps running where it is, such as on localhost:4001." },
  ];
  const kinds = [
    { title: "Shared address", example: shared, like: "A room in one big building", works: "Apps that can run under a path, such as /shop", needs: "Nothing extra" },
    { title: "Its own address", example: own, like: "A house of its own", works: "Almost any app, without changing it", needs: apps ? `Nothing extra: ${apps.domain} is ready` : "Your own domain, set up once" },
  ];

  return (
    <div className="@container space-y-6">
      <ContentSection title="How it works" description="Your app runs on a port of a computer. A route gives it a web address that people can open.">
        <ol className="grid gap-3 @2xl:grid-cols-3">
          {steps.map(({ title, text }, index) => (
            <li key={title} className="flex gap-3 rounded-lg border border-border p-3">
              <span className="font-semibold text-primary tabular-nums" aria-hidden="true">{index + 1}</span>
              <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="block text-muted-foreground wrap-anywhere">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </ContentSection>

      <ContentSection title="Two kinds of web address" description="You choose one for each app, and can change it later.">
        <div className="grid gap-3 @2xl:grid-cols-2">
          {kinds.map(({ title, example, like, works, needs }) => (
            <div key={title} className="space-y-2 rounded-lg border border-border p-3">
              <h3 className="font-medium">{title}</h3>
              <p><InlineCode>{example}</InlineCode></p>
              <DescriptionList
                items={[
                  { label: "Think of it as", value: like },
                  { label: "Works with", value: works },
                  { label: "You need", value: needs },
                ]}
              />
            </div>
          ))}
        </div>
      </ContentSection>

      <ContentSection title="Which one do I pick?">
        <ul className="list-disc space-y-1 pl-5">
          {apps ? (
            <li>Pick <strong>Its own address</strong>. Your domain for apps is {apps.domain}, so it is ready to use.</li>
          ) : (
            <>
              <li>No domain? Start with the <strong>Shared address</strong>.</li>
              <li>
                Have a domain? <Link href="/dashboard/platform/server" className={linkClass}>Set up a domain</Link> once, then pick <strong>Its own address</strong>.
              </li>
            </>
          )}
          <li>Does an app open without colors or pictures, or do its buttons do nothing? It cannot run under a path. Switch it to <strong>Its own address</strong>.</li>
        </ul>
      </ContentSection>

      <ContentSection title="Words explained">
        <div>
          <Disclosure title="Your own domain">
            <p>
              A name on the internet that you rent, such as example.com. One domain is enough for all your apps: each one gets a name in front of it, such as{" "}
              {getAppHost(EXAMPLE, "shop")} and {getAppHost(EXAMPLE, "blog")}.
            </p>
          </Disclosure>
          <Disclosure title="Cloudflare">
            <p>
              A service that manages your domain and tells browsers where it leads. Its Tunnel is a private line between Cloudflare and this server. With it,
              people can reach your apps without a public IP address, and without opening ports on your router. A free account is enough.
            </p>
          </Disclosure>
          <Disclosure title="Shared address">
            <p>
              All apps use the one address of this server, and each has its own name after the slash: {shared} for one app, and{" "}
              {getRouteAddress(origin, apps, { name: "blog", own_address: false })} for another.
            </p>
          </Disclosure>
          <Disclosure title="TCP and UDP">
            <p>
              For what is not a web page, such as a database or a game server. It has no web address and no sign-in: people connect to this server and a port,
              and you choose which IP addresses may. Add one with Add route, then Other service.
            </p>
          </Disclosure>
          <Disclosure title="Base path">
            <div className="space-y-2">
              <p>
                The part after the address, such as /shop. An app on a shared address has to know it, or it looks for its pages and pictures in the wrong place.
                Many apps have a setting for it, often called base path, base URL or subpath. In Next.js it is in next.config:
              </p>
              <CodeBlock>{`basePath: "/shop"`}</CodeBlock>
              <p>Then also turn on &ldquo;My app has a base path&rdquo; in the route. With its own address, an app needs none of this.</p>
            </div>
          </Disclosure>
        </div>
      </ContentSection>
    </div>
  );
}
