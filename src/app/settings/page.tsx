"use client";
import { AuthGate } from "@/components/AuthGate";
import { Settings } from "@/components/Settings";

export default function SettingsPage() {
  return <AuthGate>{() => <Settings />}</AuthGate>;
}
