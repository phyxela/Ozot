# Ozot

**See what's hidden in your file, and what you'll lose before you convert it.**

Ozot runs entirely in your browser. Files are never uploaded — there is no server.

- **Privacy inspector**: finds what a file reveals (location, author, edit history, tracked changes…) and explains it in plain language.
- **Honest converter** *(coming)*: shows what a conversion will keep, approximate or lose, then verifies the result.

See [docs/PLAN.md](docs/PLAN.md) for the full plan and roadmap.

## Development

Requires Node.js 22+.

```bash
npm install
npm run dev      # start the dev server at http://localhost:5173
npm test         # run tests
npm run check    # type-check
npm run build    # production build in dist/
```

### Project layout

```
src/
  core/        types, format detection, inspection pipeline, Web Worker
  handlers/    one handler per format (basic checks for now; image, docx, pdf next)
  lib/         UI components
```

Pushing to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## License

Ozot is free software, licensed under the [GNU Affero General Public License v3.0 or later](LICENSE).
If you run a modified version of Ozot as a website, you must share its source code with its users.

Privacy: [PRIVACY.md](PRIVACY.md) · Security: [SECURITY.md](SECURITY.md)
