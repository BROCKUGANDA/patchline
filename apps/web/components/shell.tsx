"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSession } from "../lib/session";
import { SignalLoader } from "./ui";
import { Nav } from "./nav";
import { BrandMark } from "./icons";

export function ConsoleShell({ children }: { children: ReactNode }) {
  const { me, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !me) router.replace("/console/login/");
  }, [loading, me, router]);

  if (loading) {
    return (
      <div className="center" style={{ minHeight: "100vh" }}>
        <SignalLoader label="Resolving operations session" />
      </div>
    );
  }
  if (!me) return null;

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <Nav />
      <main className="main" id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

export function PageHead({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row page-head-actions">{actions}</div>}
    </header>
  );
}

export function ConsoleMark() {
  return <BrandMark size={20} />;
}
