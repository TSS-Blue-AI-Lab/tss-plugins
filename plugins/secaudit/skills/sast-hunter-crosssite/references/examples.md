# Cross-Site Flaws — Verify

## CSRF

A finding needs all three: the browser sends the login by itself, the request changes something that matters,
and nothing proves that the request came from the application's own pages.

**What protects:**
- A secret token per session that the server compares, or the framework's own protection
- Rejecting requests whose `Origin` is not the application's own, or whose `Sec-Fetch-Site` is `cross-site`. A
  missing header or `Origin: null` is not proof of an own page. `Sec-Fetch-Site` needs a fallback to `Origin`
- A required custom header, or a JSON body whose content type the server really checks. Both make the browser
  ask first, so they only help when CORS does not allow other sites

**`SameSite` on the login cookie:**
- `Strict` or an explicit `Lax` keeps the cookie off cross-site `POST`. OWASP calls it an extra layer, not a
  replacement. With one of them and no `GET` that changes something, record at most `low`
- `Lax` does not protect a `GET` that changes something
- `None` gives no protection
- Not set: only some browsers apply `Lax` by themselves, so do not count it as protection
- Subdomains count as the same site. This matters when others control one

**Login CSRF:** an attacker can sign a victim in to the attacker's account. Report it only when the victim would
then enter or link something valuable there.

## CORS

A finding needs an answer that is private **and** another site that can read it.

| Setting | Meaning |
|---|---|
| Copies the request's `Origin` and allows credentials | Every site can read the user's data |
| Checks the origin with starts-with, ends-with, contains or a loose pattern | An attacker registers a matching name |
| Allows `null` with credentials | A sandboxed frame on any site can send that origin |
| Allows an `http://` origin or a subdomain that others control | Whoever controls it can read the data |
| `*` without credentials | Fine for public data. A finding only when the network position is the protection, such as an internal service without login |
| `*` with credentials | Browsers refuse it, so it is a bug and not a hole. Check whether the library copies the origin instead |

CORS never stops a request from arriving. It is no protection against CSRF.

## Open redirect

A finding needs a target that someone else can choose, on a link that starts at the application's own address.

**What protects:** fixed targets, a key that the server maps to a target, a framework helper for local
addresses, or comparing the parsed scheme, host and port with a fixed list.

**What does not:** comparing the start or end of the text. Browsers read `//host` and `/\host` as another
website, and `https://own.example@host` goes to `host`. In browser code, `javascript:` addresses run code: that
belongs to `xss`.

By itself this helps phishing and is `Low`. It is worse when the redirect carries a token or code, or gets
around a check in a login flow. Name that.

## Not a finding

- Missing CSRF protection where code puts the token in a header
- A missing token on requests that change nothing, or on logout alone
- `Access-Control-Allow-Origin: *` on public data
- A redirect to a target from config or from a fixed list

## Vulnerable and safe

```java
// VULNERABLE: the login is a session cookie, and protection is off for every route
http.formLogin(withDefaults()).csrf(csrf -> csrf.disable());

// SAFE: leave the default on. Switch it off only for routes that take no cookie
http.formLogin(withDefaults()).csrf(csrf -> csrf.ignoringRequestMatchers("/webhooks/**"));
```

```csharp
// VULNERABLE: every site may read answers with the user's cookies
policy.SetIsOriginAllowed(_ => true).AllowCredentials();

// SAFE
policy.WithOrigins("https://app.example.com").AllowCredentials();
```

```ruby
# VULNERABLE
redirect_to params[:return_to], allow_other_host: true

# SAFE: the server knows the possible targets
redirect_to TARGETS.fetch(params[:return_to], root_path)
```

## Finding format

```markdown
### [FINDING] Descriptive name (path/to/file.ext:42)
**Confidence:** high
- **Flaw**: [CSRF / CORS / open redirect]
- **How the login is sent**: [cookie with its SameSite value / none needed]
- **Evidence**: [setting or route, and the missing or wrong check, with line numbers]
- **Result**: [what another site can change, read or gain]
- **Remediation**: [concrete change]
```

Challenge/Trace and the severity rating use **How the login is sent** and **Result**. The victim must visit a
page or click a link: say so.

Confidence: `high` when the login, the setting and the missing check are all in the code, `medium` when a proxy
or another service may add the check, `low` when it is unclear how the login is sent.
