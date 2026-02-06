/**
 * Replaces placeholders in the form of $key with values
 * from a provided fields object.
 *
 * @param template - A string containing placeholders like `$key`
 * @param fields - An object with key-value pairs for replacement
 * @returns The template with all placeholders replaced by their corresponding values
 */
export function queryParamMaker(
  template: string,
  fields: Record<string, string>,
): string {
  let result = template;
  for (const key of Object.keys(fields)) {
    const placeholder = new RegExp(`\\$${key}`, 'g');
    result = result.replace(placeholder, fields[key]);
  }
  return result;
}
