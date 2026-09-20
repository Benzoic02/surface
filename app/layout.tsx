import type { Metadata } from "next";
import { Urbanist, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import SurfaceLoadingTransition from "@/components/layout/SurfaceLoadingTransition";
import "./globals.css";

// Primary UI font — headings, nav, buttons, cards, labels
const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"], // per design system: avoid 800+
  variable: "--font-urbanist",
  display: "swap",
});

// Monospace — code, PR metadata, file paths, scores, Git SHAs
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Surface — Attention Intelligence Platform",
  description:
    "Surface compresses pull requests into the smallest set of changes that require human judgment.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${urbanist.variable} ${jetbrainsMono.variable}`}>
      <body suppressHydrationWarning className="bg-bg-primary font-sans text-content-secondary antialiased">
        {children}
        <Suspense fallback={null}>
          <SurfaceLoadingTransition />
        </Suspense>
      </body>
    </html>
  );
}
