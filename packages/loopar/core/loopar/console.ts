import {Core} from "./core.ts";

export abstract class Console extends Core {
  async log(...args) {
    console.log(...args);
  }

  async error(...args) {
    console.error(...args);
  }

  async warn(...args) {
    console.warn(...args);
  }


  printMessage(...args) {
    console.log(`__________________________________________________________`);
    console.log(...args);
    console.log(`***********************************************************\n`);
  }

  printSuccess(...args) {
    console.log("\x1b[32m__________________________________________________________");
    console.log(...args);
    console.log(`\x1b[32m***********************************************************`);
    console.log("\x1b[0m", "");
  }

  printError(...args) {
    console.log("\x1b[31m__________________________________________________________");
    console.error(...args);
    console.log(`\x1b[31m***********************************************************`);
    console.log("\x1b[0m", "");
  }
}