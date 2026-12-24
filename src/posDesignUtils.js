export const POS_DESIGN_STORAGE_KEY = "alsyed_pos_design";

export function normalizePosDesign(value) {
  return value === "classic" ? "classic" : "screenshot";
}

export function readPosDesign(storage) {
  try {
    return normalizePosDesign(storage?.getItem(POS_DESIGN_STORAGE_KEY));
  } catch {
    return "screenshot";
  }
}

export function writePosDesign(storage, value) {
  try {
    storage?.setItem(POS_DESIGN_STORAGE_KEY, normalizePosDesign(value));
    return true;
  } catch {
    return false;
  }
}

export function canSwitchPosDesign(cartItemCount) {
  return Number.isInteger(cartItemCount) && cartItemCount === 0;
}
