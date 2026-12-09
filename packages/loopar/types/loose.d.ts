// Loopar code (server and client) reads loosely shaped data: records,
// payloads, metadata, settings. Object.values/entries of it yield `any`,
// not `unknown`.
declare global {
  interface ObjectConstructor {
    values(o: {}): any[];
    entries(o: {}): [string, any][];
  }
}

export {};
