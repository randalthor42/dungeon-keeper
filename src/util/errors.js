// Error types shared by the CLI, the services and the HTTP API.
//
// Every error the app throws on purpose is a DkError with a `kind`. The kind
// decides the CLI exit code and the HTTP status, so callers never have to
// match on message text.

export const EXIT = Object.freeze({
  OK: 0,
  USAGE: 1,
  VALIDATION: 2,
  NOT_FOUND: 3,
});

export const KINDS = Object.freeze({
  usage: { exit: EXIT.USAGE, status: 400 },
  validation: { exit: EXIT.VALIDATION, status: 422 },
  conflict: { exit: EXIT.VALIDATION, status: 409 },
  notFound: { exit: EXIT.NOT_FOUND, status: 404 },
  store: { exit: EXIT.VALIDATION, status: 500 },
});

export class DkError extends Error {
  /**
   * @param {string} kind one of KINDS
   * @param {string} message
   * @param {object} [details] extra data (problems list, ids, …)
   */
  constructor(kind, message, details = {}) {
    super(message);
    if (!KINDS[kind]) throw new TypeError(`unknown error kind "${kind}"`);
    this.name = 'DkError';
    this.kind = kind;
    this.details = details;
  }

  get exitCode() {
    return KINDS[this.kind].exit;
  }

  get httpStatus() {
    return KINDS[this.kind].status;
  }

  toJSON() {
    const out = { error: this.kind, message: this.message };
    if (this.details && Object.keys(this.details).length) out.details = this.details;
    return out;
  }
}

export class UsageError extends DkError {
  constructor(message, details) {
    super('usage', message, details);
    this.name = 'UsageError';
  }
}

export class ValidationError extends DkError {
  /**
   * @param {string} message summary line
   * @param {Array<{path: string, message: string}>} problems every problem found
   */
  constructor(message, problems = [], details = {}) {
    super('validation', message, { ...details, problems });
    this.name = 'ValidationError';
    this.problems = problems;
  }
}

export class NotFoundError extends DkError {
  constructor(what, id) {
    super('notFound', `${what} "${id}" not found`, { what, id });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends DkError {
  constructor(message, details) {
    super('conflict', message, details);
    this.name = 'ConflictError';
  }
}

export class StoreError extends DkError {
  constructor(message, details) {
    super('store', message, details);
    this.name = 'StoreError';
  }
}

export function isDkError(err) {
  return err instanceof DkError;
}

/** Collects problems while validating, then throws once with all of them. */
export class ProblemList {
  constructor() {
    this.items = [];
  }

  add(path, message) {
    this.items.push({ path, message });
    return this;
  }

  addAll(prefix, problems) {
    for (const p of problems) this.items.push({ path: prefix ? `${prefix}.${p.path}`.replace(/\.$/, '') : p.path, message: p.message });
    return this;
  }

  get ok() {
    return this.items.length === 0;
  }

  get length() {
    return this.items.length;
  }

  throwIfAny(summary) {
    if (this.items.length) {
      const n = this.items.length;
      const only = this.items[0];
      const text = n === 1 ? (only.path ? `${only.path}: ${only.message}` : only.message) : `${n} problems`;
      throw new ValidationError(`${summary}: ${text}`, this.items);
    }
  }
}

/** One line per problem, for the CLI. */
export function formatProblems(problems) {
  return problems.map((p) => (p.path ? `  ${p.path}: ${p.message}` : `  ${p.message}`)).join('\n');
}
