/**
 * List of invalid contact values that should not be stored or used for linking
 * These are placeholder/dummy values that don't represent real contact information
 */
const INVALID_CONTACT_VALUES = [
  'na',
  'unknown',
  'n/a',
  'none',
  'null',
  'undefined',
  'not available',
  'not provided',
  'noemail',
  'no email',
  'nophone',
  'no phone',
];

/**
 * Validates if a contact value (email or phone) is valid for storage and linking
 * Returns false for placeholder values like "NA", "unknown", null, empty strings, etc.
 *
 * @param value - The contact value to validate
 * @returns true if the value is valid, false otherwise
 */
export function isValidContactValue(value: any): boolean {
  // Check for null, undefined, or empty string
  if (!value || value === null || value === undefined) {
    return false;
  }

  // Convert to string and trim
  const normalizedValue = String(value).trim().toLowerCase();

  // Check if empty after trimming
  if (normalizedValue === '') {
    return false;
  }

  // Check against known invalid values
  if (INVALID_CONTACT_VALUES.includes(normalizedValue)) {
    return false;
  }

  return true;
}

/**
 * Validates if an email address is valid
 * Checks format and ensures it's not a placeholder value
 *
 * @param email - The email to validate
 * @returns true if the email is valid, false otherwise
 */
export function isValidEmail(email: any): boolean {
  // First check if it's a valid contact value
  if (!isValidContactValue(email)) {
    return false;
  }

  const emailStr = String(email).trim();

  // Check for basic email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(emailStr)) {
    return false;
  }

  // Additional check for placeholder patterns
  if (emailStr.includes('unknown') || emailStr.includes('noemail')) {
    return false;
  }

  return true;
}

/**
 * Validates if a phone number is valid
 * Ensures it's not a placeholder value and contains actual digits
 *
 * @param phone - The phone number to validate
 * @returns true if the phone is valid, false otherwise
 */
export function isValidPhone(phone: any): boolean {
  // First check if it's a valid contact value
  if (!isValidContactValue(phone)) {
    return false;
  }

  const phoneStr = String(phone).trim();

  // Check if it contains at least some digits
  const hasDigits = /\d/.test(phoneStr);
  if (!hasDigits) {
    return false;
  }

  return true;
}
