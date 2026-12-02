/**
 * Shared contact input sanitization & Philippine mobile validation helpers.
 * - Dedicated mobile fields: digits-only, strictly capped at 11 digits (09XXXXXXXXX).
 * - Dual Email-or-Mobile fields: caps numeric-only entries cleanly at 11 digits
 *   while allowing email addresses up to 60 characters.
 */

export const sanitizeMobileInput = (value) =>
  String(value ?? '').replace(/\D/g, '').slice(0, 11);

export const normalizePhMobile = (value) => {
  const clean = String(value ?? '').trim().replace(/[\s\-()]/g, '');
  if (/^\+639\d{9}$/.test(clean)) return '0' + clean.slice(3);
  if (/^639\d{9}$/.test(clean)) return '0' + clean.slice(2);
  return clean.replace(/\D/g, '').slice(0, 11);
};

export const sanitizeDualContactInput = (value, maxEmailLength = 60) => {
  const raw = String(value ?? '');
  if (!raw) return '';

  // If the user enters '@' or any ASCII letter, treat as an email address
  if (/[a-zA-Z@]/.test(raw)) {
    return raw.slice(0, maxEmailLength);
  }

  // Handle incremental '+63' entry and normalize '+639...' to 11-digit '09...'
  const compact = raw.replace(/[\s\-()]/g, '');
  if (/^\+6?3?$/.test(compact)) {
    return compact;
  }
  if (/^\+63/.test(compact)) {
    const digits = compact.slice(3).replace(/\D/g, '');
    return ('0' + digits).slice(0, 11);
  }

  // Purely numeric or phone-formatted entry: cap cleanly at 11 digits
  if (/^[\d\s\-()+]+$/.test(raw)) {
    return raw.replace(/\D/g, '').slice(0, 11);
  }

  return raw.slice(0, maxEmailLength);
};

export const isValidPhMobile = (value) =>
  /^09\d{9}$/.test(String(value ?? '').trim());

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Returns a specific, actionable validation error message for Email or 11-digit PH Mobile inputs,
 * or an empty string when valid.
 */
export const getContactValidationError = (
  value,
  { allowEmail = true, optional = false } = {}
) => {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (optional) return '';
    return allowEmail
      ? 'Email address or 11-digit mobile number is required.'
      : '11-digit mobile number is required.';
  }

  const looksLikeEmail = allowEmail && /[a-zA-Z@]/.test(raw);
  if (looksLikeEmail) {
    if (!SIMPLE_EMAIL_REGEX.test(raw)) {
      return 'Invalid email address format (e.g., juan@gmail.com).';
    }
    return '';
  }

  const normalized = normalizePhMobile(raw);
  if (!normalized.startsWith('09')) {
    return 'Philippine mobile number must start with 09 (e.g., 09123456789).';
  }
  if (normalized.length !== 11) {
    return `Mobile number must be exactly 11 digits (currently ${normalized.length} digit${normalized.length === 1 ? '' : 's'}).`;
  }
  if (!isValidPhMobile(normalized)) {
    return 'Please enter a valid 11-digit Philippine mobile number (e.g., 09123456789).';
  }
  return '';
};
