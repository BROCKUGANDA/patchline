"use client";

import { CallCentre } from "../../../components/console/call-centre";
import { ConsoleShell } from "../../../components/shell";

export default function CallsPage() {
  return (
    <ConsoleShell>
      <CallCentre />
    </ConsoleShell>
  );
}
