// Loopar code (server and client) reads loosely shaped data: records,
// payloads, metadata, settings. Object.values/entries of it yield `any`,
// not `unknown`.
declare global {
  interface ObjectConstructor {
    values(o: {}): any[];
    entries(o: {}): [string, any][];
  }

  // Field values are numbers from the database and strings from a form:
  // parsing accepts both (as JavaScript does).
  function parseInt(value: string | number, radix?: number): number;
  function parseFloat(value: string | number): number;
}

export {};
