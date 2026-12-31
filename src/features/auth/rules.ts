/** Length protects a password. Rules about signs and capitals only make people write it down. */
export const PASSWORD_LENGTH = 10;

/** Loose on purpose: the browser only catches a slip of the finger. The server has the last word. */
export const looksLikeEmail = (text: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());

/**
 * A page of the app that sign-in may lead to. The address bar is not to be trusted: without this check, a
 * link to our own sign-in page could send people on to someone else's site.
 */
export const isAppPath = (path: unknown): path is string =>
  typeof path === 'string' &&
  /^\/(home|people|time-off|payroll|payslips|deadlines|history|settings)([/?][\w\-/?=&%.]*)?$/.test(path);
