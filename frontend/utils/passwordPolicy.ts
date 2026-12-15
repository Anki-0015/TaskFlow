// Keep in sync with backend/src/utils/passwordPolicy.ts.
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'passw0rd', 'qwerty123', 'qwertyuiop', 'iloveyou', 'sunshine',
  'princess', 'football', 'baseball', 'welcome1', 'abc12345', 'abcd1234', 'letmein1', 'trustno1',
  'superman', 'starwars', 'whatever', 'dragon123', 'monkey123', 'admin123', 'changeme', 'taskflow',
  'taskflow1', 'taskflow123', '11111111', '12345678', '123456789', '1234567890', '87654321', 'qwerty12',
]);

/** bcrypt only uses the first 72 bytes of a password, so longer ones are rejected rather than silently truncated. */
export const PASSWORD_MAX_BYTES = 72;

/** Returns an error message, or null when the password is acceptable. */
export function passwordProblem(password: string, identity: { email?: string; username?: string } = {}): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Password must be at most ${PASSWORD_MAX_BYTES} bytes (about 72 letters or digits).`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password) || /^\d+$/.test(password)) {
    return 'Choose a less common password; avoid only digits, repeated characters or well-known passwords.';
  }
  const localPart = identity.email?.split('@')[0]?.toLowerCase();
  const username = identity.username?.toLowerCase();
  if ((localPart && localPart.length >= 3 && lower.includes(localPart)) || (username && username.length >= 3 && lower.includes(username))) {
    return 'Password must not contain your username or email name.';
  }
  return null;
}
