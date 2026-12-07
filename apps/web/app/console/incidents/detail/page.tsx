"use client";

import { Suspense } from "react";
import { IncidentDetailView } from "../../../../components/console/incident-detail";
import { ConsoleShell } from "../../../../components/shell";
import { SignalLoader } from "../../../../components/ui";

export default function IncidentDetailPage() {
  return (
    <ConsoleShell>
      <Suspense fallback={<SignalLoader label="Loading incident" />}>
        <IncidentDetailView />
      </Suspense>
    </ConsoleShell>
  );
}
