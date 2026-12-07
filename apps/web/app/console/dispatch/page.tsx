"use client";

import { DispatchCentre } from "../../../components/console/dispatch";
import { ConsoleShell } from "../../../components/shell";

export default function DispatchPage() {
  return (
    <ConsoleShell>
      <DispatchCentre />
    </ConsoleShell>
  );
}
