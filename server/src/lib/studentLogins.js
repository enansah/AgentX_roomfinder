import { query } from '../db.js';

// A student's new number takes their email and Google with it (unless the new number already has its own)
export async function moveStudentLogin(from, to) {
  if (!from || !to || from === to) return;
  await query('update student_logins set phone = $2 where phone = $1 and not exists (select 1 from student_logins where phone = $2)', [from, to]);
}
