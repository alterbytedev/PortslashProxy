/** The dashboard shares its address with the apps, so everything of it is below this. The proxy knows the same word: services/proxy/routes.py */
export const BASE_PATH = "/portslash" as const;
/** Starts the name of every cookie. The proxy takes these out before an app sees a request. */
export const COOKIE_PREFIX = "portslash" as const;
