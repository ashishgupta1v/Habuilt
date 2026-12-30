<script setup>
import { inject } from 'vue';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-vue-next';
import { SETTINGS_CTX_KEY } from './settingsContext';

const {
  CATEGORY_ICON_OPTIONS,
  COLOR_PALETTE_PRESETS,
  editingCategory,
  getOrderHabitAppearance,
  handleDeleteCategory,
  handleHabitCategoryChange,
  handleMoveHabitDown,
  handleMoveHabitUp,
  handleResetCategories,
  handleSaveCategory,
  isCategoryFormOpen,
  isEditingCategory,
  localHabitList,
  openEditCategoryForm,
  openNewCategoryForm,
  resolveCategoryIconComponent,
  taxonomyCategories,
  taxonomySubTab,
} = inject(SETTINGS_CTX_KEY);
</script>

<template>
<section class="pset-pane" aria-labelledby="pset-tax-title">
  <template v-if="!isCategoryFormOpen">
    <div class="pset-panel__head">
      <div class="pset-seg-tabs" role="group" aria-label="Category view">
        <button
          id="proto-subtab-categories"
          type="button"
          class="pset-seg-btn"
          :class="{ 'pset-seg-btn--active': taxonomySubTab === 'categories' }"
          :aria-pressed="taxonomySubTab === 'categories'"
          @click="taxonomySubTab = 'categories'"
        >
          Categories ({{ taxonomyCategories.length }})
        </button>
        <button
          id="proto-subtab-order"
          type="button"
          class="pset-seg-btn"
          :class="{ 'pset-seg-btn--active': taxonomySubTab === 'order' }"
          :aria-pressed="taxonomySubTab === 'order'"
          @click="taxonomySubTab = 'order'"
        >
          Habit order ({{ localHabitList.length }})
        </button>
      </div>

      <div v-if="taxonomySubTab === 'categories'" class="pset-actions-start">
        <button id="proto-reset-categories-btn" type="button" class="pset-btn pset-btn--ghost" @click="handleResetCategories">
          <RotateCcw :size="15" aria-hidden="true" />
          <span>Reset</span>
        </button>
        <button id="proto-add-category-btn" type="button" class="pset-btn pset-btn--primary" @click="openNewCategoryForm">
          <Plus :size="15" aria-hidden="true" />
          <span>New category</span>
        </button>
      </div>
    </div>

    <div v-if="taxonomySubTab === 'categories'" class="pset-list-wrap">
      <h4 id="pset-tax-title" class="sr-only">Habit categories</h4>
      <ul class="pset-cat-list">
        <li
          v-for="cat in taxonomyCategories"
          :id="`proto-category-card-${cat.id}`"
          :key="cat.id"
          class="pset-cat-row"
        >
          <div class="pset-cat-row__left">
            <span class="pset-cat-icon" :style="{ backgroundColor: cat.accentColor + '22', color: cat.accentColor }">
              <component :is="resolveCategoryIconComponent(cat.icon)" :size="16" aria-hidden="true" />
            </span>
            <div>
              <strong class="pset-cat-row__name">{{ cat.label }}</strong>
              <p class="pset-muted mono-num">+{{ cat.defaultPoints }} pts default</p>
            </div>
          </div>
          <div class="pset-cat-row__actions">
            <button
              :id="`proto-edit-cat-${cat.id}`"
              type="button"
              class="pset-btn pset-btn--secondary pset-btn--icon"
              aria-label="Edit category"
              @click="openEditCategoryForm(cat)"
            >
              <Edit2 :size="15" aria-hidden="true" />
            </button>
            <button
              v-if="cat.isCustom"
              :id="`proto-delete-cat-${cat.id}`"
              type="button"
              class="pset-btn pset-btn--danger pset-btn--icon"
              aria-label="Delete custom category"
              @click="handleDeleteCategory(cat.id)"
            >
              <Trash2 :size="15" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
    </div>

    <div v-else class="pset-list-wrap">
      <h4 id="pset-tax-title" class="pset-h4">Checklist order</h4>
      <p v-if="localHabitList.length === 0" class="pset-muted">No active habits loaded yet.</p>
      <ul v-else class="pset-order-list">
        <li
          v-for="(habit, idx) in localHabitList"
          :id="`proto-habit-row-${habit.id}`"
          :key="habit.id"
          class="pset-order-row"
          :style="{
            '--ps-order-cat': getOrderHabitAppearance(habit.category).accentVar,
            '--ps-order-cat-ink': getOrderHabitAppearance(habit.category).inkVar,
          }"
        >
          <div class="pset-order-row__left">
            <span class="pset-order-index mono-num">{{ idx + 1 }}</span>
            <div class="pset-order-row__meta">
              <strong>{{ habit.name }}</strong>
              <span class="pset-muted mono-num">+{{ habit.points }} pts, {{ habit.timeSlot || 'anytime' }}</span>
            </div>
          </div>
          <div class="pset-order-row__controls">
            <select
              :id="`proto-habit-cat-select-${habit.id}`"
              class="pset-select"
              :value="habit.category || 'ops'"
              :aria-label="`Category for ${habit.name}`"
              @change="handleHabitCategoryChange(habit.id, $event.target.value)"
            >
              <option v-for="c in taxonomyCategories" :key="c.id" :value="c.id">{{ c.label }}</option>
            </select>
            <button
              :id="`proto-move-up-${habit.id}`"
              type="button"
              class="pset-btn pset-btn--secondary pset-btn--icon"
              :disabled="idx === 0"
              aria-label="Move habit up"
              @click="handleMoveHabitUp(habit.id)"
            >
              <ArrowUp :size="15" aria-hidden="true" />
            </button>
            <button
              :id="`proto-move-down-${habit.id}`"
              type="button"
              class="pset-btn pset-btn--secondary pset-btn--icon"
              :disabled="idx === localHabitList.length - 1"
              aria-label="Move habit down"
              @click="handleMoveHabitDown(habit.id)"
            >
              <ArrowDown :size="15" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
    </div>
  </template>

  <!-- Inline Category Editor -->
  <div v-else id="proto-category-modal" class="pset-subview">
    <div class="pset-subview__bar">
      <button type="button" class="pset-btn pset-btn--ghost" @click="isCategoryFormOpen = false">
        <ArrowLeft :size="16" aria-hidden="true" />
        <span>Back to categories</span>
      </button>
      <h4 class="pset-h4">{{ isEditingCategory ? 'Edit category' : 'New category' }}</h4>
    </div>

    <label class="pset-field" for="proto-category-name-input">
      <span>Category name</span>
      <input id="proto-category-name-input" v-model="editingCategory.label" type="text" class="pset-input" placeholder="e.g. Mobility and rest" />
    </label>

    <div class="pset-field">
      <span>Color accent</span>
      <div class="pset-swatches">
        <button
          v-for="color in COLOR_PALETTE_PRESETS"
          :key="color"
          type="button"
          class="pset-swatch-btn"
          :class="{ 'pset-swatch-btn--active': editingCategory.accentColor === color }"
          :aria-label="'Select color ' + color"
          @click="editingCategory.accentColor = color"
        >
          <span class="pset-swatch-dot" :style="{ backgroundColor: color }">
            <Check v-if="editingCategory.accentColor === color" :size="14" aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>

    <div class="pset-field">
      <span>Icon</span>
      <div class="pset-icon-grid">
        <button
          v-for="iconName in CATEGORY_ICON_OPTIONS"
          :key="iconName"
          type="button"
          class="pset-icon-choice"
          :class="{ 'pset-icon-choice--active': editingCategory.icon === iconName }"
          @click="editingCategory.icon = iconName"
        >
          <component :is="resolveCategoryIconComponent(iconName)" :size="16" aria-hidden="true" />
          <span>{{ iconName }}</span>
        </button>
      </div>
    </div>

    <div class="pset-field">
      <span>Default points</span>
      <div class="pset-actions-start">
        <button
          v-for="pts in [1, 2, 3, 5]"
          :key="'pts-' + pts"
          type="button"
          class="pset-btn"
          :class="editingCategory.defaultPoints === pts ? 'pset-btn--primary' : 'pset-btn--secondary'"
          @click="editingCategory.defaultPoints = pts"
        >
          +{{ pts }} {{ pts === 1 ? 'pt' : 'pts' }}
        </button>
      </div>
    </div>

    <div class="pset-subview__foot">
      <button type="button" class="pset-btn pset-btn--secondary" @click="isCategoryFormOpen = false">Cancel</button>
      <button id="proto-save-category-btn" type="button" class="pset-btn pset-btn--primary" @click="handleSaveCategory">
        <Check :size="15" aria-hidden="true" />
        <span>Save category</span>
      </button>
    </div>
  </div>
</section>

<!-- ── ACCOUNT ── -->
</template>
