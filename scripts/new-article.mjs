import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";

const title = process.env.TITLE?.trim();
if (!title) {
  console.error('Usage: make article "My Article Title"');
  process.exit(1);
}

const slug = title
  .normalize("NFKD")
  .toLowerCase()
  .replace(/\p{M}/gu, "")
  .replace(/['’]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, "-")
  .replace(/^-|-$/g, "");

if (!slug) {
  console.error("Include at least one letter or number in the title.");
  process.exit(1);
}

const now = new Date();
const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map(value => String(value).padStart(2, "0"))
  .join("-");
const branch = `article/${slug}`;
const folder = `content/post/${date}-${slug}`;
const file = `${folder}/index.md`;

if (existsSync(folder)) {
  console.error(`Article folder already exists: ${folder}`);
  process.exit(1);
}

const draft = `---
title: ${JSON.stringify(title)}
author: Konrad Zdeb
date: ${date}
slug: ${JSON.stringify(slug)}
categories: []
tags: []
draft: true
description: ""
---

<!-- Write your article here. -->
`;

// Prepare the file first so a write failure cannot leave a new branch behind.
mkdirSync(folder);
writeFileSync(file, draft, { flag: "wx" });
const result = spawnSync("git", ["switch", "-c", branch], { stdio: "inherit" });
if (result.status !== 0) {
  unlinkSync(file);
  rmdirSync(folder);
  if (result.error) console.error(result.error.message);
  process.exit(1);
}

console.log(`Created ${file}`);
