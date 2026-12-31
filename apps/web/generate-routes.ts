import { Generator, getConfig } from "@tanstack/router-generator";

const root = import.meta.dirname;
const config = getConfig({ target: "solid", quoteStyle: "double", semicolons: true }, root);
await new Generator({ config, root }).run();
