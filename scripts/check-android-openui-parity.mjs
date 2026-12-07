#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const specPath = path.join(repoRoot, "android", "app", "build", "openui", "openui-spec.json");
const sharedCatalogModulePath = path.join(repoRoot, "shared", "dist", "openui-catalog.js");

const REQUIRED_CORE_COMPONENTS = [
  "Page",
  "Section",
  "Card",
  "Text",
  "MetricRow",
  "Metric",
  "KeyValueList",
  "KeyValueItem",
  "BulletList",
  "RiskBadge",
  "Callout",
  "CodeBlock",
  "CodeDiff",
  "Diagram",
  "ExploreGroup",
  "ExploreButton",
];

function isZodOptional(fieldSchema) {
  if (!fieldSchema || typeof fieldSchema !== "object") return false;
  if (typeof fieldSchema.isOptional === "function") {
    return fieldSchema.isOptional();
  }
  const typeName = fieldSchema.def?.type ?? fieldSchema._def?.typeName;
  return typeName === "optional" || typeName === "ZodOptional" || typeName === "default" || typeName === "ZodDefault";
}

async function main() {
  let rawSpec;
  try {
    rawSpec = await readFile(specPath, "utf8");
  } catch (err) {
    console.error(`Missing Android OpenUI spec at ${specPath}.`);
    console.error("Run `./gradlew :app:openuiExportSpec` inside `android/` first.");
    process.exit(1);
  }

  let sharedCatalog;
  try {
    sharedCatalog = await import(pathToFileURL(sharedCatalogModulePath).href);
  } catch (err) {
    console.error(`Missing built shared catalog at ${sharedCatalogModulePath}.`);
    console.error("Run `npm run build -w shared` first.");
    process.exit(1);
  }

  const androidSpec = JSON.parse(rawSpec);
  const androidDefs = androidSpec?.schema?.$defs ?? {};
  const sharedDefs = new Map(
    (sharedCatalog.SHOWME_COMPONENT_DEFS ?? []).map((def) => [def.name, def]),
  );

  const errors = [];

  if (androidSpec.root !== "Page") {
    errors.push(`Android root component is '${androidSpec.root}', expected 'Page'.`);
  }

  for (const coreName of REQUIRED_CORE_COMPONENTS) {
    if (!androidDefs[coreName]) {
      errors.push(`Android spec is missing required core component '${coreName}'.`);
    }
    if (!sharedDefs.has(coreName)) {
      errors.push(`Shared catalog is missing required core component '${coreName}'.`);
    }
  }

  for (const [name, androidDef] of Object.entries(androidDefs)) {
    const sharedDef = sharedDefs.get(name);
    if (!sharedDef) {
      errors.push(`Android component '${name}' does not exist in shared/src/openui-catalog.ts.`);
      continue;
    }

    const androidProps = Object.keys(androidDef.properties ?? {});
    const androidRequired = new Set(androidDef.required ?? []);
    const sharedShape = sharedDef.props?.shape ?? {};
    const sharedProps = Object.keys(sharedShape);

    if (
      androidProps.length !== sharedProps.length ||
      androidProps.some((prop, idx) => prop !== sharedProps[idx])
    ) {
      errors.push(
        `Positional parameter mismatch for '${name}':\n` +
          `  Android: (${androidProps.join(", ")})\n` +
          `  Shared:  (${sharedProps.join(", ")})`,
      );
      continue;
    }

    for (const propName of sharedProps) {
      const sharedRequired = !isZodOptional(sharedShape[propName]);
      const isAndroidRequired = androidRequired.has(propName);
      if (sharedRequired !== isAndroidRequired) {
        errors.push(
          `Required/optional mismatch on '${name}.${propName}': ` +
            `Android=${isAndroidRequired ? "required" : "optional"}, ` +
            `Shared=${sharedRequired ? "required" : "optional"}`,
        );
      }
    }
  }

  const unported = [...sharedDefs.keys()].filter((name) => !androidDefs[name]);
  if (unported.length > 0) {
    console.warn(
      `Note: ${unported.length} additional shared catalog component(s) not yet registered on Android: ${unported.join(", ")}`,
    );
  }

  if (errors.length > 0) {
    console.error("OpenUI Android <-> Shared catalog parity check FAILED:");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `OpenUI Android <-> Shared parity check PASSED (${Object.keys(androidDefs).length} Android components verified in exact positional order).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
