
const PREFIX = "alsyed_suite_";

export function saveData(key, data) {
  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify(data)
    );
    return true;
  } catch (error) {
    console.error("Save failed:", error);
    return false;
  }
}

export function getData(key, fallback = []) {
  try {
    const saved = localStorage.getItem(PREFIX + key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    console.error("Read failed:", error);
    return fallback;
  }
}

export function deleteData(key) {
  localStorage.removeItem(PREFIX + key);
}

export function clearBusinessData() {
  Object.keys(localStorage)
    .filter(key => key.startsWith(PREFIX))
    .forEach(key => localStorage.removeItem(key));
}
