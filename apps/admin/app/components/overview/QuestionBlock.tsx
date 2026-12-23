import type { Part } from "~/utils/overviewSentences";

interface QuestionBlockProps {
  question: string;
  /** The answer, as the parts a sentence function returns. */
  answer?: Part[];
  /** What one bar is, what is counted and what is not. */
  howToRead: string;
  children?: React.ReactNode;
}

// One question of the Overview: the question, its answer in one sentence,
// the chart, and a note on how to read it.
export function QuestionBlock({ question, answer, howToRead, children }: QuestionBlockProps) {
  return (
    <section className="rounded-card border border-grey/10 bg-white/[0.03] p-4 sm:p-5">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-gold">{question}</h2>
      {answer && <Answer parts={answer} />}
      {children}
      <HowToRead>{howToRead}</HowToRead>
    </section>
  );
}

/** An answer in one sentence, its figures in bold. */
export function Answer({ parts }: { parts: Part[] }) {
  return (
    <p data-testid="answer" className="mt-2 text-lg leading-snug text-grey sm:text-xl">
      {parts.map((part, index) =>
        part.strong ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence never reorder
          <strong key={index} className="font-bold text-white">
            {part.text}
          </strong>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence never reorder
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
  );
}

export function HowToRead({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 rounded-card bg-black/40 px-3 py-2.5 text-sm leading-relaxed text-grey/70">
      <strong className="font-semibold text-white">How to read it.</strong> {children}
    </p>
  );
}

/** A small caption over a chart or a list. */
export function Caption({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-grey/70">{children}</p>;
}

/** Stands where a block's data couldn't be read: words, never a 0. */
export function Unavailable({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-card border border-dashed border-grey/20 px-3 py-3 text-sm text-grey/70">
      {children}
    </p>
  );
}
