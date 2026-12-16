import { cn } from "@form-at/ui";

export type Granularity = "weeks" | "days";

const OPTIONS: readonly Granularity[] = ["weeks", "days"];

// Chooses whether the Overview's charts draw one bar a week or one a day.
export function GranularitySwitch({
  value,
  onChange,
}: {
  value: Granularity;
  onChange: (value: Granularity) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups two toggle buttons
    <div
      role="group"
      aria-label="bars per"
      className="inline-flex shrink-0 overflow-hidden rounded-card border border-grey/20"
    >
      {OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "px-3 py-1.5 text-xs",
            value === option ? "bg-white/10 text-white" : "text-grey/70 hover:text-white",
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
