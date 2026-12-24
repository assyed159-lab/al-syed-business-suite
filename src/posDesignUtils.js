export const POS_DESIGN_STORAGE_KEY = "alsyed_pos_design";

export function normalizePosDesign(value) {
  return value === "classic" ? "classic" : "screenshot";
}

function resolveStorage(storageOrProvider) {
  return typeof storageOrProvider === "function" ? storageOrProvider() : storageOrProvider;
}

export function readPosDesign(storageOrProvider) {
  try {
    const storage = resolveStorage(storageOrProvider);
    return normalizePosDesign(storage?.getItem(POS_DESIGN_STORAGE_KEY));
  } catch {
    return "screenshot";
  }
}

export function writePosDesign(storageOrProvider, value) {
  try {
    const storage = resolveStorage(storageOrProvider);
    storage?.setItem(POS_DESIGN_STORAGE_KEY, normalizePosDesign(value));
    return true;
  } catch {
    return false;
  }
}

export function canSwitchPosDesign(cartItemCount) {
  return Number.isInteger(cartItemCount) && cartItemCount === 0;
}
