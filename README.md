# Dokmind

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dokmind.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bdcd5497-a098-444a-9e77-c17337ccf6ee).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Testing the Local edition

The standalone desktop build stores everything in IndexedDB and is verified by hand against synthetic fixtures: upload paths, text extraction and chunking, chat citations and page numbers, keyword-only fallback, expiry and the 90-day panel, backup/restore, error handling, `localOnly`, and the `app://docmind` CORS rules.

See [docs/local-edition-testing.md](docs/local-edition-testing.md) for the fixture inventory, the scenario checklist with expected results, and how to read a `.dmb` backup without the app.
