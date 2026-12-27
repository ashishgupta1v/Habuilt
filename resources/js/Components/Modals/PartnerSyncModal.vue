<script setup>
import { Users, X } from 'lucide-vue-next';

defineProps({
  isOpen: Boolean,
  partnerName: { type: String, default: 'Partner' },
  partnerStatus: { type: String, default: null },
});
const emit = defineEmits(['close']);
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <div class="modal-card modal-card--partner-sync" role="dialog" aria-modal="true" aria-labelledby="partner-sync-title">
      <div class="modal-header">
        <div class="modal-header__title-wrap">
          <Users class="icon-md partner-sync-icon" aria-hidden="true" />
          <h3 id="partner-sync-title" class="modal-header__title">{{ partnerName }}’s day</h3>
        </div>
        <button type="button" class="modal-close-btn" aria-label="Close partner status" @click="emit('close')">
          <X class="icon-sm" />
        </button>
      </div>
      <p class="partner-modal-body" role="status">
        {{ partnerStatus === 'kept' ? 'Kept' : partnerStatus === 'not_yet' ? 'Not yet' : 'Status unavailable' }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.partner-sync-icon {
  color: var(--cat-family-ink);
}
</style>