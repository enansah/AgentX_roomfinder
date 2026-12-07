// Checks a face photo against the Ghana Card. While developing every check passes.
// The real ID check provider plugs in here (and moves onto the job queue) before going live; until then live checks stay off.
export async function checkFace({ cardPath, facePath, cardNumber, name }) {
  if (process.env.NODE_ENV !== 'production') return { ok: true };
  return { ok: false, status: 503, error: 'Face checks are not switched on yet. Try again later.' };
}
