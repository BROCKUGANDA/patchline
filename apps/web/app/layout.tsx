import type { Metadata, Viewport } from "next";
import "./globals.css";
import { I18nProvider } from "../lib/i18n";

export const metadata: Metadata = {
  title: "PATCHLINE — one call, one connected response",
  description:
    "Voice-to-action infrastructure intelligence: community reports become connected incidents, reviewed dispatches and verified repairs.",
  applicationName: "PATCHLINE",
};

export const viewport: Viewport = {
  themeColor: "#091213",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
