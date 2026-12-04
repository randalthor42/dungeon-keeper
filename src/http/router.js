// Tiny router: method + path pattern with :params.
//
//   router.add('GET', '/characters/:id', handler)
//   handler(req, { params, query, body, ctx }) → { status?, body } | body

export function compilePattern(pattern) {
  const keys = [];
  const source = pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${source}/?$`), keys };
}

export function createRouter() {
  const routes = [];
  return {
    add(method, pattern, handler) {
      routes.push({ method, pattern, handler, ...compilePattern(pattern) });
      return this;
    },
    /**
     * @returns {{ handler, params } | { methodNotAllowed: string[] } | null}
     */
    match(method, path) {
      const allowed = [];
      for (const r of routes) {
        const m = r.regex.exec(path);
        if (!m) continue;
        if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) {
          allowed.push(r.method);
          continue;
        }
        const params = {};
        r.keys.forEach((k, i) => {
          params[k] = decodeURIComponent(m[i + 1]);
        });
        return { handler: r.handler, params, pattern: r.pattern };
      }
      return allowed.length ? { methodNotAllowed: [...new Set(allowed)] } : null;
    },
    get routes() {
      return routes.map((r) => `${r.method} ${r.pattern}`);
    },
  };
}
