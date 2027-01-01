/** Whether this account gets into an app that needs a sign-in. The gate and the list of apps both ask here. */
export function canOpen({ email, admin }: { email: string; admin: boolean }, people: readonly string[]): boolean {
  return admin || people.length === 0 || people.includes(email.toLowerCase());
}
