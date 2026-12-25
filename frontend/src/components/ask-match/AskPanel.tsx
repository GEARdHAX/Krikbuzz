import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

// Same limits as the backend ask endpoint (backend/src/modules/ai/ai.controller.ts).
const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Ask a question of at least 2 characters")
    .max(300, "Questions can be up to 300 characters"),
});

type AskFormValues = z.infer<typeof askSchema>;

const SUGGESTED_QUESTIONS = [
  "Who is the top scorer?",
  "What is the current run rate?",
  "Who has taken the most wickets?",
];

interface AskPanelProps {
  matchId: string;
}

interface AskExchange {
  question: string;
  answer: string;
}

export function AskPanel({ matchId }: AskPanelProps) {
  const [history, setHistory] = useState<AskExchange[]>([]);

  const form = useForm<AskFormValues>({
    resolver: zodResolver(askSchema),
    defaultValues: { question: "" },
  });

  const askMutation = useMutation({
    mutationFn: (question: string) =>
      apiRequest<{ answer: string }>(`/api/matches/${matchId}/ask`, {
        method: "POST",
        body: JSON.stringify({ question }),
      }),
    onSuccess: (data, question) => {
      setHistory((previous) => [...previous, { question, answer: data.answer }]);
      form.reset();
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const { errors } = form.formState;

  return (
    <section className="space-y-3 rounded-lg border border-line bg-white p-4" aria-labelledby="ask-heading">
      <h2 id="ask-heading" className="text-base font-semibold text-ink">
        Ask the Match
      </h2>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTED_QUESTIONS.map((question) => (
          <Button
            key={question}
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={askMutation.isPending}
            onClick={() => askMutation.mutate(question)}
          >
            {question}
          </Button>
        ))}
      </div>

      <div className="space-y-2" role="log" aria-live="polite">
        {history.map((exchange, index) => (
          <div key={index} className="space-y-1 rounded-md bg-canvas p-3 text-sm">
            <p className="font-medium text-ink">{exchange.question}</p>
            <p className="text-neutral-700">{exchange.answer}</p>
          </div>
        ))}
      </div>

      <form
        className="space-y-1"
        noValidate
        onSubmit={form.handleSubmit((values) => askMutation.mutate(values.question))}
      >
        <div className="flex gap-2">
          <Input
            aria-label="Question for the match"
            placeholder="Ask about scores, players, wickets..."
            aria-invalid={errors.question ? "true" : "false"}
            aria-describedby={errors.question ? "ask-error" : undefined}
            {...form.register("question")}
          />
          <Button type="submit" disabled={askMutation.isPending}>
            Ask
          </Button>
        </div>
        {errors.question && (
          <p id="ask-error" className="text-xs text-red-600">
            {errors.question.message}
          </p>
        )}
      </form>
    </section>
  );
}
