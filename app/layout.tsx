import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { SessionProvider } from "@/components/session-provider";
import { siteBaseUrl } from "@/lib/site-url";
import "./globals.css";

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-bricolage-grotesque",
});

const publicSans = Public_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-public-sans",
});

export const metadata: Metadata = {
  title: "FindMaids",
  description: "FindMaids application foundation",
  // Validated base: an empty NEXTAUTH_URL must not throw at build time.
  metadataBase: new URL(siteBaseUrl()),
  openGraph: { siteName: "FindMaids", type: "website" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en-SG"
      className={`${bricolageGrotesque.variable} ${publicSans.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
