export const BCRYPT_ROUNDS = 12;

const MIN_PASSWORD_LENGTH = 8;
const BLOCKED_PASSWORDS = ["flexxus2024"];

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `La clave debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`;
  }
  if (BLOCKED_PASSWORDS.includes(password.toLowerCase())) {
    return "Esa clave está bloqueada, elegí otra";
  }
  return null;
}
