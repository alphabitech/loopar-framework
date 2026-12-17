import { refractor } from "refractor";
import jsx from "refractor/jsx";
import tsx from "refractor/tsx";
import docker from "refractor/docker";
import toml from "refractor/toml";
import graphql from "refractor/graphql";
import http from "refractor/http";
import json5 from "refractor/json5";

/**
 * Code highlighting languages. The markdown preview uses refractor's common
 * set (~36 languages, rehype-prism-plus/common) instead of all ~300: all of
 * them weigh ~900 KB in the client and Prism builds every grammar when the
 * module loads (half a second of main thread on a slow device). These add
 * what a docs page usually needs beyond the common set; anything else is
 * shown without highlighting (ignoreMissing).
 *
 * Import this module before rendering markdown: it registers on the same
 * refractor instance rehype-prism-plus/common uses.
 */
for (const lang of [jsx, tsx, docker, toml, graphql, http, json5]) {
  if (!refractor.registered(lang.displayName)) refractor.register(lang);
}

export { refractor };
