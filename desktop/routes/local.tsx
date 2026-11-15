import { createFileRoute } from "@tanstack/react-router";
import { LocalShell } from "@/components/local/LocalShell";

export const Route = createFileRoute("/local")({
  component: LocalShell,
});
