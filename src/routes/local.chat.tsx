import { createFileRoute } from "@tanstack/react-router";
import { LocalChat } from "@/components/local/ChatPage";

export const Route = createFileRoute("/local/chat")({ component: LocalChat });
