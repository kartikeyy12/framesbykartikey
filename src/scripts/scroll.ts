import Lenis from "lenis";

/* Eases the scroll wheel, so the page glides to a stop instead of moving in steps. Touch screens and trackpads that
   already do this keep their own feel, the keyboard and the scroll bar work as usual, and reduced motion turns it off. */
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, autoRaf: true, anchors: true, stopInertiaOnNavigate: true });
  const viewer = document.querySelector<HTMLDialogElement>("#viewer")!;
  new MutationObserver(() => { if (viewer.open) lenis.stop(); else lenis.start(); }).observe(viewer, { attributes: true, attributeFilter: ["open"] });
}
