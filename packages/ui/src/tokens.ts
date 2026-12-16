// Single source of truth for design tokens used in JS/TS contexts (e.g. canvas).
// Kept in sync with the @theme block in tokens.css — see tokens.test.ts.
export const colors = {
  gold: "#c58538",
  black: "#161615",
  purple: "#43437a",
  grey: "#cbcbcb",
} as const;

// Motion durations. The budgets behind them: a page change takes the swipe's
// time, the first visit shows everything within 0.6s, and nothing that starts
// by itself runs past 5s (WCAG 2.2.2). The CSS side is the --animate-* tokens
// in tokens.css; tokens.test.ts checks each pair marked ↔.
export const motion = {
  /** A page change, by swipe or tap. ↔ --animate-fade-in */
  pageChangeMs: 220,
  /** The header and the home on the first visit. ↔ --animate-first-visit-in */
  firstVisitMs: 600,
  /** The bottom nav and the swipe dots coming in. TS only. */
  navInMs: 300,
  /** A modal opening. ↔ --animate-modal-in */
  modalInMs: 250,
  /** A card rising into a list. ↔ --animate-card-in */
  cardInMs: 250,
  /** Between one card's entry and the next. TS only. */
  cardStaggerMs: 40,
  /** The latest any card in a list starts its entry. TS only. */
  cardStaggerMaxMs: 300,
  /** A panel folding open or shut, such as the sets page's filter rows. TS only. */
  panelFoldMs: 300,
  /** One cycle of the border pulse. ↔ --animate-border-pulse */
  borderPulseCycleMs: 2000,
  /** How many cycles the border pulse runs before it stops. */
  borderPulseCycles: 2,
  /** One blink of the colon in a DJ's name (BrandTitle). ↔ --animate-blink */
  blinkCycleMs: 1000,
  /** How many times it blinks before it stops. */
  blinkCycles: 4,
} as const;
