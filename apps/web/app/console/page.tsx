"use client";

import { ConsoleShell } from "../../components/shell";
import { Overview } from "../../components/console/overview";

export default function ConsolePage() {
  return (
    <ConsoleShell>
      <Overview />
    </ConsoleShell>
  );
}
