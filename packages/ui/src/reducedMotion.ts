// Whether the viewer asked for reduced motion. Motion started from JavaScript
// (Web Animations, a ripple, a cloned page) checks this before it runs: the
// global reduced-motion rule in tokens.css only reaches CSS animations and
// transitions. False where matchMedia doesn't exist (the server, jsdom).
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
