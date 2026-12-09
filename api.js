// One place that talks to the server. fetch() does NOT reject on 404/500, so res.ok is checked here.
// If A already wrote a helper like this, keep one of them and delete the other.
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null; // no body: don't parse
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    throw Object.assign(new Error(data?.error ?? `Request failed (${res.status})`), {
      status: res.status,
      details: data?.details,
    });
  }
  return data;
}
