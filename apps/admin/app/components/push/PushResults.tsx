import { QuestionBlock, Unavailable } from "~/components/overview/QuestionBlock";
import type { PushResult } from "~/data/push-opens";
import { PUSH_HOW_TO_READ, listensText, pushAnswer, pushOpensText } from "~/utils/pushSentences";

interface PushResultsProps {
  /** The recent pushes, newest first; null when they couldn't be read. */
  results: PushResult[] | null;
}

function fmtSentAt(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/London",
  });
}

// What each recent push was followed by: its push opens and the listens
// started after it against those before, with who sent it underneath.
export function PushResults({ results }: PushResultsProps) {
  return (
    <QuestionBlock
      question="Do pushes bring people back?"
      answer={pushAnswer(results)}
      howToRead={PUSH_HOW_TO_READ}
    >
      {results === null && <Unavailable>The pushes couldn't be read.</Unavailable>}
      {results !== null && results.length > 0 && (
        <ul aria-label="recent pushes" className="mt-4 divide-y divide-grey/10">
          {results.map((result, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two pushes can share a millisecond, and the list never reorders
            <li key={`${result.sentAt}-${index}`} className="space-y-1 py-3 first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-semibold text-white [overflow-wrap:anywhere]">
                  {result.title}
                </span>
                <span className="font-mono text-xs text-grey/70">{fmtSentAt(result.sentAt)}</span>
              </p>
              <p className="text-sm text-white">{pushOpensText(result)}</p>
              <p className="text-sm text-grey">{listensText(result)}</p>
              <p className="text-xs text-grey/70 [overflow-wrap:anywhere]">
                sent by {result.sentByEmail} · {result.failedCount} failed ·{" "}
                {result.deadRemovedCount} removed
              </p>
            </li>
          ))}
        </ul>
      )}
    </QuestionBlock>
  );
}
