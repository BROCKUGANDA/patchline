"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark, IconAnalytics, IconAsset, IconCall, IconDispatch, IconIncident, IconIntegrations, IconLogout, IconOverview, IconSettings } from "./icons";
import { useSession } from "../lib/session";

const LINKS = [
  { href: "/console", label: "Overview", icon: IconOverview },
  { href: "/console/calls", label: "Call centre", icon: IconCall },
  { href: "/console/incidents", label: "Incidents", icon: IconIncident },
  { href: "/console/assets", label: "Assets", icon: IconAsset },
  { href: "/console/dispatch", label: "Dispatch", icon: IconDispatch },
  { href: "/console/analytics", label: "Analytics", icon: IconAnalytics },
  { href: "/console/integrations", label: "Integrations", icon: IconIntegrations },
  { href: "/console/settings", label: "Settings", icon: IconSettings },
];

export function Nav() {
  const pathname = usePathname();
  const { me, logout } = useSession();
  return (
    <nav className="nav" aria-label="Operations console">
      <Link href="/console" className="nav-brand" aria-label="PATCHLINE home">
        <BrandMark size={30} />
        <span>
          <strong>PATCHLINE</strong>
          <small>Signal Fabric</small>
        </span>
      </Link>
      <div className="nav-section-label">Operations</div>
      {LINKS.map((l) => {
        const active = l.href === "/console" ? pathname === "/console" : pathname?.startsWith(l.href);
        const Icon = l.icon;
        return (
          <Link key={l.href} href={l.href} className="nav-link" aria-current={active ? "page" : undefined}>
            <Icon size={16} />
            <span>{l.label}</span>
          </Link>
        );
      })}
      {me && (
        <button
          type="button"
          className="nav-signout"
          onClick={() => void logout().then(() => { window.location.href = "/console/login/"; })}
        >
          <IconLogout size={16} />
          <span>Sign out</span>
        </button>
      )}
      <div className="nav-foot">
        {me && (
          <>
            <div>
              <div style={{ color: "var(--fg)", fontWeight: 600 }}>{me.name}</div>
              <div>{me.tenantName}</div>
              <div className="mono" style={{ color: "var(--electric-teal)" }}>{me.role}</div>
            </div>
            <button type="button" className="btn ghost" onClick={() => void logout().then(() => { window.location.href = "/console/login/"; })}>
              <IconLogout size={14} /> Sign out
            </button>
          </>
        )}
      </div>
    </nav>
  );
}
