import { createTestTemplate, dropTestTemplate } from "@workspace/db/dev";
import type { TestProject } from "vitest/node";

/** Once per `vitest` run: start Postgres if needed and migrate a template DB to clone from. */
export default async function setup(project: TestProject) {
  const template = await createTestTemplate();
  project.provide("templateDb", template);
  return () => dropTestTemplate(template);
}

declare module "vitest" {
  export interface ProvidedContext {
    templateDb: string;
  }
}
