# Show one Add a habit button on empty mobile Habits

Written against: `ac1bafc` and the local Dashboard source on 2026-12-09. The local Dashboard already contains sync UI changes. Preserve those edits in place.

## Evidence chain

- Surface: Open `/`, select the Habits tab, and view an empty habit list at a width where the mobile checklist renders.
- Problem: The Habits header shows a lime **Add a habit** button with a plus icon. The empty checklist repeats the same primary action. Both buttons open the same habit form with the morning slot selected.
- Design evidence: [PRODUCT.md](../PRODUCT.md#product-principles) calls for clear action labels and a consistent daily interface. The selected direction is to reduce clutter and keep one primary action in Habits.
- Owner: [Dashboard.vue](../resources/js/Pages/Dashboard.vue) renders `#habits-btn-add`, owns `openAddHabitModal(slot = 'morning')`, and connects the `TodayChecklist` `add-habit` event to that handler. [TodayChecklist.vue](../resources/js/Components/Checklist/TodayChecklist.vue) renders the duplicate when `visibleHabits.length === 0`. The app stylesheet displays `.mobile-daily` through 1023 CSS px.
- Scope and affected surfaces: The Habits header and the empty state inside `TodayChecklist`. The child has one consumer, `Dashboard.vue`. The Today tab renders its own empty state via `TodayPlan`.
- Uncertainty: Source confirms the duplicate and its shared handler. Check that the header action remains visible and fits at narrow widths in the rendered app.

## Design decision

Keep **Add a habit** in the Habits header for empty and populated lists. Remove the duplicate from the mobile empty state so **Browse routines** and the conditional **Restore starter habits** remain the choices unique to that panel.

## Reuse

- Keep `#habits-btn-add` with `btn btn--primary-action`, the existing Lucide `Plus` icon with `icon-sm`, and the sentence case label.
- Exemplar: The header in [Dashboard.vue](../resources/js/Pages/Dashboard.vue) already uses those classes and opens [HabitFormModal.vue](../resources/js/Components/Modals/HabitFormModal.vue). Both empty-state alternatives already use `btn btn--secondary`.

## Changes

1. `resources/js/Components/Checklist/TodayChecklist.vue`
   - Change: Remove the **Add a habit** button from `.checklist-empty__actions`, its `add-habit` emit declaration, and the now unused `Plus` import.
   - Preserve: The empty heading and body, the **Browse routines** button and its event, the **Restore starter habits** condition and event, and the separate **No habits scheduled for this day.** message.
   - Verify: The empty panel contains only the applicable starter routine actions. The page header remains the entry point for adding a custom habit.
2. `resources/js/Pages/Dashboard.vue`
   - Change: Remove `@add-habit="openAddHabitModal"` from the `<TodayChecklist>` instance.
   - Preserve: `#habits-btn-add` and its morning default, the `TodayPlan` `@add` binding, and all habit form, save, and routine bindings.
   - Verify: The header opens the existing form and a successful create shows the new habit on Habits. Closing the form returns keyboard focus to the header button.

## Scope

- Inherit: Empty mobile and tablet Habits views where the daily checklist is visible, including a list with no unarchived habits.
- Verify: The populated Habits view, the empty Today view, and the desktop month grid at the mobile checklist breakpoint.
- Exclude: Button restyling, changes to other icons or navigation, changes to habit storage or sync, and the other audit findings.

## Validation

- Product: Start with a signed-in test account whose saved list is deliberately empty (`custom_habits: []`, `weekly_reviews.listSaved: true`). Open Habits. Expect one visible **Add a habit** button. Use it to create the first habit and confirm it appears in the list on its scheduled day.
- Interface: Check empty and populated Habits at 320 px and 390 px. Confirm the header button fits, is reachable by keyboard, and receives focus back when the form closes. At 1023 px and 1024 px, verify that the header action remains available across the checklist to grid switch. Confirm **Browse routines** opens the existing chooser and **Restore starter habits** appears only when starter habits are missing.
- System: Confirm empty Today still shows its own **Add a habit** action. Confirm a list with habits and a date with no scheduled items still uses its existing no-schedule message. Check that any other `add-habit` consumers stay intact.
- Repository: Run `npm.cmd run build` and `node --test tests/js/dashboardShell.test.mjs tests/js/savedHabitList.test.js tests/js/todaySummary.test.mjs` after implementation. Expect a successful build and passing tests. Use the rendered button count as the check for the duplicate.

## Stop conditions

- Recheck ownership before editing if `TodayChecklist` gains another consumer or the Habits header action is hidden at a supported width. The empty state needs a reachable way to create the first habit.

## Design documentation

- After acceptance and validation: None. This is a local application of the existing design rules.
