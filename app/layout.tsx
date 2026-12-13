import type { Metadata } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import SiteNav from "@/app/components/SiteNav";
import YahooAttribution from "@/app/components/YahooAttribution";
import "./globals.css";

// Apple platforms get SF Pro via the system stack; Inter is the off-Apple substitute.
// Inter (SIL Open Font License) is bundled as a local file: next/font/google fails on
// Vercel's builder ("next/font/google queries have exactly one entry").
// Latin subset, variable font; the weight ladder only uses 400 / 600 / 700.
const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  variable: "--font-inter",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Fantasy League History",
  description: "Visualize your Yahoo Fantasy Basketball league's full history — standings, head-to-head records, and all-time leaderboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SiteNav />
        {children}
        <YahooAttribution />
        <Analytics />
      </body>
    </html>
  );
}
