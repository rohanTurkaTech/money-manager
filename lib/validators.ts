export const EMAIL_VALIDATION_ERROR =
  "Enter a valid email with postfix (e.g. name@domain.com or .in)";

export function isValidEmail(email: string): boolean {
  const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return regex.test(email.trim());
}

export function isValidName(name: string): boolean {
  const regex = /^[A-Za-z\s]{3,50}$/;
  return regex.test(name.trim());
}

export function checkPasswordStrength(password: string) {
  return {
    minLength: password.length >= 6,
    hasLetter: /[a-zA-Z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
}

export function isStrongPassword(password: string): boolean {
  const { minLength, hasLetter, hasNumber, hasSpecial } = checkPasswordStrength(password);
  return minLength && hasLetter && hasNumber && hasSpecial;
}
