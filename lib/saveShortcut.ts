/** Route shortcuts to the active window, using the existing button action. */
function triggerAction(event: KeyboardEvent, root: HTMLElement, key: string, selector: string): void {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.key.toLowerCase() !== key) return;
  if (root.querySelector('[data-save-blocker="true"], [role="dialog"][aria-modal="true"]')) return;
  const save = Array.from(root.querySelectorAll<HTMLButtonElement>(selector))
    .find((button) => !button.disabled && !button.closest('[hidden], fieldset:disabled'));
  if (!save) return;
  event.preventDefault();
  if (!event.repeat) save.click();
}

export function triggerSaveShortcut(event: KeyboardEvent, root: HTMLElement): void {
  triggerAction(event, root, 's', 'button[data-save-shortcut]');
}
export function triggerPrintShortcut(event: KeyboardEvent, root: HTMLElement): void {
  triggerAction(event, root, 'p', 'button[data-print-shortcut]');
}
