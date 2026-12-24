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
9. For each other device: **Add another device**, pick the person, then send them their link. Each link signs in as that one person.

## Roles

Roles are off to start with, and everyone can see and change everything. **Setup → Roles and access** turns them on.

- Each person then sees and changes only what their role allows. This worker enforces it, so a phone never receives records its role cannot see.
- `TEAM_CODE` stops working while roles are on. Every device needs a personal link.
- Lost phone or someone left: **Setup → Team sync → Remove someone's devices**.
- Locked out? Add a variable `RESCUE` with the value `yes` and deploy. `TEAM_CODE` works again. Fix the roles, then delete `RESCUE`.

## Good to know

- With roles off, anyone holding the team code or a link can read and change everything. Send links privately.
- Two people can edit the same job. The newest change to each field wins.
- With no signal, changes wait on the phone and send later.
- Save a backup from Setup now and then. Sync is not a backup.

## Tests

```bash
node --test flowops/test/core.test.js flowops-sync/worker.test.mjs
```
