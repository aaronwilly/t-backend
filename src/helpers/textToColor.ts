function stringToColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  const hue = hash % 360;
  const saturation = 50 + (hash % 20); // 50-69% (avoiding grays)
  const lightness = 85 + (hash % 10); // 85-94% (guaranteed light)
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

export { stringToColor };
