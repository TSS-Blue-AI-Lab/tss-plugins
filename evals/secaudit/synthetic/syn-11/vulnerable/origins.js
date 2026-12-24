// The web apps of the company: people.brightpay.example, admin.brightpay.example
export function allowOrigin(req, res, next) {
  const origin = req.get('origin')
  res.vary('Origin')
  if (origin && origin.endsWith('brightpay.example')) {
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Access-Control-Allow-Credentials', 'true')
  }
  next()
}
