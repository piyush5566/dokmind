import { createFileRoute } from "@tanstack/react-router";
import { LocalSettings } from "@/components/local/SettingsPage";

export const Route = createFileRoute("/local/settings")({ component: LocalSettings });
