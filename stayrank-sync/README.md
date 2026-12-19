# StayRank sync Worker

StayRank (`/stayrank/` on GitHub Pages) keeps each trip in the browser. When the organizer taps
**Share → Get a share link**, the trip is also stored by this Cloudflare Worker, so everyone who opens
the link sees and edits the same stays, votes, rooms and costs.

## Deploy (one time, about 5 minutes)

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Create Worker**.
   Name it `stayrank-sync` and deploy the placeholder.
2. **Edit code**: replace everything with the contents of `worker.js` from this folder, then **Deploy**.
3. **Storage & Databases → KV → Create namespace**, named for example `stayrank`.
4. Back in the Worker: **Settings → Bindings → Add → KV namespace**.
   Variable name: `STAYRANK`, namespace: the one you just made. Save and deploy.
5. Open `https://stayrank-sync.<your-subdomain>.workers.dev/` — it should show
   `{"ok":true,"app":"stayrank-sync"}`.

The app expects the Worker at `https://stayrank-sync.elijah-h-smith114.workers.dev` (same account as
`kinfold-sync`). If yours lives elsewhere, change it in StayRank → **Settings → Sync service address**,
or edit `DEFAULT_SYNC` near the top of the script in `stayrank/index.html`.

No secrets, cron triggers or paid features are needed.

## How it works

- `GET /v1/trip` and `PUT /v1/trip` with `Authorization: Bearer <trip code>`.
- The trip code (`sr-…`, in the share link) is never stored; the KV key is a SHA-256 hash of it.
- Every save carries the revision it was based on. If someone else saved first, the Worker answers
  `409` with the latest copy; the app merges the two (newest change per stay, vote, person… wins)
  and saves again, so two people editing at once don't overwrite each other.
- Only `https://elijahsmith114.github.io` (and `http://localhost:8766` for testing) may call it.
- Trips untouched for a year expire. Limit: 5 MB per trip.
