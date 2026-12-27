import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { listenForQuestion, speakText, voiceInputSupported, voiceOutputSupported } from "../../lib/voice";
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
  const [isListening, setIsListening] = useState(false);
  const [readAnswersAloud, setReadAnswersAloud] = useState(false);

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
      if (readAnswersAloud) {
        speakText(data.answer);
      }
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const { errors } = form.formState;
  const questionText = form.watch("question") ?? "";
  const canSubmit = questionText.trim().length >= 2 && !askMutation.isPending;

  // Speak the question into the input box so the user can review or edit before sending.
  function askByVoice() {
    setIsListening(true);
    listenForQuestion(
      (spokenText) => {
        setIsListening(false);
        const text = spokenText.trim();
        form.setValue("question", text, { shouldValidate: true });
      },
      () => setIsListening(false)
    );
  }

  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4" aria-labelledby="ask-heading">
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
          <div key={index} className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <p className="font-medium text-ink">{exchange.question}</p>
            <p className="text-neutral-700">{exchange.answer}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {voiceInputSupported() && (
          <Button
            variant="outline"
            size="sm"
            aria-pressed={isListening}
            disabled={isListening || askMutation.isPending}
            onClick={askByVoice}
          >
            {isListening ? "Listening…" : "Ask by voice"}
          </Button>
        )}
        {voiceOutputSupported() && (
          <Button
            variant="outline"
            size="sm"
            aria-pressed={readAnswersAloud}
            onClick={() => setReadAnswersAloud((current) => !current)}
          >
            {readAnswersAloud ? "Reading answers aloud" : "Read answers aloud"}
          </Button>
        )}
      </div>

      <form
        className="space-y-1"
        noValidate
        onSubmit={form.handleSubmit((values) => askMutation.mutate(values.question))}
      >
        <div className="flex gap-2">
          <Input
            aria-label="Question for the match"
            placeholder="For example: who has the most wickets…"
            aria-invalid={errors.question ? "true" : "false"}
            aria-describedby={errors.question ? "ask-error" : undefined}
            {...form.register("question")}
          />
          <Button type="submit" disabled={!canSubmit}>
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
