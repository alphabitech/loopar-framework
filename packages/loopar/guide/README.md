# How an app of this Loopar is made

For whoever writes one: a person, an editor's agent, the Loopar Builder. One
topic per file, each with a line of when to read it. It is of this version of
Loopar: it comes with it, and changes with it.

- The code blocks with a file name are one small app (guard posts and their
  night shifts). `test/integration/guide.test.ts` puts them together, installs
  that app, runs it and checks its types: an example that stops being true
  fails there.
- An app may ship its own `guide/` with topics for the apps built on it.
- A topic is short, and says what the code doesn't say by itself: where a thing
  goes, what runs when, what fails and why. What reading one file tells stays out.

    # Title
    > When to read it, in one line.
