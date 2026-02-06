function convertToKebabCase(input: string): string {
  return input?.toLowerCase()?.replace(/\s+/g, '-');
}
function capitalizeWords(text: string): string {
  return text.replace(/\b\w/g, (char) => char.toUpperCase());
}
function kebabToTitleCase(str: string): string {
  return str
    .split('-') // Split by dashes
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1)) // Capitalize first letter
    .join(' '); // Join with spaces
}
export { capitalizeWords, convertToKebabCase, kebabToTitleCase };
