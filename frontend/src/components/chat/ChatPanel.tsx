import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Input } from "../ui/input";
import type { ChatMessage } from "../../types";

// Same limits as the backend (backend/src/modules/chat/chat.schema.ts).
const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write a message first")
    .max(300, "Messages can be up to 300 characters"),
});

type ChatFormValues = z.infer<typeof chatSchema>;

interface ChatPanelProps {
  matchId: string;
  signedIn: boolean;
}

function formatTime(createdAt: string): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPanel({ matchId, signedIn }: ChatPanelProps) {
  const queryClient = useQueryClient();

  const messagesQuery = useQuery({
    queryKey: ["chat", matchId],
    queryFn: () => apiRequest<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`),
  });

  const form = useForm<ChatFormValues>({
    resolver: zodResolver(chatSchema),
    defaultValues: { text: "" },
  });

  const sendMutation = useMutation({
    mutationFn: (values: ChatFormValues) =>
      apiRequest<{ message: ChatMessage }>(`/api/matches/${matchId}/chat`, {
        method: "POST",
        body: JSON.stringify({ text: values.text }),
      }),
    onSuccess: () => {
      form.reset();
      // Reload so the sender sees their message even if the live socket is down.
      void queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
    },
    onError: (error: Error) => {
      // Moderation blocks (HTTP 422) and rate limits (HTTP 429) arrive here with the server's message.
      toast.error(error.message);
    },
  });

  const messages = messagesQuery.data?.messages ?? [];
  const { errors } = form.formState;

  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-labelledby="chat-heading">
      <h2 id="chat-heading" className="text-base font-semibold text-ink">
        Fan chat
      </h2>

      <ScrollArea className="h-72 pr-3">
      <div className="space-y-2" role="log" aria-live="polite">
        {messagesQuery.isError && (
          <p className="text-sm text-red-700">Chat is unavailable right now.</p>
        )}
        {messages.map((message) => (
          <div key={message.id} className="rounded-md bg-muted px-3 py-2">
            <p className="text-xs font-medium text-ink">
              {message.userName}{" "}
              <time className="font-normal text-neutral-600" dateTime={message.createdAt}>
                {formatTime(message.createdAt)}
              </time>
            </p>
            <p className="text-sm text-neutral-700">{message.text}</p>
          </div>
        ))}
        {!messagesQuery.isError && messages.length === 0 && (
          <p className="text-sm text-neutral-500">No messages yet. Say hello!</p>
        )}
      </div>
      </ScrollArea>

      {signedIn ? (
        <form
          className="space-y-1"
          noValidate
          onSubmit={form.handleSubmit((values) => sendMutation.mutate(values))}
        >
          <div className="flex gap-2">
            <Input
              aria-label="Chat message"
              placeholder="For example: great over, Kohli…"
              aria-invalid={errors.text ? "true" : "false"}
              aria-describedby={errors.text ? "chat-error" : undefined}
              {...form.register("text")}
            />
            <Button type="submit" size="icon" aria-label="Send message" disabled={sendMutation.isPending}>
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {errors.text && (
            <p id="chat-error" className="text-xs text-red-600">
              {errors.text.message}
            </p>
          )}
        </form>
      ) : (
        <p className="text-xs text-neutral-600">
          <Link to="/profile" className="font-medium text-primary underline">
            Sign in
          </Link>{" "}
          to join the chat.
        </p>
      )}

    </section>
  );
}
