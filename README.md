# yenestore-app

The Yene Store Telegram Mini App: shops for buyers, orders for shop owners. React 19 + Vite, the
Telegram Mini Apps SDK (`@tma.js/sdk-react`), plain CSS in the approved Peace Ride style.

```bash
npm install
npm run dev        # http://127.0.0.1:5180, forwards /v1 to the API on :4100
npm run check      # typecheck + lint + tests
npm run build
```

Outside Telegram the app has no signed launch data and shows "Please open this from Telegram".
In production `VITE_API_URL` points at yenestore-api.
