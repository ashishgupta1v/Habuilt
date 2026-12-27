<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import {
  X,
  Share2,
  Download,
  Copy,
  Check,
  Sparkles,
  Users,
} from 'lucide-vue-next';

const props = defineProps({
  isOpen: { type: Boolean, default: false },
  displayName: { type: String, default: 'Habuilt Member' },
  levelTitle: { type: String, default: 'Practitioner' },
  level: { type: Number, default: 1 },
  streak: { type: Number, default: 0 },
  wallet: { type: Number, default: 0 },
  todayPoints: { type: Number, default: 0 },
  todayTarget: { type: Number, default: 15 },
  tierTitle: { type: String, default: 'Full target' },
  completedCount: { type: Number, default: 0 },
  totalHabits: { type: Number, default: 0 },
  performanceGrade: { type: Object, default: () => ({ grade: '', text: 'Your check-ins' }) },
  completedHabitsList: { type: Array, default: () => [] },
  dateLabel: { type: String, default: '' },
  // Partner Status Props
  isPartnerPaired: { type: Boolean, default: false },
  partnerDisplayName: { type: String, default: 'Partner' },
  partnerDay: { type: Object, default: null },
});

const emit = defineEmits(['close', 'toast', 'open-partner-pair']);

const activeMode = ref('solo'); // 'solo' | 'couple'
const canvasRef = ref(null);
const previewImageSrc = ref('');
const isGenerating = ref(false);
const copiedImage = ref(false);
const copiedCaption = ref(false);

const setMode = (mode) => {
  activeMode.value = mode;
  renderCurrentCanvas();
};

const formattedDate = computed(() => {
  if (props.dateLabel) return props.dateLabel;
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
});

const partnerStatusLabel = computed(() => {
  if (props.partnerDay?.status === 'kept') return 'Kept';
  if (props.partnerDay?.status === 'not_yet') return 'Not yet';
  return 'Status unavailable';
});

const shareCaptionText = computed(() => {
  if (activeMode.value === 'couple' && props.isPartnerPaired) {
    return `Habuilt, together\n${props.displayName} and ${props.partnerDisplayName}\n${props.partnerDay?.date || ''} ${partnerStatusLabel.value}`;
  }
  return `Habuilt — ${formattedDate.value}\n${props.displayName}\nStreak: ${props.streak} days. Points saved: ${props.wallet}\n${props.tierTitle}: ${props.todayPoints}/${props.todayTarget} pts\n${props.completedCount}/${props.totalHabits} habits kept\n\nhttps://habuilt.com`;
});

// Helper: draw smooth rounded rectangle
const drawRoundRect = (ctx, x, y, w, h, r) => {
  if (w < 2 * r) r = w / 2;
  if (h < 2 * r) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

// ── Solo Scorecard Canvas Renderer (1080x1920 9:16) ──
const generateScorecardCanvas = async () => {
  isGenerating.value = true;
  await nextTick();

  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const canvas = canvasRef.value;
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const width = 1080;
  const height = 1920;

  canvas.width = width;
  canvas.height = height;

  // 1. Deep Obsidian Base Gradient
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#F7F8F2');
  bgGrad.addColorStop(0.25, '#F7F8F2');
  bgGrad.addColorStop(0.6, '#F7F8F2');
  bgGrad.addColorStop(0.85, '#F7F8F2');
  bgGrad.addColorStop(1, '#F7F8F2');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Ambient Glow Orbs
  const goldOrb = ctx.createRadialGradient(880, 260, 20, 880, 260, 520);
  goldOrb.addColorStop(0, 'rgba(217, 242, 122, 0.45)');
  goldOrb.addColorStop(1, 'rgba(200, 164, 86, 0)');
  ctx.fillStyle = goldOrb;
  ctx.fillRect(0, 0, width, height);

  const emeraldOrb = ctx.createRadialGradient(180, 920, 20, 180, 920, 580);
  emeraldOrb.addColorStop(0, 'rgba(217, 242, 122, 0.35)');
  emeraldOrb.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = emeraldOrb;
  ctx.fillRect(0, 0, width, height);

  const indigoOrb = ctx.createRadialGradient(920, 1380, 20, 920, 1380, 550);
  indigoOrb.addColorStop(0, 'rgba(217, 242, 122, 0)');
  indigoOrb.addColorStop(1, 'rgba(99, 102, 241, 0)');
  ctx.fillStyle = indigoOrb;
  ctx.fillRect(0, 0, width, height);

  const bottomGold = ctx.createRadialGradient(380, 1800, 20, 380, 1800, 500);
  bottomGold.addColorStop(0, '#F7F8F2');
  bottomGold.addColorStop(1, 'rgba(200, 164, 86, 0)');
  ctx.fillStyle = bottomGold;
  ctx.fillRect(0, 0, width, height);

  // 3. Luxurious Borders
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 4;
  drawRoundRect(ctx, 36, 36, width - 72, height - 72, 44);
  ctx.stroke();

  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 2;
  drawRoundRect(ctx, 48, 48, width - 96, height - 96, 34);
  ctx.stroke();

  // 4. Top Story Header Badge
  const topPillGrad = ctx.createLinearGradient(width / 2 - 200, 75, width / 2 + 200, 120);
  topPillGrad.addColorStop(0, '#D9F27A');
  topPillGrad.addColorStop(1, '#D9F27A');
  ctx.fillStyle = topPillGrad;
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, width / 2 - 220, 75, 440, 46, 23);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0C110D';
  ctx.font = '800 17px "Inter", -apple-system, sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText("Today's list", width / 2, 105);

  // 5. Brand Header & Date Badge
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 52px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText('HABUILT', 85, 195);

  ctx.fillStyle = '#3A4338';
  ctx.font = '700 18px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText('Habit tracker', 85, 228);

  // Date Tag on Right
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, width - 425, 165, 340, 64, 18);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0C110D';
  ctx.font = '700 20px "Inter", sans-serif';
  ctx.fillText(formattedDate.value, width - 255, 206);

  // Header Divider
  const headerLine = ctx.createLinearGradient(85, 260, width - 85, 260);
  headerLine.addColorStop(0, '#E4E6DC');
  headerLine.addColorStop(0.5, 'rgba(255, 255, 255, 0.25)');
  headerLine.addColorStop(1, '#E4E6DC');
  ctx.strokeStyle = headerLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(85, 260);
  ctx.lineTo(width - 85, 260);
  ctx.stroke();

  // 6. User Profile Card
  const profileCardGrad = ctx.createLinearGradient(85, 290, width - 85, 430);
  profileCardGrad.addColorStop(0, '#ffffff');
  profileCardGrad.addColorStop(1, '#ffffff');
  ctx.fillStyle = profileCardGrad;
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, 85, 290, width - 170, 140, 24);
  ctx.fill();
  ctx.stroke();

  // Avatar Circle
  const avatarGrad = ctx.createLinearGradient(110, 315, 190, 405);
  avatarGrad.addColorStop(0, '#D9F27A');
  avatarGrad.addColorStop(1, '#D9F27A');
  ctx.fillStyle = avatarGrad;
  ctx.beginPath();
  ctx.arc(155, 360, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F7F8F2';
  ctx.font = '900 38px "Inter", sans-serif';
  ctx.fillText((props.displayName || 'U')[0].toUpperCase(), 155, 374);

  // User Name & Rank
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 38px "Inter", sans-serif';
  ctx.fillText(props.displayName, 225, 348);

  ctx.fillStyle = '#0C110D';
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.fillText(`${props.levelTitle}, level ${props.level}`, 225, 388);

  // Performance Grade Tag
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 44px "Inter", sans-serif';
  ctx.fillText(props.performanceGrade?.grade || 'A+', width - 120, 350);

  ctx.fillStyle = '#3A4338';
  ctx.font = '600 17px "Inter", sans-serif';
  ctx.fillText(props.performanceGrade?.text || 'Your check-ins', width - 120, 388);

  // 7. HERO SECTION: Massive Points & Protocol Hit Card
  const heroGrad = ctx.createLinearGradient(85, 460, width - 85, 800);
  heroGrad.addColorStop(0, '#ffffff');
  heroGrad.addColorStop(0.5, '#ffffff');
  heroGrad.addColorStop(1, '#ffffff');
  ctx.fillStyle = heroGrad;
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 3;
  drawRoundRect(ctx, 85, 460, width - 170, 330, 32);
  ctx.fill();
  ctx.stroke();

  // Points Big Display
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 130px "Inter", sans-serif';
  ctx.fillText(`${props.todayPoints}`, width / 2 - 65, 605);

  ctx.fillStyle = '#3A4338';
  ctx.font = '700 65px "Inter", sans-serif';
  ctx.fillText(`/${props.todayTarget}`, width / 2 + 75, 605);

  ctx.fillStyle = '#3A4338';
  ctx.font = '800 21px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText('Points today', width / 2, 650);

  // Target Status Pill
  const tierPillGrad = ctx.createLinearGradient(width / 2 - 260, 680, width / 2 + 260, 745);
  tierPillGrad.addColorStop(0, '#D9F27A');
  tierPillGrad.addColorStop(1, '#D9F27A');
  ctx.fillStyle = tierPillGrad;
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 2.5;
  drawRoundRect(ctx, width / 2 - 280, 680, 560, 64, 32);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 25px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText(props.tierTitle, width / 2, 722);

  // 8. 4-Metrics Highlights Grid (2x2)
  const stats = [
    { label: 'Streak', value: `${props.streak} days`, icon: '', color: '#3A4338', sub: 'Days in a row' },
    { label: 'Kept', value: `${props.completedCount}/${props.totalHabits}`, icon: '', color: '#3A4338', sub: 'Habits kept today' },
    { label: 'Saved', value: `${props.wallet} pts`, icon: '', color: '#3A4338', sub: 'Points on this account' },
    { label: 'Today', value: `${props.todayPoints} pts`, icon: '', color: '#3A4338', sub: `Level ${props.level}` },
  ];

  const gridX = 85;
  const gridY = 820;
  const cardW = (width - 170 - 24) / 2; // 443px
  const cardH = 155;

  stats.forEach((item, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = gridX + col * (cardW + 24);
    const y = gridY + row * (cardH + 18);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#E4E6DC';
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, x, y, cardW, cardH, 20);
    ctx.fill();
    ctx.stroke();

    // Icon
    ctx.textAlign = 'left';
    ctx.font = '36px sans-serif';
    ctx.fillText(item.icon, x + 24, y + 54);

    // Label
    ctx.fillStyle = '#3A4338';
    ctx.font = '800 14px "Inter", sans-serif';
    ctx.letterSpacing = '0px';
    ctx.fillText(item.label, x + 75, y + 46);

    // Value
    ctx.fillStyle = '#0C110D';
    ctx.font = '900 32px "Inter", sans-serif';
    ctx.fillText(item.value, x + 75, y + 90);

    // Subtext
    ctx.fillStyle = item.color;
    ctx.font = '700 16px "Inter", sans-serif';
    ctx.fillText(item.sub, x + 24, y + 130);
  });

  // 9. Completed Daily Habits Showcase List Card
  const habitsY = 1175;
  const habitsH = 490;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, 85, habitsY, width - 170, habitsH, 26);
  ctx.fill();
  ctx.stroke();

  // Section Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0C110D';
  ctx.font = '900 21px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText('Kept today', 120, habitsY + 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0C110D';
  ctx.font = '800 18px "Inter", sans-serif';
  ctx.fillText(`${props.completedCount} Completed`, width - 120, habitsY + 48);

  // Divider
  ctx.strokeStyle = '#E4E6DC';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(115, habitsY + 66);
  ctx.lineTo(width - 115, habitsY + 66);
  ctx.stroke();

  // List of habits (up to 6 items)
  const habitsToRender = (props.completedHabitsList || []).slice(0, 6);
  if (habitsToRender.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3A4338';
    ctx.font = '700 24px "Inter", sans-serif';
    ctx.fillText('Daily routine in progress — Keep building momentum!', width / 2, habitsY + 250);
  } else {
    habitsToRender.forEach((habitName, idx) => {
      const rowY = habitsY + 84 + idx * 62;

      // Row background
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(255, 255, 255, 0.025)' : 'rgba(255, 255, 255, 0.01)';
      drawRoundRect(ctx, 110, rowY, width - 220, 52, 12);
      ctx.fill();

      // Checkmark icon badge
      ctx.fillStyle = '#D9F27A';
      ctx.beginPath();
      ctx.arc(142, rowY + 26, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0C110D';
      ctx.font = '900 18px sans-serif';
      ctx.fillText('✓', 142, rowY + 33);

      // Habit text
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0C110D';
      ctx.font = '700 22px "Inter", sans-serif';
      const cleanName = habitName.length > 46 ? habitName.slice(0, 43) + '...' : habitName;
      ctx.fillText(cleanName, 178, rowY + 34);

      // Point Tag on Right
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0C110D';
      ctx.font = '800 18px "Inter", sans-serif';
      ctx.fillText('Kept', width - 135, rowY + 34);
    });
  }

  // 10. Motivational Quote & Branding Footer
  const footerY = 1715;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0C110D';
  ctx.font = '600 23px "Inter", sans-serif';
  ctx.fillText('Keep today\'s list.', width / 2, footerY);

  ctx.fillStyle = '#0C110D';
  ctx.font = '900 21px "Inter", sans-serif';
  ctx.letterSpacing = '0px';
  ctx.fillText('habuilt.com', width / 2, footerY + 44);

  previewImageSrc.value = canvas.toDataURL('image/png', 0.96);
  isGenerating.value = false;
};

// ── Shared Partner Status Scorecard Renderer (1080x1920 9:16) ──
const generateCoupleScorecardCanvas = async () => {
  await nextTick();
  const canvas = canvasRef.value;
  if (!canvas) return;
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F7F8F2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0C110D';
  ctx.textAlign = 'center';
  ctx.font = '600 44px Inter, sans-serif';
  ctx.fillText('Habuilt · Together', 540, 340);
  ctx.font = '700 82px Urbanist, sans-serif';
  ctx.fillText(props.partnerDisplayName, 540, 820, 930);
  ctx.font = '700 100px Urbanist, sans-serif';
  ctx.fillText(partnerStatusLabel.value, 540, 995, 930);
  ctx.font = '400 44px Inter, sans-serif';
  ctx.fillText(props.partnerDay?.date || '', 540, 1105);
  previewImageSrc.value = canvas.toDataURL('image/png');
  isGenerating.value = false;
};

// ── Master Render Trigger ──
const renderCurrentCanvas = async () => {
  if (activeMode.value === 'couple' && props.isPartnerPaired) {
    await generateCoupleScorecardCanvas();
  } else {
    await generateScorecardCanvas();
  }
};

watch(() => [props.isOpen, props.isPartnerPaired, props.partnerDay], ([open]) => {
  if (open) {
    previewImageSrc.value = '';
    renderCurrentCanvas();
  }
}, { immediate: true });

// 1. Share via Web Share API with actual Image File
const shareNativeImage = async () => {
  const canvas = canvasRef.value;
  if (!canvas) return;

  try {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        fallbackShareText();
        return;
      }

      const modeSuffix = activeMode.value === 'couple' && props.isPartnerPaired
        ? `couple-${props.displayName.toLowerCase()}-${props.partnerDisplayName.toLowerCase()}`
        : `story-${props.displayName.toLowerCase()}`;
      const file = new File([blob], `habuilt-${modeSuffix}-${Date.now()}.png`, { type: 'image/png' });

      const shareTitle = activeMode.value === 'couple' && props.isPartnerPaired
        ? `Habuilt Partner Status — ${props.displayName} & ${props.partnerDisplayName}`
        : `Habuilt Scorecard — ${props.displayName}`;

      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: shareTitle,
            text: shareCaptionText.value,
            files: [file],
          });
          emit('toast', 'Story card shared.');
          return;
        } catch (shareErr) {
          if (shareErr && shareErr.name === 'AbortError') return;
        }
      }

      if (typeof navigator !== 'undefined' && navigator.share) {
        try {
          await navigator.share({
            title: shareTitle,
            text: shareCaptionText.value,
            url: 'https://www.habuilt.com',
          });
          emit('toast', 'Scorecard shared.');
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
        }
      }

      downloadImage();
    }, 'image/png', 0.96);
  } catch (err) {
    fallbackShareText();
  }
};

// 2. Download Image directly to device
const downloadImage = () => {
  if (!previewImageSrc.value) return;
  const a = document.createElement('a');
  a.href = previewImageSrc.value;
  const modeSuffix = activeMode.value === 'couple' && props.isPartnerPaired
    ? `couple-${props.displayName.toLowerCase()}-${props.partnerDisplayName.toLowerCase()}`
    : `story-${props.displayName.toLowerCase()}`;
  a.download = `habuilt-${modeSuffix}-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  emit('toast', '📥 High-Res Story Card downloaded to your device!');
};

// 3. Copy Image to Clipboard
const copyImageToClipboard = async () => {
  const canvas = canvasRef.value;
  if (!canvas) return;

  try {
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob }),
        ]);
        copiedImage.value = true;
        emit('toast', '📋 Story card image copied to clipboard!');
        setTimeout(() => { copiedImage.value = false; }, 2500);
      } else {
        downloadImage();
      }
    }, 'image/png', 0.96);
  } catch (err) {
    downloadImage();
  }
};

// 4. Copy Caption Text
const copyCaption = async () => {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(shareCaptionText.value);
      copiedCaption.value = true;
      emit('toast', '📋 Caption text copied to clipboard!');
      setTimeout(() => { copiedCaption.value = false; }, 2500);
      return;
    } catch (e) { /* fallback */ }
  }

  const el = document.createElement('textarea');
  el.value = shareCaptionText.value;
  document.body.appendChild(el);
  el.select();
  document.execCommand('copy');
  document.body.removeChild(el);
  copiedCaption.value = true;
  emit('toast', '📋 Caption text copied to clipboard!');
  setTimeout(() => { copiedCaption.value = false; }, 2500);
};

const fallbackShareText = () => {
  copyCaption();
};
</script>

<template>
  <div v-if="isOpen" class="share-modal-overlay" @click.self="emit('close')">
    <div class="share-modal-card" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
      <!-- Modal Header -->
      <div class="share-modal-header">
        <div class="share-modal-title-wrap">
          <Sparkles class="icon-sm icon-gold" />
          <h3 id="share-modal-title" class="share-modal-title">Share today's list</h3>
        </div>
        <button
          type="button"
          class="share-modal-close-btn"
          @click="emit('close')"
          aria-label="Close Share Modal"
        >
          <X class="icon-sm" />
        </button>
      </div>

      <!-- Mode Selector Tabs (Solo vs Couple) -->
      <div class="share-mode-tabs" role="tablist" aria-label="Scorecard Mode">
        <button
          type="button"
          role="tab"
          :aria-selected="activeMode === 'solo'"
          class="share-mode-tab"
          :class="{ 'share-mode-tab--active': activeMode === 'solo' }"
          @click="setMode('solo')"
        >
          <span>Personal</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeMode === 'couple'"
          class="share-mode-tab"
          :class="{ 'share-mode-tab--active': activeMode === 'couple' }"
          @click="setMode('couple')"
        >
          <span>Together</span>
        </button>
      </div>

      <!-- Unpaired Prompt when Couple tab is selected but partner is unlinked -->
      <div v-if="activeMode === 'couple' && !isPartnerPaired" class="share-unpaired-card">
        <div class="share-unpaired-icon-wrap">
          <Users class="icon-lg icon-gold" />
        </div>
        <h4 class="share-unpaired-title">Connect a partner</h4>
        <p class="share-unpaired-desc">
          The together card shows your partner’s status for their local day.
        </p>
        <button
          type="button"
          class="btn btn--primary-action share-unpaired-btn"
          @click="emit('open-partner-pair')"
        >
          <Sparkles class="icon-sm" />
          <span>Connect a partner</span>
        </button>
      </div>

      <!-- Story Aspect Ratio Preview Tag -->
      <div v-if="activeMode === 'solo' || isPartnerPaired" class="share-story-tag-bar">
        <span class="share-story-tag">
          {{ activeMode === 'couple' ? 'Together card' : 'Personal card' }}
        </span>
      </div>

      <!-- Live Generated Image Preview (9:16 Story Card) -->
      <div
        v-if="activeMode === 'solo' || isPartnerPaired"
        class="share-modal-preview-container share-modal-preview-container--story"
      >
        <canvas ref="canvasRef" class="share-modal-canvas-hidden"></canvas>

        <div v-if="isGenerating" class="share-modal-loading">
          <div class="share-modal-spinner"></div>
          <span>Rendering {{ activeMode === 'couple' ? 'Partner Status' : '9:16 Story' }} Scorecard...</span>
        </div>

        <div v-else-if="previewImageSrc" class="share-modal-image-wrap">
          <img
            :src="previewImageSrc"
            :alt="activeMode === 'couple' ? 'Habuilt 9:16 Partner Status Scorecard' : 'Habuilt 9:16 Daily Story Scorecard'"
            class="share-modal-preview-img share-modal-preview-img--story"
          />
        </div>
      </div>

      <!-- Action Buttons Grid -->
      <div v-if="activeMode === 'solo' || isPartnerPaired" class="share-modal-actions">
        <!-- Main Primary Share Button -->
        <button
          type="button"
          class="btn btn--primary-action share-btn-main"
          @click="shareNativeImage"
        >
          <Share2 class="icon-sm" />
          <span>{{ activeMode === 'couple' ? 'Share Couple Story to Instagram / WhatsApp' : 'Share to Instagram Story / WhatsApp' }}</span>
        </button>

        <div class="share-modal-action-row">
          <!-- Download Image Button -->
          <button
            type="button"
            class="btn btn--secondary share-btn-sub"
            @click="downloadImage"
            title="Download 9:16 HD Story"
          >
            <Download class="icon-xs" />
            <span>Download HD</span>
          </button>

          <!-- Copy Image Button -->
          <button
            type="button"
            class="btn btn--secondary share-btn-sub"
            @click="copyImageToClipboard"
            title="Copy Image"
          >
            <Check v-if="copiedImage" class="icon-xs icon-success" />
            <Copy v-else class="icon-xs" />
            <span>{{ copiedImage ? 'Copied!' : 'Copy Image' }}</span>
          </button>

          <!-- Copy Text Caption Button -->
          <button
            type="button"
            class="btn btn--secondary share-btn-sub"
            @click="copyCaption"
            title="Copy Caption"
          >
            <Check v-if="copiedCaption" class="icon-xs icon-success" />
            <Copy v-else class="icon-xs" />
            <span>{{ copiedCaption ? 'Copied!' : 'Copy Caption' }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
