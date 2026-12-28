import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/config/base-path";
import { siteConfig } from "@/config/site";

/** The web app manifest: what the browser shows when the site is added to the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: `${BASE_PATH}/dashboard`,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#005597",
    icons: [
      { src: `${BASE_PATH}/icons/app-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${BASE_PATH}/icons/app-512.png`, sizes: "512x512", type: "image/png" },
      // Android cuts its own shape out of this one, so the mark keeps away from the edge.
      { src: `${BASE_PATH}/icons/app-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
