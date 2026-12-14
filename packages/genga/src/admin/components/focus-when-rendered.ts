const MAX_FRAMES = 60;

/**
 * Moves the focus to the element of `selector` after React renders it.
 * A single animation frame can come before the commit of the new rows, so the function tries again at each frame.
 */
export function focusWhenRendered(selector: string, frames = MAX_FRAMES) {
  window.requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) element.focus();
    else if (frames > 1) focusWhenRendered(selector, frames - 1);
  });
}
