import { NextResponse } from "next/server";
import { isAdminRole } from "@/lib/rbac";
import { parseListQuery, withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { listUserPage, USER_SORT_FIELDS } from "@/lib/server/services/user.service";
import { ROLES } from "@/lib/validation/user";

export const GET = withPermissionAndRateLimit(["platform:users"], async (request) => {
  const params = request.nextUrl.searchParams;
  const status = params.get("status");
  const role = ROLES.find((one) => one === params.get("role"));
  const { items, total } = await listUserPage({
    ...parseListQuery(params, USER_SORT_FIELDS),
    superAdmin: role && isAdminRole(role),
    verified: status === "verified" ? true : status === "pending" ? false : undefined,
  });
  return NextResponse.json({ data: items, total });
});
