import type { TestProject } from "vitest/node";
// @ts-expect-error plain JavaScript helper shared with `npm run dev`
import { startMongo } from "../../scripts/mongo.mjs";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

export default async function setup(project: TestProject) {
  const mongo = await startMongo();
  project.provide("mongoUri", mongo.uri);
  return () => mongo.stop();
}
