import type { Metadata } from "next";
import { Nanum_Gothic_Coding } from "next/font/google";
import "./globals.css";
import PushSetup from "@/components/PushSetup";

const nanumGothicCoding = Nanum_Gothic_Coding({
  variable: "--font-korean",
  weight: "400",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "꼬박꼬박 작업실",
  description: "인스타 릴스 업로드 인증 챌린지",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "꼬박꼬박",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={nanumGothicCoding.variable}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css" />
      </head>
      <body>
        <PushSetup />
        {children}
      </body>
    </html>
  );
}
