# EDUCODE Task Manager

EDUCODE is a student task planner built with Next.js. It includes a task dashboard, task management, and a separate coding workspace for coding assignments. AI Archie can answer questions through a server-side Gemini API route.

## Requirements

- Node.js 20 or newer
- npm
- Firebase project credentials for the authentication and data features you use
- A Gemini API key to use AI Archie

## Run locally

1. Open this `taskmanager-adv` folder in your terminal.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env.local` and fill in the values required by your local setup. At minimum, set `GEMINI_API_KEY` to your own Gemini API key to enable AI Archie. Keep `.env.local` private.
4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000).

The coding workspace route is `/coding-workspace/[taskId]`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini credential used by the AI Archie API route. Never expose or commit it. |
| `GEMINI_MODEL` | Optional Gemini model override. Defaults to the value in `.env.example`. |

Firebase configuration is managed in `src/lib/firebase.js`; supply the Firebase project configuration required by that file for your environment.

## Useful commands

```bash
npm run dev    # Start the development server
npm run lint   # Run ESLint
npm run build  # Create a production build
npm run start  # Run the production server
```

## Security

- `.env.local` and other `.env*` files are ignored by Git. Commit `.env.example` only; it contains placeholders, not credentials.
- Never paste API keys into source files, screenshots, issues, or commits. If a key has been shared publicly, revoke it and create a replacement.
- AI Archie calls Gemini from the server route at `src/app/api/archie/route.js`, so the Gemini key belongs only in the server environment.
- Review Firestore security rules before deploying or sharing the app.
