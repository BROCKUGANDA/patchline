import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "../lib/i18n";

const grotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PATCHLINE — one call, one connected response",
  description:
    "Voice-to-action infrastructure intelligence: community reports become connected incidents, reviewed dispatches and verified repairs.",
  applicationName: "PATCHLINE",
  openGraph: {
    title: "PATCHLINE — one call, one connected response",
    description:
      "A Twilio Conversation Relay voice agent that turns one phone call into a connected, human-approved, evidence-verified repair.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#071011",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${grotesk.variable} ${inter.variable} ${plexMono.variable}`}>
      <body>
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
