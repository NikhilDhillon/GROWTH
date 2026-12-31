/** Sign-in errors in words that say what to do next. */
export function plainAuthError(message: string) {
  if (/invalid login|invalid credentials/i.test(message)) return "That email and password don't match. Check them, or reset your password.";
  if (/email not confirmed/i.test(message)) return "Open the link we emailed you to finish setting up your account, then log in.";
  if (/already registered|already exists/i.test(message)) return "There's already an account with that email. Log in instead.";
  if (/network|fetch|timed? ?out|offline/i.test(message)) return "Couldn't reach GROWTH. Check your connection and try again.";
  if (/rate limit|too many/i.test(message)) return "Too many tries. Wait a minute, then try again.";
  if (/supabase|schema|jwt/i.test(message)) return "This isn't available right now. Try again later.";
  return message;
}
