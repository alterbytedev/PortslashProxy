import { describe, expect, it } from "vitest";
import { getPermissions, getRoleName, isAllowed, PERMISSIONS } from "@/lib/rbac";

const visitor = getPermissions({ superAdmin: false });

describe("the two kinds of accounts", () => {
  it("an admin may do everything", () => {
    expect(getPermissions({ superAdmin: true })).toEqual(PERMISSIONS);
    expect(getRoleName({ superAdmin: true })).toBe("Admin");
  });

  it("a visitor opens the apps and their own account, and changes nothing of the server", () => {
    expect([...visitor]).toEqual(["app:dashboard", "app:account"]);
    expect(getRoleName({ superAdmin: false })).toBe("Visitor");
  });
});

it("asks for all of them, or for one", () => {
  expect(isAllowed(visitor, ["app:account", "platform:users"])).toBe(false);
  expect(isAllowed(visitor, ["app:account", "platform:users"], "any")).toBe(true);
  expect(isAllowed(visitor, ["platform:users"], "any")).toBe(false);
});
