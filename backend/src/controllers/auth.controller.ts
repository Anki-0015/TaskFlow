import { Request, Response } from 'express';
import * as AuthService from '../services/auth.service';
import { AUTH_COOKIE_NAME, getCookieValue } from '../middleware/auth';
import { passwordProblem } from '../utils/passwordPolicy';

function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' as const : 'lax' as const,
    path: '/',
    maxAge,
  };
}

// POST /api/auth/register
export async function register(req: Request, res: Response): Promise<void> {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || !email || !username || !password) {
    res.status(400).json({ success: false, message: 'Name, username, email and password are required.' });
    return;
  }
  if (name.length > 100 || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ success: false, message: 'Enter a valid name and email address.' });
    return;
  }
  if (!/^[a-z0-9_]{3,40}$/.test(username)) {
    res.status(400).json({ success: false, message: 'Username must be 3–40 characters using letters, numbers or underscores.' });
    return;
  }
  const registerPasswordProblem = passwordProblem(password, { email, username });
  if (registerPasswordProblem) {
    res.status(400).json({ success: false, message: registerPasswordProblem });
    return;
  }

  try {
    const user = await AuthService.registerUser(name, email, username, password);
    res.status(201).json({ success: true, message: 'Account created successfully.', data: user });
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    if (error.code === 'ER_DUP_ENTRY' || error.message === 'Email or username already in use.') {
      res.status(409).json({ success: false, message: 'Email or username already in use.' });
      return;
    }
    console.error('Registration failed:', error.code || error.message || 'Unknown error');
    res.status(500).json({ success: false, message: 'Could not create the account. Check that the API database is set up, then try again.' });
  }
}

// POST /api/auth/login
export async function login(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ success: false, message: 'Email and password are required.' });
    return;
  }

  try {
    const result = await AuthService.loginUser(email, password);
    const decoded = AuthService.getSessionExpiry(result.token);
    res.cookie(AUTH_COOKIE_NAME, result.token, sessionCookieOptions(Math.max(0, decoded * 1000 - Date.now())));
    res.status(200).json({ success: true, message: 'Login successful.', data: { user: result.user } });
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    if (error.message === 'Invalid email or password.') {
      res.status(401).json({ success: false, message: error.message });
      return;
    }
    console.error('Login failed:', error.code || error.message || 'Unknown error');
    res.status(500).json({ success: false, message: 'Could not sign in. Check that the API database is available, then try again.' });
  }
}

// POST /api/auth/logout
export async function logout(req: Request, res: Response): Promise<void> {
  const token = getCookieValue(req.headers.cookie, AUTH_COOKIE_NAME);
  try {
    if (token) await AuthService.revokeSession(token);
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    console.error('Logout failed:', error.code || error.message || 'Unknown error');
    // Keep the cookie so the browser does not believe it is signed out when the server still accepts the session.
    res.status(500).json({ success: false, message: 'Could not sign out. Please try again.' });
    return;
  }
  res.clearCookie(AUTH_COOKIE_NAME, sessionCookieOptions(0));
  res.status(200).json({ success: true, message: 'Signed out.' });
}

// POST /api/auth/forgot-password
export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    return;
  }

  try {
    const delivery = await AuthService.requestPasswordReset(email);
    res.status(200).json({
      success: true,
      message: delivery === 'console'
        ? 'If an account matches, its reset code is in the backend terminal (development mode). A new code can be requested once a minute; always use the most recent one.'
        : 'If an account matches, a reset code has been sent to its email address. A new code can be requested once a minute, so if you asked very recently, use the code you already received.',
      data: { delivery },
    });
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    console.error('Password reset request failed:', error.code || error.message || 'Unknown error');
    res.status(503).json({
      success: false,
      message: 'Password reset is temporarily unavailable. Please try again later.',
    });
  }
}

// POST /api/auth/reset-password
export async function resetPassword(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !code || !password) {
    res.status(400).json({ success: false, message: 'Email, verification code and new password are required.' });
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    res.status(400).json({ success: false, message: 'Enter the six-digit verification code.' });
    return;
  }
  const resetPasswordProblem = passwordProblem(password, { email });
  if (resetPasswordProblem) {
    res.status(400).json({ success: false, message: resetPasswordProblem });
    return;
  }

  try {
    const updated = await AuthService.resetPasswordWithCode(email, code, password);
    if (!updated) {
      res.status(400).json({ success: false, message: 'The code is invalid or expired. Request a new code and try again.' });
      return;
    }
    res.clearCookie(AUTH_COOKIE_NAME, sessionCookieOptions(0));
    res.status(200).json({ success: true, message: 'Password changed successfully.' });
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    console.error('Password reset failed:', error.code || error.message || 'Unknown error');
    res.status(500).json({ success: false, message: 'Could not change the password. Please try again.' });
  }
}

// GET /api/auth/me
export async function getMe(req: Request, res: Response): Promise<void> {
  try {
    const user = await AuthService.getMe(req.user!.id);
    res.status(200).json({ success: true, data: user });
  } catch (err: unknown) {
    const databaseError = Boolean(err && typeof err === 'object' && 'code' in err);
    res.status(databaseError ? 500 : 404).json({
      success: false,
      message: databaseError ? 'Could not load your profile.' : err instanceof Error ? err.message : 'Failed to fetch profile.',
    });
  }
}

// PUT /api/auth/profile
export async function updateProfile(req: Request, res: Response): Promise<void> {
  try {
    const name = req.body?.name;
    const password = req.body?.password;
    const currentPassword = req.body?.current_password;
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
      res.status(400).json({ success: false, message: 'Name must be between 1 and 100 characters.' });
      return;
    }
    if (password !== undefined && typeof password !== 'string') {
      res.status(400).json({ success: false, message: 'Password must be text.' });
      return;
    }
    if (typeof password === 'string') {
      const profilePasswordProblem = passwordProblem(password, { email: req.user!.email });
      if (profilePasswordProblem) {
        res.status(400).json({ success: false, message: profilePasswordProblem });
        return;
      }
    }
    if (password && (typeof currentPassword !== 'string' || !currentPassword)) {
      res.status(400).json({ success: false, message: 'Enter your current password to set a new one.' });
      return;
    }
    const user = await AuthService.updateProfile(req.user!.id, { name: name?.trim(), password, currentPassword });
    if (password) res.clearCookie(AUTH_COOKIE_NAME, sessionCookieOptions(0));
    res.status(200).json({ success: true, message: 'Profile updated.', data: user });
  } catch (err: unknown) {
    const databaseError = Boolean(err && typeof err === 'object' && 'code' in err);
    res.status(databaseError ? 500 : 400).json({
      success: false,
      message: databaseError ? 'Could not update your profile.' : err instanceof Error ? err.message : 'Failed to update profile.',
    });
  }
}
