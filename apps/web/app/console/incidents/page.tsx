"use client";

import { Suspense } from "react";
import { IncidentList } from "../../../components/console/incident-list";
import { ConsoleShell } from "../../../components/shell";
import { SignalLoader } from "../../../components/ui";

export default function IncidentsPage() {
  return (
    <ConsoleShell>
      <Suspense fallback={<SignalLoader label="Loading incidents" />}>
        <IncidentList />
      </Suspense>
    </ConsoleShell>
  );
}
