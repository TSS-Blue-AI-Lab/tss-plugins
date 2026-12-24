# Cross-Site Flaws — Recon

## Login and cookies

Session setup, `Set-Cookie`, cookie options (`SameSite`, `Domain`), framework session config, `Authorization`
handling. Note the `SameSite` value of the login cookie, or that none is set.

## Requests that change something (CSRF)

- `POST`, `PUT`, `PATCH`, `DELETE` routes that rely on that login
- `GET` routes that change something
- Login, logout and account-linking routes, OAuth callbacks (`state`)
- Protection that is switched off: `csrf().disable()`, `@csrf_exempt`, `skip_before_action :verify_authenticity_token`,
  `[IgnoreAntiforgeryToken]`, route exceptions in the middleware
- WebSocket upgrades that accept the cookie without checking `Origin`

## CORS

`Access-Control-Allow-Origin`, `Access-Control-Allow-Credentials`, `cors(`, `CORSMiddleware`, `@CrossOrigin`,
`AllowAnyOrigin`, `SetIsOriginAllowed`, `add_header Access-Control-` in proxy config.

## Redirects

`redirect(`, `sendRedirect`, `Location` headers, `redirect_to`, `window.location`, `location.href`,
`router.push`, meta refresh. Typical parameters: `next`, `url`, `return`, `returnTo`, `continue`, `redirect_uri`.
