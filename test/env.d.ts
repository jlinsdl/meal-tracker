declare namespace Cloudflare {
  interface Env {
    TEST_KEY: string;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
