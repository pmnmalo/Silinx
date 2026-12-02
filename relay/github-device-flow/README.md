# Silinx's GitHub sign-in relay

The browser edition of Silinx (on GitHub Pages) can sign in to GitHub with OAuth's device flow: Silinx shows a code,
and the user enters it at github.com/login/device. GitHub's two device-flow endpoints, `github.com/login/device/code`
and `github.com/login/oauth/access_token`, send no CORS headers, so a web page cannot call them. This relay, a
Cloudflare Worker, calls them for the page (#3196).

What it does, and nothing else:

- It answers `POST /login/device/code` and `POST /login/oauth/access_token` (and their CORS preflight) only.
- It forwards only those endpoints' own fields: `client_id` and `scope`; `client_id`, `device_code` and
  `grant_type`.
- It answers only Silinx's origins: `https://pmnmalo.github.io` unless `ALLOWED_ORIGINS` says otherwise.
- It keeps nothing and logs nothing. It has no storage, no console output and no analytics. The token GitHub gives
  passes through it once, to the page that asked for it.
- It forwards only requests for Silinx's OAuth App, whose client ID is its variable `CLIENT_ID`. Without `CLIENT_ID`
  it forwards nothing and answers 503 (`relay_not_configured`).
- It refuses a body over 4 KB (413): by its `Content-Length` before reading it, and by stopping the reading there
  whatever that header says.

Without a relay, the browser edition asks for a fine-grained personal access token instead.

## Deploying it (the maintainer)

1. Register Silinx's GitHub OAuth App (github.com ▸ Settings ▸ Developer settings ▸ OAuth Apps ▸ New OAuth App) and
   tick **Enable Device Flow**. Its client ID is public; the device flow uses no secret.
2. Deploy the worker with Cloudflare's command line, from this folder:

   ```bash
   npx wrangler deploy
   ```

3. Set `CLIENT_ID` to the OAuth App's client ID: in `wrangler.toml`'s `[vars]` (it is public), or in the worker's
   settings (Variables). The relay forwards nothing until it is set. Optionally, set `ALLOWED_ORIGINS` there too, to a
   comma-separated list of origins, if Silinx is served from somewhere else too.
4. In the repository, set `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_DEVICE_RELAY` (the worker's URL, for example
   `https://silinx-github-relay.<account>.workers.dev`) in `web/js/github-app.js`, then build the site again. The
   site's Content-Security-Policy then allows the relay's origin.

The test is `test/github-relay.test.js`.
