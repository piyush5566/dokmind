import { createFileRoute } from "@tanstack/react-router";
import { LocalDocs } from "@/components/local/DocsPage";

export const Route = createFileRoute("/local/")({ component: LocalDocs });
