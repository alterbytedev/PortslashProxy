import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { ButtonLink, EmptyState } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShieldCheck } from "lucide-react";
import { requirePageAccess } from "@/lib/server/auth";
import { listSecurityEvents, SECURITY_ACTIONS, SECURITY_RETENTION_DAYS, type SecurityAction } from "@/lib/server/services/security-log.service";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Security log" };

export default async function SecurityLogPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await requirePageAccess("/dashboard/platform/security");
  const { before } = await searchParams;
  const { items, olderCursor } = await listSecurityEvents(before);

  return (
    <Page title="Security log" description={`Sign-ins and changes to access. Entries are kept for ${SECURITY_RETENTION_DAYS} days.`}>
      {items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Nothing yet" description="Sign-ins and changes to access show up here." />
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead>When (UTC)</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>What</TableHead>
              <TableHead>From</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell label="When" className="whitespace-nowrap text-muted-foreground">
                  {formatDateTime(entry.createdAt)}
                </TableCell>
                <TableCell label="Who" className="font-medium wrap-anywhere">
                  {entry.email}
                </TableCell>
                <TableCell label="What" className="wrap-anywhere">
                  {SECURITY_ACTIONS[entry.action as SecurityAction] ?? entry.action}
                  {entry.detail && `: ${entry.detail}`}
                </TableCell>
                <TableCell label="From" className="text-muted-foreground wrap-anywhere">
                  {entry.ip ?? ""}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(before || olderCursor) && (
        <div className="flex justify-end gap-2">
          {before && (
            <ButtonLink variant="outline" size="sm" href="/dashboard/platform/security">
              Newest
            </ButtonLink>
          )}
          {olderCursor && (
            <ButtonLink variant="outline" size="sm" href={`?before=${encodeURIComponent(olderCursor)}`}>
              Older
            </ButtonLink>
          )}
        </div>
      )}
    </Page>
  );
}
