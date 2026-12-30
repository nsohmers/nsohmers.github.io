export const clamp = (value, min, max) =>
  Math.min(Math.max(value, min), max);

export const smoothstep = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
