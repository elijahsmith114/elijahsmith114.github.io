# Read the Room sync

A small Cloudflare Worker that lets the owners', manager's and team's phones share one set of records, and decides what each person may see.
Without it the app works, but everything stays on one device and roles do not lock anything.

## Set it up (about 15 minutes)

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) with an account the business owns.
2. **Storage & Databases → D1 → Create.** Name it `readtheroom`. The worker makes its own tables.
3. **Workers & Pages → Create → Worker.** Name it `readtheroom-sync` and deploy the starter code.
4. **Edit code.** Replace everything with [`worker.js`](worker.js) and deploy.
5. **Settings → Bindings → Add → D1 database.** Variable name `DB`, database `readtheroom`.
6. **Settings → Variables and Secrets → Add.** Type *Secret*, name `TEAM_CODE`, value a random code of 20 or more characters from a password manager. This is the owners' master key.
7. Deploy again.
8. In the app on the first owner's device: **Setup → Connect the team.** Enter the worker address and the code.
9. For everyone else: **Team → People → Phone link.** Send each person their own link, privately.

## Who sees what

| Role | Sees and changes |
|---|---|
| Owner | Everything, and only owners change roles, hand out links and approve public posts |
| General manager | Everything else, including money and pay |
| Shift lead | Lists, guides, the room, the crate, stock, and each night's numbers. No bills, bank balance or pay |
| Team member | Ticks lists, leaves notes, counts the room, updates the crate and stock. Reads guides. No money |

The worker enforces this, so a phone never receives records its role cannot see.

## Good to know

- Lost phone or someone left: **Team → People → Phone link → Sign out all phones**, or remove the person.
- Two people can edit the same record. The newest change to each field wins.
- With no signal, changes wait on the phone and send later.
- Save a backup from Setup now and then. Sync is not a backup.
- Nothing here can post to Instagram or change readtheroomatl.com.

## Tests

```bash
node --test readtheroom/test/core.test.js readtheroom-sync/worker.test.mjs
```
