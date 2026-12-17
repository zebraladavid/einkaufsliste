"use client";
import { AuthGate } from "@/components/AuthGate";
import { ShoppingApp } from "@/components/ShoppingApp";

export default function Home() {
  return <AuthGate>{() => <ShoppingApp />}</AuthGate>;
}
