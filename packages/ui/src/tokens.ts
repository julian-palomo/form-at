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
  /** Press feedback going in. ↔ --press-in-ms */
  pressInMs: 80,
  /** Press feedback springing back, with pressOutEasing's overshoot. ↔ --press-out-ms */
  pressOutMs: 160,
  /** ↔ --press-out-easing */
  pressOutEasing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  /** The bottom nav's [ ] gliding to the tapped tab. TS only (BracketCursor). */
  navCursorMs: 220,
  navCursorEasing: "cubic-bezier(.2,.8,.2,1)",
  /** The old page fading out on a tapped page change. TS only (PageLeave). */
  pageLeaveMs: 90,
  /** Each of the new page's first blocks rising 8px. ↔ --animate-block-rise */
  blockRiseMs: 240,
  /** Between one block's rise and the next. TS only (riseBlocks). */
  blockStaggerMs: 35,
  /** How many blocks get their own delay; later ones rise with the last. */
  blockStaggerCount: 5,
  /** The gold ring growing from a play button. ↔ --animate-ripple */
  rippleMs: 400,
  /** The wordmark switching on, on the first paint of a page load. ↔ --animate-wordmark-on */
  wordmarkOnMs: 600,
} as const;
