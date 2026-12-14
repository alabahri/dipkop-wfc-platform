export const DEFAULT_FLOOR_PLAN_WIDTH = 2048;
export const DEFAULT_FLOOR_PLAN_HEIGHT = 2093;
export const DEFAULT_FLOOR_PLAN_ASPECT =
  DEFAULT_FLOOR_PLAN_WIDTH / DEFAULT_FLOOR_PLAN_HEIGHT;

export interface FloorPlanTilePosition {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Pixel-calibrated percentage coordinates relative to the 2048x2093 DIPKOP
 * architectural floor plan asset (`floor-plan.webp` / `floor-plan.png`).
 */
export const DEFAULT_TABLE_POSITIONS: Record<string, FloorPlanTilePosition> = {
  // Outdoor Area (O1-O4)
  O1: { left: 11.75, top: 14.5, width: 10.6, height: 9.05 },
  O2: { left: 32.9, top: 14.42, width: 10.7, height: 9.2 },
  O3: { left: 53.9, top: 14.55, width: 10.6, height: 9.0 },
  O4: { left: 74.35, top: 14.45, width: 13.75, height: 9.3 },
  // Indoor WFC Row 1 (T1-T4)
  T1: { left: 7.9, top: 43.7, width: 11.4, height: 8.3 },
  T2: { left: 22.8, top: 43.65, width: 11.0, height: 8.35 },
  T3: { left: 37.2, top: 43.6, width: 11.3, height: 8.45 },
  T4: { left: 51.9, top: 43.7, width: 11.15, height: 8.3 },
  // Indoor WFC Row 2 (T5-T8)
  T5: { left: 7.88, top: 59.42, width: 11.42, height: 8.5 },
  T6: { left: 22.8, top: 59.42, width: 11.0, height: 8.3 },
  T7: { left: 37.22, top: 59.38, width: 11.25, height: 8.4 },
  T8: { left: 51.9, top: 59.42, width: 11.15, height: 8.3 },
  // Premium Workstation (P1-P2)
  P1: { left: 71.2, top: 50.6, width: 11.05, height: 8.85 },
  P2: { left: 84.7, top: 50.6, width: 11.05, height: 8.85 },
};
