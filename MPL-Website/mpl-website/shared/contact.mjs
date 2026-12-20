export function validPhone(value) {
  const digits = value.replace(/\D/g, '');
  return /^\+?[\d ()-]+$/.test(value) && digits.length >= 8 && digits.length <= 15;
}
