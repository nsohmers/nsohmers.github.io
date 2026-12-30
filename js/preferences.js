export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Returns the stored value, or null if it is missing, invalid or unreadable. */
export const readPreference = (key, allowedValues) => {
  try {
    const value = localStorage.getItem(key);
    return allowedValues.includes(value) ? value : null;
  } catch (error) {
    console.warn(`Could not read the "${key}" preference.`, error);
    return null;
  }
};

export const savePreference = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Could not save the "${key}" preference.`, error);
  }
};
