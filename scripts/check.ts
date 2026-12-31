const checks = {
  typecheck: ["run", "typecheck"],
  lint: ["run", "lint"],
  solid2: ["run", "solid2"],
  test: ["run", "test", "--project", "tests"],
  build: ["scripts/build.ts"],
};

const run = async ([name, args]: [string, string[]]) => {
  const child = Bun.spawn([process.execPath, ...args], { stdout: "pipe", stderr: "pipe" });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { name, code, stdout, stderr };
};

const results = await Promise.all(Object.entries(checks).map(run));
// Measures time, so it gets a process of its own once nothing else competes for the processor.
results.push(await run(["timed", ["run", "test", "--project", "timed"]]));

for (const { name, code, stdout, stderr } of results) {
  console.log(`\n${name} (exit ${code})\n${stdout}${stderr}`);
}
process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;

export {};
