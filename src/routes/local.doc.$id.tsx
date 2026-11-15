import { createFileRoute } from "@tanstack/react-router";
import { LocalDoc, validateDocSearch } from "@/components/local/DocPage";

export const Route = createFileRoute("/local/doc/$id")({ validateSearch: validateDocSearch, component: LocalDoc });
