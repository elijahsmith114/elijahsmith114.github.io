# elijahsmith114.github.io
Website test

## Apps

- [`/stayrank/`](https://elijahsmith114.github.io/stayrank/) — StayRank: pick the group rental together
  (listings, voting, weighted ranking, rooms & rides, cost splitting). Shared trips sync through the
  Cloudflare Worker in [`stayrank-sync/`](stayrank-sync/README.md).
- [`/flowops/`](https://elijahsmith114.github.io/flowops/) — FlowOps: jobs, parts, buying, billing, how-to guides and office
  handover for a small plumbing company. [See it with example data](https://elijahsmith114.github.io/flowops/?demo). Devices
  share records through the Cloudflare Worker in [`flowops-sync/`](flowops-sync/README.md).
- [`/nexus/`](https://elijahsmith114.github.io/nexus/) — Nexus: map the people in your life, log the moments you share, and see
  who is close, who has gone quiet and who should meet. [See it with example data](https://elijahsmith114.github.io/nexus/?demo).
  Runs offline with no account; maps stay in the browser and are shared by link or file. Tests: `node --test nexus/test/*.js`.
- [`/readtheroom/`](https://elijahsmith114.github.io/readtheroom/) — Read the Room, Back Room: money, room counts, events, records, stock,
  checklists, how-to guides, marketing ideas and handover targets for a vinyl bar. [See it with example numbers](https://elijahsmith114.github.io/readtheroom/?demo).
  Phones share records through the Cloudflare Worker in [`readtheroom-sync/`](readtheroom-sync/README.md).
- [`/sawhorse/`](https://elijahsmith114.github.io/sawhorse/) — Sawhorse: plan home projects. Draw a pavilion, patio, deck, kitchen or bathroom, see it
  in 3D or on a real photo, compare options, check framing, drainage and wiring, price it yourself or hired, and share a family or contractor report.
  Style presets add finishes, furniture and lighting, and the 3D view saves a fine render or a labeled picture.
  Runs offline with no account; projects and photos stay in the browser. Prices live in `sawhorse/catalog.js`, each with its source. Restyle it from the
  top of `sawhorse/app.css`. Tests: `node --test sawhorse/test/*.js`.
