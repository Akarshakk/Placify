// Restore the demo to its seeded state (wipe via admin_reset_demo + Auth API, then reseed). Target: < 2 minutes.
// Run: npm run reset:demo
import { runSeed } from "./seed";

const t0 = Date.now();
runSeed()
  .then(() => {
    const secs = (Date.now() - t0) / 1000;
    console.log(`[reset] finished in ${secs.toFixed(1)}s${secs > 120 ? " — over the 2-minute budget!" : ""}`);
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
