import { nextTick, ref, watch } from 'vue';

export function useDialogFocus(isOpen, fallbackTarget, initialFocusSelector = null) {
  const dialog = ref(null);
  const initialFocus = ref(null);
  let opener;

  watch(isOpen, async (open, previous) => {
    if (!open && previous === undefined) return;
    if (open) opener = document.activeElement;
    await nextTick();
    if (open !== isOpen()) return;
    if (open) {
      const selector = typeof initialFocusSelector === 'function' ? initialFocusSelector() : initialFocusSelector;
      const customTarget = selector && dialog.value ? dialog.value.querySelector(selector) : null;
      (customTarget || initialFocus.value)?.focus({ preventScroll: true });
    } else {
      const target = opener?.isConnected && opener !== document.body ? opener : fallbackTarget();
      target?.focus({ preventScroll: true });
    }
  }, { immediate: true });

  function keepTabInside(event) {
    const controls = [...dialog.value.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex]')]
      .filter(control => !control.matches(':disabled') && control.getAttribute('tabindex') !== '-1'
        && control.getClientRects().length && getComputedStyle(control).visibility === 'visible');
    const first = controls[0];
    const last = controls.at(-1);
    if (event.target !== (event.shiftKey ? first : last)) return;
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }

  return { dialog, initialFocus, keepTabInside };
}
