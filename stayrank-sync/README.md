# StayRank sync Worker

StayRank (`/stayrank/` on GitHub Pages) keeps each trip in the browser. When the organizer taps
**Share → Get a share link**, the trip is also stored by this Cloudflare Worker, so everyone who opens
the link sees and edits the same stays, votes, rooms and costs.

## Deploy from GitHub (works from a phone, no copy and paste)

The workflow `.github/workflows/stayrank-sync.yml` deploys this Worker, creates its KV
namespace if needed and binds it as `STAYRANK`. It runs whenever this folder changes on
`main`, and you can run it by hand from the repository's **Actions** tab.

1. In Cloudflare: **My Profile → API Tokens → Create Token**. Choose the
   **Edit Cloudflare Workers** template, set **Account Resources** to your account,
   then **Continue to summary → Create Token** and copy the token.
2. In GitHub: repository **Settings → Secrets and variables → Actions → New repository secret**.
   - `CLOUDFLARE_API_TOKEN`: the token from step 1.
   - `CLOUDFLARE_ACCOUNT_ID`: the Account ID shown on the Cloudflare **Workers & Pages** page.
3. In GitHub: **Actions → Deploy StayRank sync worker → Run workflow**.

When it finishes, https://stayrank-sync.elijah-h-smith114.workers.dev answers with
`{"ok":true,"app":"stayrank-sync",...}`. Secrets such as `FIRECRAWL_API_KEY` set in the
Cloudflare dashboard are kept across deploys.

## Deploy by hand in the dashboard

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

## Listing lookup (paste a link)

When someone pastes an Airbnb, VRBO or Booking.com link, the app calls `GET /v1/import?url=…` and the Worker
reads the listing page: name, photo, location, guests, bedrooms, beds, baths, room-by-room beds, amenities,
rating, reviews, host and Superhost. Browsers can't read other sites directly, which is why this goes through
the Worker.

Airbnb loads prices separately from the page, so a plain lookup doesn't include the price. To get prices
(and a fallback when a site blocks the lookup), add your Firecrawl key: Worker → **Settings → Variables and
Secrets → Add → Secret**, name `FIRECRAWL_API_KEY`. Firecrawl is only called when the price or basic details
are missing, and only when the trip has dates.

## Find stays (search Airbnb)

On the Stays tab, **Find stays** searches Airbnb for the trip's place, dates and group size, with optional filters: type of place, most each person will pay, minimum bedrooms and beds, and must-have amenities. The app calls `GET /v1/search?place=…&check_in=…&check_out=…&adults=…`; the Worker loads Airbnb's search page and returns each result's name, photo, total price for the dates, bedrooms, beds, baths, rating and link. Results Airbnb suggests for other dates are left out, so every price is for the trip's own nights.

- **Add** puts a stay on the list right away with its Airbnb price for those dates, then fills in amenities, rooms and beds, guests and the rest from the listing page (the same lookup as pasting a link).
- **Compare date options** runs the same search for every proposed date option and shows the cheapest and middle price per person for each, plus each stay's price on the other dates.
- **VRBO, Booking.com, Expedia and Google** don't allow automated searching, so StayRank opens their search pages with the place, dates and group filled in. **Paste several links at once** adds the ones you like in one go.

Nothing is stored for a search; it uses no Workers KV reads or writes.

## Getting there (miles, drive and flight times, travel cost)

On the People tab, each person adds the town they're coming from. StayRank then shows, for every stay:
- **Drive:** miles, time and gas cost per person for the round trip, shared by everyone from the same home.
- **Fly:** nearest airports (hubs preferred), door-to-door time, and about how much it costs: a typical round-trip fare for the distance plus a shared rental car and gas.
- StayRank picks the faster way for each home (it flies when the drive is over 7 hours and flying saves at least an hour). Tap 🚗 or ✈️ to choose instead.
- Totals: average and longest trip, travel for the group, and stay + travel per person. These also appear on stay cards, in Compare and in Find stays results.

Gas price, miles per gallon, people per car and rental price per day are set on the People tab.

**Travel limits** (People tab): the organizer, as the main driver, sets the trip's longest drive (time behind the wheel), the most for a flight (round-trip ticket) and the longest flight (time in the air). Anyone can set their own limits instead. The organizer's home always drives, so stays past the main driver's drive are too far; everyone else drives or flies, whichever stays within their limits. Stays past someone's limit show "Too far for …". The Stays tab can filter to "Within travel limits" and sort by shortest trip, Compare counts people past their limits, and Find stays can hide results past anyone's limits.

The limits also drive the search. In Find stays, **Within our travel limits** searches Airbnb across a map area instead of one town. The area is centered on the organizer's home, the middle of everyone's homes, or any one home, and reaches as far as the longest drive. The trip's limits can be edited right there (each person's own are on People). Results past anyone's limits are hidden, with a note saying whose limits they're past. The Worker takes the area as `ne_lat`, `ne_lng`, `sw_lat` and `sw_lng` on `/v1/search`.

Airbnb only returns about 20 popular stays for a large area, so the app splits the area into a 3 by 3 grid and searches each square, nearest first, three at a time. Results show up as they arrive and are merged, so stays close to home are found as well as ones near the edge.

### Beach stays (a longer drive is OK)

**🏖 Beach stays** lets a beach stay take a longer drive than everything else: 1.5×, 2×, 2.5× or 3× each person's drive limit (for example 6h with a 3h limit). Flight limits don't change. A stay counts as a beach stay when its name, description or town mentions the beach or the ocean, or when it was found in a beach-town search. With **Within our travel limits**, the search also looks in up to 8 beach towns (coast and Great Lakes) within the longer drive, and the map shows that range as an orange dotted ring. Stays that only fit because of the longer drive are marked "🏖 Longer drive, it's the beach". The setting is saved with the trip, so the Stays tab uses it too.

### Look for, sort, filter and map

- **Look for** chips (lakefront, riverfront, beachfront, near the beach, waterfront, mountain views, water views, basement, pool table, game room, theater room, fire pit, hot tub, pool, dock or kayaks, sauna, secluded, near town, large group) match words in each listing's title and description. Matching stays rank first, with the matches shown on each card. Tick **Must have all** to show only stays with every chosen feature.
- **Sort** by best match, price, trip time, closest to home, rating or beds. **Filter** by rating, price per person, free cancellation and guest favorites.
- **Map** shows the results with price pins, everyone's homes and the drive-limit circle. Tap a pin to add the stay. The Stays tab has its own map (the 🗺 Map button) with each stay's rank and price. Maps use Leaflet (bundled in `vendor/leaflet`, BSD-2-Clause) and OpenStreetMap tiles.

The Worker looks up places with `GET /v1/geo?q=…` (OpenStreetMap's Nominatim) and driving routes with `POST /v1/route` (the public OSRM route server); both are cached and use no Workers KV. The airport list (`stayrank/vendor/airports.json`) comes from OurAirports, which is public domain: airports of medium or large size with scheduled flights.

## Date polls (GroupMe, WhatsApp, texts)

On the Dates tab, **📊 Make a poll link** creates a link to send in a group chat. It opens `poll.html`, a small page that shows only the trip's name and its proposed dates. Each person picks their name, or types it if they're not on the list, and taps Works, Maybe or Can't. Nobody needs the app or an account. Answers are saved into the trip under that person's name, and new names are added to People. The app picks them up within about 20 seconds.

People can also **suggest their own dates** in the poll. Everyone except the organizer gets one suggestion; a new one replaces their old one (and its votes). Suggestions are checked: real dates, check-out after check-in, 1 to 30 nights, not in the past and within 3 years. Dates already in the poll aren't added twice; they're marked Works for that person instead. Suggestions show in their own group, "Suggested by the group", below the organizer's dates, with who suggested them, in both the poll and the app. Everyone can vote on them. When the organizer chooses one, it becomes the trip's dates and moves up into the proposed dates.

The link holds a poll id, not the trip's private code. The Worker keeps the trip code encrypted under that id (`/v1/poll`), the same way as group codes, so the link can only read the date options, names and answers, and only write date answers. **New link** turns the old link off. Anyone with the link can answer under any name, so share it only with the group.

## How it works

- `GET /v1/trip` and `PUT /v1/trip` with `Authorization: Bearer <trip code>`.
- The trip code (`sr-…`, in the share link) is never stored; the KV key is a SHA-256 hash of it.
- Every save carries the revision it was based on. If someone else saved first, the Worker answers
  `409` with the latest copy; the app merges the two (newest change per stay, vote, person… wins)
  and saves again, so two people editing at once don't overwrite each other.
- Only `https://elijahsmith114.github.io` (and `http://localhost:8766` for testing) may call it.
- Trips untouched for a year expire. Limit: 5 MB per trip.
- `/v1/import` only fetches pages from listing sites (Airbnb, VRBO, Booking.com, Expedia, Hotels.com and a few others).

## Accounts (passkeys)

People can sign in so their trips follow them to every device. There is no password and nothing to
configure: sign-in uses passkeys (Face ID, Touch ID, Windows Hello, an Android screen lock, or a phone
scanned from a computer), with a backup code for devices that can't use passkeys.

- `POST /v1/auth/register/options` and `/v1/auth/register/verify` create an account, or add a passkey
  to a signed-in account. `POST /v1/auth/login/options` and `/v1/auth/login/verify` sign in.
  `POST /v1/auth/recover` signs in with a backup code. `POST /v1/auth/logout` ends the session.
- The Worker checks each passkey signature itself (WebCrypto, ES256 or RS256). Challenges work once
  and expire after 5 minutes. Passkeys are tied to the site that made them (`elijahsmith114.github.io`).
- `GET /v1/me` and `PUT /v1/me` (with `Authorization: Bearer <session>`) read and update the account's
  name and its list of trips (trip code, trip name, and which person you are in it). Changes merge
  per trip, newest first. `POST /v1/me/recovery` makes a new backup code and retires the old one.
- Sessions last 180 days. Session tokens and backup codes are only stored as SHA-256 hashes.

## Group codes

`POST /v1/invite` (with the trip code) returns a short group code like `K7QM-4XPA`, and
`GET /v1/invite?c=K7QM4XPA` turns it back into the trip code. The trip code is stored encrypted
(AES-GCM) with a key made from the group code, under a hashed key, so the stored data alone doesn't
reveal any trip. Group codes use 8 characters without look-alikes (no 0/O or 1/I/L) and last a year
from their last use.

## Free plan limits

Workers KV's free plan allows about 1,000 writes and 100,000 reads a day. Every trip save, sign-in
and group code uses a few writes, which is plenty for friends and family. If the app ever reports
sync errors on a busy day, the paid Workers plan raises these limits.
