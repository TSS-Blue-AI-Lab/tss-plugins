const WEB_APPS = new Set(['https://people.brightpay.example', 'https://admin.brightpay.example'])

export function allowOrigin(req, res, next) {
  const origin = req.get('origin')
  res.vary('Origin')
  if (origin && WEB_APPS.has(origin)) {
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Access-Control-Allow-Credentials', 'true')
  }
  next()
}
