import { Choice } from "@/components/ui";
import type { ProxySettings } from "@/lib/types";

/** Who can open a new route, unless its form says something else. In a `Form` with an `access` field. */
export function AccessChoices({ defaultValue }: { defaultValue: ProxySettings["access"] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-medium">Who can open a new route</legend>
      <Choice
        type="radio"
        name="access"
        value="login"
        defaultChecked={defaultValue !== "public"}
        label="Require login"
        description="Only people with an account here. The safe choice for most apps."
      />
      <Choice type="radio" name="access" value="public" defaultChecked={defaultValue === "public"} label="Public" description="Everyone. For websites, and apps with a sign-in of their own." />
    </fieldset>
  );
}
