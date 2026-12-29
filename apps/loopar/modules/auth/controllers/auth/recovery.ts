import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {loopar} from "loopar"
import { systemPolicy, passwordProblem } from 'loopar/core/global/system-policy';

/** Tokens a password link may carry: a recovery, or the invitation of a new account. */
const PURPOSES = { reset: 'password-reset', invitation: 'invitation' };
/** An invitation waits longer than a recovery: the person may read it days later. */
export const INVITATION_TTL_HOURS = 72;

/**
 * On a website domain (tenant `sites`) password recovery only serves Web
 * users — same rule as Auth.login. Desk accounts are treated as unknown
 * there: no email is sent and links don't validate, with the same responses
 * as a non-existent account.
 */
function blockedOnSite(user) {
  return !!loopar.requestSite && user?.user_type !== 'Web';
}

function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

/**
 * The account an email belongs to, or null (also null for desk accounts on a
 * website domain). Explicit query: `db.getDoc('User', { email })` ignores a
 * non-name filter and returns the first row.
 */
export async function findAccountByEmail(email) {
  if (!email) return null;
  const user = await loopar.db.query('User').where({ email })
    .select('name', 'email', 'user_type', 'disabled').first();
  return user && !blockedOnSite(user) ? user : null;
}

export async function generatePasswordResetToken(email) {
  const user = await findAccountByEmail(email);

  if (!user) return { ok: true };

  const rawToken = jwt.sign(
    { sub: user.name, purpose: PURPOSES.reset, jti: crypto.randomBytes(8).toString('hex') },
    loopar.jwtSecret,
    { expiresIn: '30m' }
  );

  await loopar.db.updateRow('User', user.name, {
    reset_password_token: hashToken(rawToken),
  });

  return { ok: true, user, rawToken };
}

/**
 * Invitation of an account created without a password: a link to choose it.
 * It takes the user's reset slot, so the newest link (invitation or
 * recovery) is the only one that works.
 */
export async function generateInvitationToken(userName) {
  const rawToken = jwt.sign(
    // jti: two links issued in the same second must still differ.
    { sub: userName, purpose: PURPOSES.invitation, jti: crypto.randomBytes(8).toString('hex') },
    loopar.jwtSecret,
    { expiresIn: `${INVITATION_TTL_HOURS}h` }
  );
  await loopar.db.updateRow('User', userName, { reset_password_token: hashToken(rawToken) });
  return rawToken;
}

export async function validatePasswordResetToken(rawToken) {
  let payload;
  try {
    payload = jwt.verify(rawToken, loopar.jwtSecret);
  } catch (e) {
    const reason = e.name === 'TokenExpiredError' ? 'expired' : 'invalid';
    return { valid: false, reason };
  }

  if (!Object.values(PURPOSES).includes(payload.purpose)) {
    return { valid: false, reason: 'invalid' };
  }

  const user = await loopar.db.getDoc('User', { name: payload.sub });

  if (!user || blockedOnSite(user) || user.reset_password_token !== hashToken(rawToken)) {
    return { valid: false, reason: 'invalid' };
  }

  return { valid: true, user, purpose: payload.purpose };
}

export async function resetPassword(rawToken, newPassword, confirmPassword) {
  const { valid, reason, user } = await validatePasswordResetToken(rawToken);
  if (!valid) throw new Error(reason === 'expired' ? 'Link expired' : 'Invalid Link');

  // The same rules as anywhere a password is set (System Settings → Security).
  if (confirmPassword !== undefined && String(newPassword ?? '') !== String(confirmPassword ?? '')) {
    throw new Error('The password and confirmation password do not match.');
  }
  const problem = passwordProblem(String(newPassword ?? ''), await systemPolicy());
  if (problem) throw new Error(problem);

  const hashedPassword = await loopar.hash(newPassword);

  // Clear must_change_password — the user has chosen a password of their own,
  // so the auto-generated-credential banner should stop showing. Safe to set
  // unconditionally; users who never had the flag set are unaffected.
  // An invited account becomes active once its owner chose the password.
  await loopar.db.updateRow('User', user.name, {
    password: hashedPassword,
    reset_password_token: null,
    must_change_password: 0,
    account_status: 'Active',
  });
  // Who had the old one is out, wherever they were.
  loopar.auth.closeSignedIn(user.name);

  return { ok: true };
}