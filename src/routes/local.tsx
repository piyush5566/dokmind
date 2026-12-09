import { createFileRoute } from "@tanstack/react-router";
import { LocalShell } from "@/components/local/LocalShell";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/local")({
  ssr: false,
  head: () => ({ meta: [
    { title: `${APP_NAME} Local — private, on-device` },
    { name: "description", content: "Your documents, search data and chats stay on this device. AI runs on your own computer." },
    { property: "og:title", content: `${APP_NAME} Local — private, on-device` },
    { property: "og:description", content: "Documents and AI that never leave your device." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: LocalShell,
});
