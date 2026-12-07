// Small helper for calling the AGENTX server. Throws an Error with the server's message (and code, if any) when a call fails.
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Could not reach AGENTX. Check your connection.'), { code: data.code });
  return data;
}
