// A supervised process for test/unit/supervisor.test.ts:
//   <ready ms, -1: never> <exit(1) after ms, 0: never> <drain ms> [lines: write without pause]
const [ready, exit, drain] = process.argv.slice(2, 5).map(Number);
process.on("disconnect", () => process.exit(0));
if (ready >= 0) setTimeout(() => process.send?.("ready"), ready);
if (exit > 0) setTimeout(() => process.exit(1), exit);
process.on("SIGINT", () => setTimeout(() => process.exit(0), drain || 0));
if (process.argv[5] === "lines") setInterval(() => process.stdout.write(`${"x".repeat(200)}\n`.repeat(500)), 10);
setInterval(() => {}, 1000);
