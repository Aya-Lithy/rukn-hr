/** `__Host-` makes the browser refuse this cookie from a subdomain or without HTTPS. */
export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-rukn' : 'rukn';
