const checks = ["typecheck", "lint", "solid2", "test", "build"];

const results = await Promise.all(
  checks.map(async (name) => {
    const child = Bun.spawn(
      [process.execPath, ...(name === "build" ? ["scripts/build.ts"] : ["run", name])],
      { stdout: "pipe", stderr: "pipe" },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { name, code, stdout, stderr };
  }),
);

for (const { name, code, stdout, stderr } of results) {
  console.log(`\n${name} (exit ${code})\n${stdout}${stderr}`);
}
process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;

export {};
