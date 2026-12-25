/** These tests delete everything they find, so they only accept a database made for them. */
export function testDatabaseUrl(): URL {
  const url = new URL(
    process.env["TEST_DATABASE_URL"] ?? "postgres://lithos:lithos@localhost:5432/lithos_test",
  );
  if (!url.pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must point to a database whose name ends in _test");
  }
  return url;
}
