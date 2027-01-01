"use client";

import { X } from "lucide-react";
import { Button, Input } from "@/components/ui";

interface ServerFieldsProps {
  value: string[];
  onChange: (value: string[]) => void;
  /** Left out: there is nothing to ask a server, as with UDP. */
  onTest?: (server: string) => void;
  testing?: boolean;
  /** The number of the first field, in its name for a screen reader. */
  from: number;
  /** How many fields always stay. */
  keep?: number;
  placeholder: string;
  /** From `FormField`: the id goes to the first field, the rest to all. */
  id?: string;
  name?: string;
}

/** One field for each server, all with the same name. */
export function ServerFields({ value, onChange, onTest, testing, from, keep = 0, placeholder, id, ...field }: ServerFieldsProps) {
  return (
    <div className="space-y-2">
      {value.map((server, index) => (
        // The fields have no identity of their own: their value is all there is.
        <div key={index} className="flex items-center gap-2">
          <Input
            {...field}
            id={index === 0 ? id : undefined}
            aria-label={`Server ${index + from}`}
            value={server}
            onChange={(event) => onChange(value.map((each, at) => (at === index ? event.target.value : each)))}
            placeholder={placeholder}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
          {onTest && (
            <Button variant="link" size="xs" loading={testing} disabled={!server.trim()} aria-label={`Test server ${index + from}`} onClick={() => onTest(server)}>
              Test
            </Button>
          )}
          {value.length > keep && (
            <Button variant="ghost" size="icon-sm" aria-label={`Remove server ${index + from}`} onClick={() => onChange(value.filter((_, at) => at !== index))}>
              <X />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
