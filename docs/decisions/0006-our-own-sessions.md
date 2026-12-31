# 6. Sessions and passwords without a library

## Context

Rukn needs an email with a password, an invite link, a demo without an account, and access that ends at once.
It does not need signing in with Google or a company account.

## Decision

A small set of files in `src/server/auth`. A session is a row in the database, and the cookie holds a random
token. The table keeps only the SHA-256 of the token. Passwords use scrypt from Node itself. Attempts are
limited in the database.

A signed token (JWT) was not used. It stays valid until it ends, and Rukn wants to take access away at once.

## What it costs

- We carry the risk. Mistakes here are serious, and no outside expert has checked this code.
- Every request reads the session from the database.
- No second factor, no "forgot password" by email. HR makes a new invite link instead.

## What would change our mind

The first real customer who asks for a company sign-in (SSO) or a second factor. Then a known library or
service is the better choice.
