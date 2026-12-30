<script setup>
import { onBeforeUnmount, watch, useId } from 'vue';
import { X } from 'lucide-vue-next';
import { useDialogFocus } from '@/Composables/useDialogFocus';

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  maxWidth: { type: String, default: '560px' },
  maxHeight: { type: String, default: '' },
  closeLabel: { type: String, default: 'Close dialog' },
  showClose: { type: Boolean, default: true },
  initialFocusSelector: { type: String, default: '' },
  surfaceStyle: { type: Object, default: null },
  fallbackFocus: { type: Function, default: null },
  flushBody: { type: Boolean, default: false },
  closeOnEscape: { type: Boolean, default: true },
  closeOnBackdrop: { type: Boolean, default: true },
  closeDisabled: { type: Boolean, default: false },
});

const emit = defineEmits(['close']);
const titleId = `calm-modal-title-${useId()}`;
const subtitleId = `calm-modal-subtitle-${useId()}`;

const { dialog, initialFocus, keepTabInside } = useDialogFocus(
  () => props.open,
  () => (typeof props.fallbackFocus === 'function' ? props.fallbackFocus() : null),
  () => props.initialFocusSelector || '',
);

function handleKeydown(event) {
  if (!props.open) return;
  if (event.key === 'Escape') {
    if (!props.closeOnEscape || props.closeDisabled) return;
    event.preventDefault();
    emit('close');
  } else if (event.key === 'Tab' && dialog.value) {
    keepTabInside(event);
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof document === 'undefined') return;
    if (isOpen) {
      document.addEventListener('keydown', handleKeydown);
    } else {
      document.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', handleKeydown);
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="calm-modal">
      <div
        v-if="open"
        class="calm-modal__backdrop"
        @click.self="closeOnBackdrop && !closeDisabled && emit('close')"
      >
        <div
          ref="dialog"
          class="calm-modal__surface"
          role="dialog"
          aria-modal="true"
          :aria-label="ariaLabel || undefined"
          :aria-labelledby="ariaLabel ? undefined : titleId"
          :aria-describedby="subtitle ? subtitleId : undefined"
          :style="{
            ...(surfaceStyle || {}),
            maxWidth,
            ...(maxHeight ? { maxHeight } : {}),
          }"
        >
          <header class="calm-modal__head">
            <div class="calm-modal__title-wrap">
              <h2 :id="titleId" class="calm-modal__title">{{ title }}</h2>
              <p v-if="subtitle" :id="subtitleId" class="calm-modal__subtitle">{{ subtitle }}</p>
            </div>
            <div class="calm-modal__head-actions">
              <slot name="header-extra" />
              <button
                v-if="showClose"
                ref="initialFocus"
                type="button"
                class="calm-modal__close"
                :aria-label="closeLabel"
                :disabled="closeDisabled"
                @click="emit('close')"
              >
                <X :size="18" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div class="calm-modal__body" :class="{ 'calm-modal__body--flush': flushBody }">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="calm-modal__foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.calm-modal__backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: color-mix(in srgb, var(--ink-1) 42%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  overscroll-behavior: contain;
}

.calm-modal__surface {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(88dvh, 760px);
  overflow: hidden;
  border: 1px solid var(--surface-border);
  border-radius: var(--radius-hero, 24px);
  background: var(--surface-1);
  color: var(--ink-1);
  box-shadow: var(--card-elev-3);
  font-family: var(--font-base);
}

.calm-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--hairline);
}

.calm-modal__title-wrap {
  min-width: 0;
}

.calm-modal__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.1875rem;
  font-weight: 700;
  letter-spacing: var(--letter-spacing-tight);
  color: var(--ink-1);
  overflow-wrap: anywhere;
}

.calm-modal__subtitle {
  margin: 4px 0 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.calm-modal__head-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.calm-modal__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  cursor: pointer;
  transition: transform 0.14s var(--spring-smooth), background-color 0.14s ease, border-color 0.14s ease;
}

.calm-modal__close:hover {
  border-color: var(--hairline-strong);
}

.calm-modal__close:active {
  transform: scale(0.96);
}

.calm-modal__close:focus-visible {
  outline: 2px solid var(--ink-1);
  outline-offset: 2px;
}

.calm-modal__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 20px;
  overscroll-behavior: contain;
}

.calm-modal__body--flush {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}

.calm-modal__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 20px 18px;
  border-top: 1px solid var(--hairline);
}

.calm-modal-enter-active,
.calm-modal-leave-active {
  transition: opacity 0.16s ease;
}

.calm-modal-leave-active {
  pointer-events: none;
}

.calm-modal-enter-active .calm-modal__surface,
.calm-modal-leave-active .calm-modal__surface {
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;
}

.calm-modal-enter-from,
.calm-modal-leave-to {
  opacity: 0;
}

.calm-modal-enter-from .calm-modal__surface,
.calm-modal-leave-to .calm-modal__surface {
  opacity: 0;
  transform: translateY(12px) scale(0.985);
}

@media (max-width: 767px) {
  .calm-modal__backdrop {
    align-items: flex-end;
    padding: 0;
  }

  .calm-modal__surface {
    max-width: 100% !important;
    max-height: min(92dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 8px));
    border-bottom: 0;
    border-radius: var(--radius-hero, 24px) var(--radius-hero, 24px) 0 0;
  }

  .calm-modal__body--flush {
    overflow-y: auto;
  }

  .calm-modal__foot {
    padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  }

  .calm-modal-enter-from .calm-modal__surface,
  .calm-modal-leave-to .calm-modal__surface {
    transform: translateY(24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .calm-modal__close,
  .calm-modal-enter-active,
  .calm-modal-leave-active,
  .calm-modal-enter-active .calm-modal__surface,
  .calm-modal-leave-active .calm-modal__surface {
    transition: none;
    transform: none;
  }
}
</style>
