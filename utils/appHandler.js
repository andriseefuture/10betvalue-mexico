import { spawn } from "child_process";

export async function restartApp() {
  console.log("Executing restart command...");
  
  const subprocess = spawn(process.argv[0], process.argv.slice(1), {
    detached: true,
    stdio: "inherit"
  });

  subprocess.on('error', (err) => {
    console.error('Failed to restart app:', err);
  });

  subprocess.unref();

  // Give it a moment to spawn before exiting
  // This helps ensure the new process has time to detach properly
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  process.exit(0);
}