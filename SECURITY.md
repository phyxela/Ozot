# Security policy

Ozot handles files people may consider private, so security reports are taken seriously.

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository.

Include what you found, how to reproduce it (a sample file helps), and what an attacker could do with it.
You'll get an answer as soon as possible, and credit in the release notes if you'd like.

## What Ozot promises

- **Files are never uploaded.** All processing happens in your browser. The published site carries a
  Content Security Policy with `connect-src 'none'`, so the browser itself blocks the page from sending data.
- **No tracking.** No analytics, no cookies, no third-party scripts or fonts.
- **No guarantee of completeness.** Ozot reports what it can detect. It can't promise a file contains
  nothing else, and a cleaned file should still be treated with care.

## How the project is protected

- GitHub Actions are pinned to commit SHAs and run with the minimum permissions.
- Dependencies install from the lockfile with install scripts disabled, and new releases are only
  adopted after a 7-day delay (`.npmrc`, Dependabot cooldown).
- `npm audit` runs on every build.
- Every file is treated as hostile: size limits, timeouts, and parsing in an isolated Web Worker.
