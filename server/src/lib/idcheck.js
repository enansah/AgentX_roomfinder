// Landlord ID checks: the Ghana Card photo and the selfie are looked at by AGENTX staff (Landlord checks on the
// staff site), who approve or send it back with a reason. An ID-check provider can plug in here later.
import { query } from '../db.js';
import { removeFile } from './storage.js';
import { sendSms } from './sms.js';
import { sendPush } from './push.js';
import { countsChanged } from './helpLive.js';

// While developing a check passes straight away, so the rest of the app can be tried. Set IDCHECK_DEV_AUTOPASS=false
// in server/.env to try the staff review on your computer (it needs migration 040). The live site always waits for staff.
export const autoPass = () => process.env.NODE_ENV !== 'production' && process.env.IDCHECK_DEV_AUTOPASS !== 'false';

// the reasons staff can pick when sending a check back (they can also type their own)
export const REJECT_REASONS = [
  'The card photo is blurry or cut off',
  'The selfie is too dark or blurry',
  'The face does not match the card photo',
  'The card number does not match the card',
  'The name does not match your AGENTX name',
];

// everyone who may review: managers (the second manager only with their Landlord checks switch on) and Support members
// switched on for it, who are active and not Away
export async function reviewers() {
  const { rows } = await query(
    `select s.id, s.role, to_jsonb(s) -> 'perms' as perms,
            s.id = (select m.id from staff m where m.role = 'manager' and m.active order by m.created_at, m.id limit 1) as main
       from staff s
      where s.active and s.deleted_at is null and not s.away
        and (s.role = 'manager' or coalesce((to_jsonb(s) ->> 'id_checks')::boolean, false))`,
  );
  return rows.filter((s) => s.role !== 'manager' || s.main || s.perms?.ids !== false);
}

// a landlord sent their card and selfie: tell the reviewers
export async function tellReviewers(name) {
  countsChanged(); // open staff-site pages update the Landlord checks count
  const people = await reviewers().catch(() => []);
  for (const s of people)
    sendPush('staff', s.id, { title: 'Landlord check waiting', body: `${name || 'A landlord'} sent their Ghana Card and selfie.`, url: process.env.STAFF_URL ? '/ids' : '/staff/ids', tag: 'id-check' }).catch(
      () => {},
    );
}

// tell the landlord the result, by SMS and phone alert
export async function tellLandlord(u, ok, reason) {
  countsChanged(); // one check fewer waiting
  const first = String(u.name || '').trim().split(/\s+/)[0] || 'there';
  const text = ok
    ? `AGENTX: Hi ${first}, your Ghana Card check is approved. You're verified and can now list rooms and add tenants.`
    : `AGENTX: Hi ${first}, we couldn't approve your Ghana Card check: ${reason}. Open AGENTX, go to Account and send it again.`;
  await sendSms(u.phone, text).catch(() => {});
  sendPush('user', u.id, {
    title: ok ? "You're verified" : 'Ghana Card check sent back',
    body: ok ? 'You can now list rooms and add tenants.' : reason + '. Send it again from Account.',
    url: '/landlord/account',
    tag: 'id-check',
  }).catch(() => {});
}

// delete a landlord's card photo and selfie from storage (the result and who reviewed it stay)
export async function dropIdFiles(userId) {
  const { rows } = await query(
    `select c.url as card, f.url as face from users u
       left join uploads c on c.id = u.card_upload_id
       left join uploads f on f.id = u.face_upload_id
      where u.id = $1`,
    [userId],
  );
  for (const url of [rows[0]?.card, rows[0]?.face]) if (url) await removeFile(url);
  await query('update users set id_files_gone_at = now() where id = $1', [userId]);
}

// every day: delete the ID photos of checks approved more than 30 days ago
export async function dropOldIdFiles() {
  const { rows } = await query(
    "select id from users where id_status = 'approved' and id_files_gone_at is null and id_reviewed_at < now() - interval '30 days'",
  ).catch((e) => (e.code === '42703' ? { rows: [] } : Promise.reject(e))); // before migration 040: nothing to do
  for (const r of rows) await dropIdFiles(r.id);
  return rows.length;
}
