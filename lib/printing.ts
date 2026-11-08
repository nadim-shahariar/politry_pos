let finishPreviousPrint: (() => void) | undefined;

/** Print a snapshot of one report without including other open app windows. */
export function printReport(report: HTMLElement | null): void {
  if (!report) return;
  finishPreviousPrint?.();

  const printRoot = document.createElement("div");
  printRoot.id = "accinv-print-root";
  const snapshot = report.cloneNode(true) as HTMLElement;
  snapshot.classList.remove("h-full", "min-h-full");
  snapshot.style.height = "auto";
  snapshot.style.minHeight = "0";
  // cloneNode copies markup, but current form values may only exist as DOM properties.
  const controls = report.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select");
  const copiedControls = snapshot.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select");
  controls.forEach((control, index) => {
    const copy = copiedControls[index];
    copy.value = control.value;
    if (control instanceof HTMLInputElement && copy instanceof HTMLInputElement) copy.checked = control.checked;
  });
  printRoot.appendChild(snapshot);
  document.body.appendChild(printRoot);
  document.body.dataset.printingReport = "true";

  const cleanup = () => {
    printRoot.remove();
    delete document.body.dataset.printingReport;
    window.removeEventListener("afterprint", cleanup);
    if (finishPreviousPrint === cleanup) finishPreviousPrint = undefined;
  };
  finishPreviousPrint = cleanup;
  window.addEventListener("afterprint", cleanup);
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
