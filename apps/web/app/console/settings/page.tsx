"use client";

import { Settings } from "../../../components/console/settings";
import { ConsoleShell } from "../../../components/shell";

export default function SettingsPage() {
  return (
    <ConsoleShell>
      <Settings />
    </ConsoleShell>
  );
}
