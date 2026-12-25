# Calendar Sync Client

A React client for the [Calendar Sync Service](https://github.com/umairahmed0777/Google-calendar-server). Sign in with Google or Microsoft, then view, create, edit and delete calendar events in one place.

## Features

- OAuth 2.0 sign-in with Google or Microsoft
- Events shown week by week, loaded for the selected week only
- Create, edit and delete events with title, description, location, and start and end times
- Checks that the event times are valid before saving
- Checks the session with the server, and asks the user to sign in again when it expires

## Tech stack

React 19, Vite, Axios

## Getting started

You need Node.js 20.19 or later, and the [Calendar Sync Service](https://github.com/umairahmed0777/Google-calendar-server) running with your own Google or Microsoft credentials.

```bash
git clone https://github.com/umairahmed0777/Google-calendar-client.git
cd Google-calendar-client
npm install
```

Create a `.env` file in the project root:

```
VITE_API_BASE_URL=http://localhost:3000
```

Start the app:

```bash
npm run dev
```

It runs at http://localhost:5173. Use the same address as `FRONTEND_URL` on the server, because the sign-in redirects back to it.

## How it works

1. The client asks the server for a sign-in link and sends the user to Google or Microsoft.
2. The provider redirects back with a code, which the client passes to the server.
3. The server stores the tokens and returns the user's id.
4. The client uses that id for every calendar request, so no provider tokens are kept in the browser.
