# RoomieRader

Find a compatible roommate in Bangkok. RoomieRader compares daily routines, habits and budgets, then explains why two people are likely to get along.

## Features

- Sign in with Google or email and password
- Guided profile and lifestyle questionnaire
- Weighted compatibility scores with strengths and possible conflicts
- Listings for people looking for a room and people who have one, with budgets in THB
- Favorites, connection requests and private real-time chat
- Blocking, reporting and an admin dashboard
- Light and dark modes with rose, green and blue color themes

## How matching works

| Category | Default weight |
| --- | --- |
| Accommodation preferences | 25% |
| Lifestyle and daily routine | 20% |
| Cleanliness and organization | 20% |
| Personality and social preferences | 15% |
| Work and study habits | 10% |
| Food and shared living | 10% |

Admins can change the weights and manage questions.

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS 4, Firebase Authentication and Cloud Firestore.

## Run locally

You need [Node.js](https://nodejs.org/).

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Type-check the project |

## Firebase setup

The app reads its Firebase settings from `firebase-applet-config.json`. To use your own Firebase project, replace the values in that file, then:

1. In **Authentication → Sign-in method**, enable **Google** and **Email/Password**.
2. In **Authentication → Settings → Authorized domains**, add every domain you open the app from, including `localhost`.
3. Create a Firestore database and set its ID as `firestoreDatabaseId` in the config file.
4. Publish the contents of `firestore.rules` to **that database** (Firestore → Rules).
5. Set your admin email in both `src/lib/firebase.ts` and `firestore.rules`. The account must have a verified email.

Publish the rules again whenever `firestore.rules` changes.

## Project structure

```text
src/
  components/   Shared layout and UI
  context/      Authentication and theme state
  lib/          Firebase access, matching engine, seed data
  pages/        Application screens
  shared/       TypeScript types
firestore.rules Database security rules
```

## Security and privacy

- Never commit private keys or `.env` files. `.env*` is ignored by Git, except `.env.example`.
- The Firebase web API key is visible to anyone using the app. Restrict it in Google Cloud Console and rely on Firestore rules to protect data.
- **Known limitation:** the "hide age, occupation, city and bio" settings only hide details in the app's screens. Signed-in users can still read them, and the questionnaire answers of discoverable members, directly from the database.
