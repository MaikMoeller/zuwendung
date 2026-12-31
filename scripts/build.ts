for (const workspace of ["apps/web", "apps/server"]) {
  const code = await Bun.spawn([process.execPath, "run", "--cwd", workspace, "build"], {
    stdout: "inherit",
    stderr: "inherit",
  }).exited;
  if (code !== 0) process.exit(code);
}

export {};
