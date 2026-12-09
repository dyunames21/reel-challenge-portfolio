import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "꼬박꼬박 작업실",
    short_name: "꼬박꼬박",
    description: "인스타 릴스 업로드 인증 챌린지",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F5F4FF",
    theme_color: "#6C63FF",
    orientation: "portrait",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
