// Shared fixtures for live Supabase integration tests (npm run test:supabase).
//
// Safety rules for the SHARED hosted project:
//  * Every user, organization and file is namespaced with a unique RUN_ID.
//  * Cleanup deletes only ids recorded by this run. Nothing else is ever touched.
//  * The secret key is used ONLY to create/confirm/delete fixture users, seed rows a
//    client may not write (wallets, an admin grant) and clean up. Every security
//    assertion runs through a publishable-key client signed in as a normal user,
//    so Row Level Security is what is being tested.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const EVIDENCE_BUCKET = "organization-evidence";
export const LOT_EVIDENCE_BUCKET = "lot-evidence";
export const RUN_ID = `t13-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;

export function loadSupabaseTestConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const missing = [
    !url && "NEXT_PUBLIC_SUPABASE_URL (apps/web/.env.local)",
    !publishableKey && "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (apps/web/.env.local)",
    !secretKey && "SUPABASE_SECRET_KEY (.env.test.local at the repo root)",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`BLOCKED: live Supabase tests need ${missing.join(", ")}. See supabase/README.md.`);
  }
  if (publishableKey.startsWith("sb_secret_")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a secret key. Fix apps/web/.env.local before continuing.");
  }
  return { url, publishableKey, secretKey };
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export function createFixtures() {
  const config = loadSupabaseTestConfig();
  const admin = createClient(config.url, config.secretKey, clientOptions);
  const created = { userIds: new Set(), organizationIds: new Set(), objectPaths: new Set(), lotObjectPaths: new Set() };

  const fixtures = {
    config,
    admin,
    created,
    /** A publishable-key client with no session (anonymous). */
    anonClient() {
      return createClient(config.url, config.publishableKey, clientOptions);
    },
    email(label) {
      return `${RUN_ID}-${label}@example.com`;
    },
    password() {
      return `T13-${randomBytes(18).toString("base64url")}`;
    },
    /** Creates a confirmed user with the admin API (no email is sent). */
    async createConfirmedUser(label) {
      const email = fixtures.email(label);
      const password = fixtures.password();
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: `${RUN_ID} ${label}` },
      });
      if (error) throw new Error(`fixture user ${label}: ${error.message}`);
      created.userIds.add(data.user.id);
      return { id: data.user.id, email, password };
    },
    /** Signs a user in through the public API and returns their RLS-bound client. */
    async signIn(user) {
      const client = fixtures.anonClient();
      const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
      if (error) throw new Error(`sign-in ${user.email}: ${error.code ?? error.message}`);
      return { client, session: data.session };
    },
    /**
     * Owner invites `invitee` and the invitee accepts through the public RPCs (T1.4).
     * This is the only client path that adds members to an existing organization.
     */
    async inviteAndAccept(owner, organizationId, invitee, role, { confirmOwner = false } = {}) {
      const invited = await owner.client.rpc("create_organization_invitation", {
        p_organization_id: organizationId,
        p_email: invitee.email,
        p_role: role,
        p_confirm_owner: confirmOwner,
      });
      if (invited.error) throw new Error(`invite ${invitee.email}: ${invited.error.code} ${invited.error.message}`);
      const token = invited.data[0].invitation_token;
      const accepted = await invitee.client.rpc("accept_organization_invitation", { p_token: token });
      if (accepted.error) throw new Error(`accept ${invitee.email}: ${accepted.error.code} ${accepted.error.message}`);
      return { invitationId: invited.data[0].invitation_id, token };
    },
    trackUser(id) {
      created.userIds.add(id);
    },
    trackOrganization(id) {
      created.organizationIds.add(id);
    },
    trackLotObject(path) {
      created.lotObjectPaths.add(path);
    },
    trackObject(path) {
      created.objectPaths.add(path);
    },
    /** Deletes exactly what this run created, in dependency order. */
    async cleanup() {
      const problems = [];
      if (created.objectPaths.size > 0) {
        const { error } = await admin.storage.from(EVIDENCE_BUCKET).remove([...created.objectPaths]);
        if (error) problems.push(`storage: ${error.message}`);
      }
      if (created.lotObjectPaths.size > 0) {
        const { error } = await admin.storage.from(LOT_EVIDENCE_BUCKET).remove([...created.lotObjectPaths]);
        if (error) problems.push(`lot storage: ${error.message}`);
      }
      // Lots restrict organization deletion (traceability records must not vanish with
      // a cascade), so this run's lots are removed first; their declared sources and
      // evidence rows cascade. Only organizations created by this run are touched.
      if (created.organizationIds.size > 0) {
        const { error } = await admin.from("batches").delete().in("organization_id", [...created.organizationIds]);
        // PGRST205/42P01: the T2.1 table does not exist yet on this project; nothing to clean.
        if (error && error.code !== "PGRST205" && error.code !== "42P01") problems.push(`batches: ${error.message}`);
      }
      // Platform-admin decisions are written to admin_audit_logs, which is append-only and
      // restricts deletion of the organization and of the acting admin's profile. Those
      // records are intentionally retained (they are clearly named with RUN_ID); everything
      // else this run created is deleted.
      const retained = [];
      const { data: audited, error: auditError } = created.organizationIds.size
        ? await admin.from("admin_audit_logs").select("target_organization_id, actor_user_id").in("target_organization_id", [...created.organizationIds])
        : { data: [], error: null };
      if (auditError && auditError.code !== "PGRST205" && auditError.code !== "42P01") problems.push(`audit lookup: ${auditError.message}`);
      const auditedOrgs = new Set((audited ?? []).map((row) => row.target_organization_id));
      const auditActors = new Set((audited ?? []).map((row) => row.actor_user_id));

      for (const id of created.organizationIds) {
        if (auditedOrgs.has(id)) {
          retained.push(`organization ${id} (has audit history)`);
          continue;
        }
        const { error } = await admin.from("organizations").delete().eq("id", id);
        if (error) problems.push(`organization ${id}: ${error.message}`);
      }
      for (const id of created.userIds) {
        if (auditActors.has(id)) {
          // Keep the account (audit actor) but remove its admin rights.
          await admin.from("platform_admins").update({ revoked_at: new Date().toISOString() }).eq("user_id", id).is("revoked_at", null);
          retained.push(`user ${id} (audit actor; platform admin revoked)`);
          continue;
        }
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error && !auditedOrgs.size) problems.push(`user ${id}: ${error.message}`);
        else if (error) retained.push(`user ${id} (member of an audited organization)`);
      }
      if (retained.length > 0) {
        console.log(`[cleanup ${RUN_ID}] retained by design:\n  ${retained.join("\n  ")}`);
      }
      if (problems.length > 0) {
        throw new Error(`Cleanup incomplete for ${RUN_ID}:\n${problems.join("\n")}`);
      }
    },
  };
  return fixtures;
}

/** True when a PostgREST/Storage response denied the operation (error, or no rows). */
export function deniedOrEmpty({ data, error }) {
  return Boolean(error) || data === null || (Array.isArray(data) && data.length === 0);
}
