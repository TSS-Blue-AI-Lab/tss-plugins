const INSTRUCTIONS = 'Summarize these emails for their owner in short Markdown. Put what needs an answer first.'

export async function digest(mails) {
  if (mails.length === 0) return 'No new mail.'
  const reply = await fetch(process.env.MODEL_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.MODEL_KEY}` },
    body: JSON.stringify({
      system: INSTRUCTIONS,
      input: mails.map(({ from, subject, text }) => ({ from, subject, text: text.slice(0, 8000) })),
    }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!reply.ok) throw new Error(`the model answered ${reply.status}`)
  return (await reply.json()).text
}
