const MAX_FRAMES = 60;

/**
 * Moves the focus to the element of `selector` after React renders it.
 * A single animation frame can come before the commit of the new rows, so the function tries again at each frame.
 * If the user moves the focus to another element in the meantime, the function stops.
 */
export function focusWhenRendered(selector: string) {
  const start = document.activeElement;
  let frames = MAX_FRAMES;
  const attempt = () => {
    const current = document.activeElement;
    if (current !== start && current !== document.body) return;
    const element = document.querySelector<HTMLElement>(selector);
    if (element) element.focus();
    else if (--frames > 0) window.requestAnimationFrame(attempt);
  };
  window.requestAnimationFrame(attempt);
}
