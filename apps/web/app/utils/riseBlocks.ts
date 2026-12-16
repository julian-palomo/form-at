import { prefersReducedMotion } from "@form-at/ui";
import { motion } from "@form-at/ui/tokens";

/**
 * A tapped page change's entrance: the new page's first blocks rise 8px with
 * a fade (--animate-block-rise in tokens.css), blockStaggerMs apart, and
 * every block after the blockStaggerCount-th rises with it.
 *
 * The blocks are found from `root` down, through any lone wrapper (JSON-LD
 * scripts aside) that holds two or more: most pages are a `<script>` and one
 * `div.flex-1` around their content.
 *
 * It marks each block with `data-rise` and its delay in `--rise-delay`, never
 * an inline animation, and takes both off when that block's rise ends, so
 * React's own styles on the node are left as they were: on animationend or
 * animationcancel, or once the rise would be over if neither comes. Marked
 * blocks are skipped, so a page that calls it twice rises once, and so is a
 * block with an inline animation of its own. Nothing with reduced motion.
 */
// How long after a block's rise should have ended its marks go regardless.
const RISE_SLACK_MS = 500;

export function riseBlocks(root: Element): void {
  if (prefersReducedMotion()) return;
  let node = root;
  for (;;) {
    const children = contentChildren(node);
    const [only] = children;
    // Into a lone wrapper only when it holds blocks; a lone block with a
    // single child is the one block, and rises whole.
    if (children.length !== 1 || !only || contentChildren(only).length < 2) break;
    node = only;
  }
  contentChildren(node).forEach((block, index) => {
    if (!(block instanceof HTMLElement) || block.hasAttribute("data-rise")) return;
    // A block with an inline animation of its own (HomeCta's pulse and its
    // delay) keeps it: the rise would replace the one and lose to the other.
    if (block.style.animationName || block.style.animationDelay) return;
    const delay = Math.min(index, motion.blockStaggerCount - 1) * motion.blockStaggerMs;
    block.setAttribute("data-rise", "");
    block.style.setProperty("--rise-delay", `${delay}ms`);
    const done = () => {
      window.clearTimeout(fallback);
      block.removeAttribute("data-rise");
      block.style.removeProperty("--rise-delay");
      block.removeEventListener("animationend", onEnd);
      block.removeEventListener("animationcancel", onEnd);
    };
    const onEnd = (e: Event) => {
      if (e.target === block && (e as AnimationEvent).animationName === "block-rise") done();
    };
    block.addEventListener("animationend", onEnd);
    block.addEventListener("animationcancel", onEnd);
    // A block that never animates (hidden at this width) sends neither
    // event: its marks go once its rise would have ended.
    const fallback = window.setTimeout(done, delay + motion.blockRiseMs + RISE_SLACK_MS);
  });
}

function contentChildren(node: Element): Element[] {
  return [...node.children].filter((child) => child.tagName !== "SCRIPT");
}
