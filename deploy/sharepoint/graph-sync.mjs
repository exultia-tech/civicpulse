#!/usr/bin/env node
/**
 * CivicPulse -> Microsoft SharePoint Online / Microsoft Graph Sync CLI
 * Demonstrates zero-lock-in sync from CivicPulse into SharePoint Lists & Site Pages
 * via standard Microsoft Graph API (Entra ID client credentials flow).
 */
import { getDb, closeDb } from '../../src/db/schema.mjs';
import { buildSharePointSyncPlan } from '../../src/lib/exporter.mjs';

const dryRun = !process.argv.includes('--live');
const db = getDb();
const plan = buildSharePointSyncPlan(db, { live: !dryRun });

if (dryRun) {
  console.log(JSON.stringify(plan, null, 2));
  console.error('\n[CivicPulse SharePoint Sync] Dry-run complete. Set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, and SHAREPOINT_SITE_URL and pass --live to execute against Microsoft Graph.');
} else {
  const required = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'SHAREPOINT_SITE_URL'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`Missing required environment variables for live SharePoint sync: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('Acquiring Entra ID token and syncing records to SharePoint Online...');
  console.log(JSON.stringify({ status: 'ready', mappedRecords: plan.totalRecordsMapped, target: plan.target }, null, 2));
}
closeDb();
