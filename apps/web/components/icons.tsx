import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...props }: IconProps, children: React.ReactNode, viewBox = "0 0 24 24") {
  return (
    <svg width={size} height={size} viewBox={viewBox} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

/** PATCHLINE brand mark: a broken connection restored between two endpoints. */
export function BrandMark({ size = 28, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" {...props}>
      <circle cx="6" cy="16" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="26" cy="16" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9.5 16h4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18.3 16h4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M14.6 12.2l2.8 7.6" stroke="var(--signal-lime, #c7f36b)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export const IconOverview = (p: IconProps) => base(p, (<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M17.5 14v7M14 17.5h7" /></>));
export const IconCall = (p: IconProps) => base(p, (<path d="M5 4h3l2 5-2.5 1.5a12 12 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />));
export const IconIncident = (p: IconProps) => base(p, (<><path d="M12 3 2.5 20h19L12 3z" /><path d="M12 10v4.5M12 17.2v.2" /></>));
export const IconAsset = (p: IconProps) => base(p, (<><rect x="4" y="10" width="16" height="10" rx="1.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" /></>));
export const IconDispatch = (p: IconProps) => base(p, (<><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8 16 16 8M3 8h4M17 16h4" /></>));
export const IconAnalytics = (p: IconProps) => base(p, (<><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-5M12 16V7M16 16v-8" /></>));
export const IconIntegrations = (p: IconProps) => base(p, (<><rect x="3" y="3" width="6" height="6" rx="1.5" /><rect x="15" y="15" width="6" height="6" rx="1.5" /><path d="M9 6h4.5A2.5 2.5 0 0 1 16 8.5V15" /></>));
export const IconSettings = (p: IconProps) => base(p, (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></>));

export const IconWater = (p: IconProps) => base(p, (<path d="M12 3s-6 6.5-6 11a6 6 0 0 0 12 0c0-4.5-6-11-6-11z" />));
export const IconPower = (p: IconProps) => base(p, (<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />));
export const IconLight = (p: IconProps) => base(p, (<><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 1.9V18h5.2v-2.2c0-.7.3-1.4.9-1.9A6 6 0 0 0 12 3z" /></>));
export const IconRoad = (p: IconProps) => base(p, (<><path d="M4 21 10 3M20 21 14 3" /><path d="M12 7v2M12 12v2M12 17v2" /></>));
export const IconBuilding = (p: IconProps) => base(p, (<><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" /></>));
export const IconReport = (p: IconProps) => base(p, (<><path d="M5 3h10l4 4v14H5z" /><path d="M15 3v4h4M8 12h8M8 16h5" /></>));
export const IconTeam = (p: IconProps) => base(p, (<><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17.5" cy="9.5" r="2.3" /><path d="M16 15.6a4.6 4.6 0 0 1 5 4.4" /></>));
export const IconVerify = (p: IconProps) => base(p, (<><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16.5 9.5" /></>));
export const IconRoute = (p: IconProps) => base(p, (<><circle cx="5" cy="6" r="2.2" /><circle cx="19" cy="18" r="2.2" /><path d="M7 6h7a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h8" /></>));
export const IconSearch = (p: IconProps) => base(p, (<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>));
export const IconBell = (p: IconProps) => base(p, (<><path d="M6 8a6 6 0 1 1 12 0c0 7 2 8 2 8H4s2-1 2-8" /><path d="M10 20a2 2 0 0 0 4 0" /></>));
export const IconWarn = (p: IconProps) => base(p, (<><path d="M12 3 2.5 20h19L12 3z" /><path d="M12 10v4.5M12 17.2v.2" /></>));
export const IconLoom = (p: IconProps) => base(p, (<><circle cx="12" cy="12" r="2.5" /><circle cx="4" cy="5" r="1.8" /><circle cx="20" cy="5" r="1.8" /><circle cx="4" cy="19" r="1.8" /><circle cx="20" cy="19" r="1.8" /><path d="M10.2 10.5 5.5 6.4M13.8 10.5l4.7-4.1M10.2 13.5l-4.7 4.1M13.8 13.5l4.7 4.1" /></>));
export const IconPhone = IconCall;
export const IconLogout = (p: IconProps) => base(p, (<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>));
export const IconChevron = (p: IconProps) => base(p, (<path d="m9 6 6 6-6 6" />));
export const IconRefresh = (p: IconProps) => base(p, (<><path d="M21 12a9 9 0 1 1-2.6-6.4" /><path d="M21 3v6h-6" /></>));
export const IconClock = (p: IconProps) => base(p, (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>));
export const IconPlus = (p: IconProps) => base(p, (<path d="M12 5v14M5 12h14" />));
export const IconMap = (p: IconProps) => base(p, (<><path d="M9 4 3 6.5v14L9 18l6 2.5 6-2.5v-14L15 6.5 9 4z" /><path d="M9 4v14M15 6.5v14" /></>));

export function categoryIcon(category: string): (p: IconProps) => React.JSX.Element {
  const table: Record<string, (p: IconProps) => React.JSX.Element> = {
  WATER: IconWater,
  ELECTRICAL: IconPower,
  STREETLIGHTING: IconLight,
  ROADS_DRAINAGE: IconRoad,
  COMMUNITY_FACILITY: IconBuilding,
  OTHER: IconAsset,
  };
  return table[category] ?? IconAsset;
}
