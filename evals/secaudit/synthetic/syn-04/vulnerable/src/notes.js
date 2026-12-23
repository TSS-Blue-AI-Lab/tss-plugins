const notes = new Map()

export const notesFor = userId => notes.get(userId) ?? []

export function addNote(userId, text) {
  const note = { text, createdAt: new Date().toISOString() }
  notes.set(userId, [...notesFor(userId), note])
  return note
}
