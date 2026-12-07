import { SessionProvider } from "../../lib/session";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
