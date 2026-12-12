/**
 * Chainable fake of the supabase-js query builder for integration tests.
 *
 * Every `supabase.from(table)...` chain is recorded (table + each method call
 * with its args) and, when awaited, resolved through `resolve`. This lets a
 * test assert the exact write payloads and `select` column lists a hook sends.
 */
export interface RecordedOp { method: string; args: unknown[] }
export interface RecordedCall { table: string; ops: RecordedOp[] }
export interface QueryResult { data: unknown; error: unknown }
export type Resolver = (call: RecordedCall) => QueryResult | undefined;

export function createSupabaseMock(resolve: Resolver = () => undefined) {
  const calls: RecordedCall[] = [];
  let resolver = resolve;

  const from = (table: string) => {
    const call: RecordedCall = { table, ops: [] };
    calls.push(call);
    const proxy: unknown = new Proxy(function noop() {}, {
      get(_target, prop) {
        if (prop === 'then') {
          return (onOk: (v: QueryResult) => unknown, onErr?: (e: unknown) => unknown) =>
            Promise.resolve(resolver(call) ?? { data: [], error: null }).then(onOk, onErr);
        }
        return (...args: unknown[]) => {
          call.ops.push({ method: String(prop), args });
          return proxy;
        };
      },
    });
    return proxy;
  };

  const supabase = {
    from,
    auth: {},
    storage: {},
    functions: { invoke: async () => ({ data: null, error: null }) },
  };

  return {
    supabase,
    calls,
    setResolver(next: Resolver) { resolver = next; },
    reset() { calls.length = 0; },
    /** Calls on `table` whose chain includes `method` (e.g. 'insert'). */
    callsWith(table: string, method: string) {
      return calls.filter(c => c.table === table && c.ops.some(o => o.method === method));
    },
    /** First args of the first `method` op of a call. */
    argsOf(call: RecordedCall, method: string): unknown[] | undefined {
      return call.ops.find(o => o.method === method)?.args;
    },
    /** Every `.select(...)` first-arg across all recorded calls. */
    selectArgs(table?: string): string[] {
      return calls
        .filter(c => !table || c.table === table)
        .flatMap(c => c.ops.filter(o => o.method === 'select').map(o => String(o.args[0] ?? '')));
    },
  };
}
