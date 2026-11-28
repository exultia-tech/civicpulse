#!/usr/bin/env node
import path from 'node:path';
import { getDb, closeDb, ROOT_DIR } from './db/schema.mjs';
import { exportStaticSite } from './lib/exporter.mjs';

const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT_DIR, 'dist-static');
const db = getDb();
const result = exportStaticSite(db, outDir);
console.log(JSON.stringify(result, null, 2));
closeDb();
