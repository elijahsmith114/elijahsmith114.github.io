# FlowOps sync

A small Cloudflare Worker that lets the phones and the office computer share one set of records.
Without it, FlowOps still works, but everything stays on one device.

## Set it up (about 15 minutes, free plan is enough to start)

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com). Use an account the company owns.
2. **Storage & Databases → D1 → Create.** Name it `flowops`. The worker makes its own tables.
3. **Workers & Pages → Create → Worker.** Name it `flowops-sync` and deploy the starter code.
4. **Edit code.** Replace everything with [`worker.js`](worker.js) and deploy.
5. **Settings → Bindings → Add → D1 database.** Variable name `DB`, database `flowops`.
6. **Settings → Variables and Secrets → Add.** Type *Secret*, name `TEAM_CODE`, value a random code of 20 or more characters from a password manager.
7. Deploy again.
8. In FlowOps on the main device: **Setup → Team sync → Connect a team.** Enter the worker address and the code.
9. For each other device: **Add another device**, then send that person the link.

## Good to know

- Anyone with the team code can read and change everything. Send links privately. If a phone is lost, change `TEAM_CODE` and connect the other devices again.
- Two people can edit the same job. The newest change to each field wins.
- With no signal, changes wait on the phone and send later.
- Save a backup from Setup now and then. Sync is not a backup.

## Tests

```bash
node --test flowops/test/core.test.js flowops-sync/worker.test.mjs
```
