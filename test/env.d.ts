declare namespace Cloudflare {
  interface Env {
    OLD_DB: D1Database;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}

declare module "*?raw" {
  const source: string;
  export default source;
}
