import { Router } from 'express';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import { dbExecute, dbQueryAll, dbQueryOne } from './db.ts';
import { requireAuth, requirePasswordChanged } from './routes.ts';
import { writeAuditLog } from './security.ts';
import { storeFileUnified, getSignedOrLocalAccess } from './services/storageRouter.ts';
import { generateCertificatePdf } from './services/certificatePdfService.ts';
import {
  computeAcademicRankingsAndHonours,
  generateHonourRollPdf,
  type EducationDivision,
  type HonourAwardTier,
  type RankingPolicy,
} from './services/honourRollService.ts';

const PROG_MANAGERS = new Set([
  'super_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'school_admin',
  'academic_coordinator',
  'hod',
  'head_teacher',
]);

const CERT_APPROVERS = new Set([
  'super_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'school_admin',
]);

function isRoleIn(auth: NonNullable<Express.Request['auth']>, allowed: Set<string>): boolean {
  return (
    auth.isPlatformSuperAdmin ||
    allowed.has(String(auth.user.role || '').toLowerCase()) ||
    allowed.has(String(auth.user.dutyPostCode || '').toLowerCase())
  );
}

function getBaseUrl(req: any): string {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'krrglobal.online';
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  return `${proto}://${host}`;
}

function safeJsonParse<T>(raw: any, fallback: T): T {
  try {
    if (!raw) return fallback;
    return typeof raw === 'string' ? (JSON.parse(raw) as T) : (raw as T);
  } catch {
    return fallback;
  }
}

export function buildProgressionAndHonoursRouter(): Router {
  const router = Router();

  // ============================================================================
  // PUBLIC CERTIFICATE & HONOUR ROLL VERIFICATION (minimal non-sensitive fields)
  // ============================================================================
  router.get('/public/certificates/verify/:code', async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const code = String(req.params.code || '').trim();
      if (!code || code.length < 4) {
        return res.status(400).json({ status: 'not_found', message: 'Verification code is required.' });
      }

      const cert = await dbQueryOne<any>(
        `SELECT c.certificate_number, c.verification_code, c.student_name, c.certificate_type,
                c.issue_date, c.expires_at, c.status, c.revoked_at, c.revoke_reason,
                c.academic_year, c.signatory_name, c.signatory_title, s.name as school_name
         FROM certificates c
         LEFT JOIN schools s ON s.id = c.school_id
         WHERE UPPER(c.verification_code) = UPPER(?) OR UPPER(c.certificate_number) = UPPER(?)
         LIMIT 1`,
        [code, code]
      );
      if (cert) {
        const today = new Date().toISOString().slice(0, 10);
        let verificationStatus: 'valid' | 'revoked' | 'expired' | 'not_issued' = 'valid';
        if (cert.status === 'revoked') verificationStatus = 'revoked';
        else if (cert.status !== 'issued') verificationStatus = 'not_issued';
        else if (cert.expires_at && String(cert.expires_at).slice(0, 10) < today) verificationStatus = 'expired';

        return res.json({
          kind: 'certificate',
          verificationStatus,
          certificateNumber: cert.certificate_number,
          verificationCode: cert.verification_code,
          schoolName: cert.school_name || 'Registered School',
          studentName: cert.student_name,
          title: cert.certificate_type,
          academicYear: cert.academic_year || '',
          issueDate: cert.issue_date,
          expiresAt: cert.expires_at || null,
          revokedAt: cert.revoked_at || null,
          revokeReason: cert.status === 'revoked' ? cert.revoke_reason || 'Revoked by school administration' : null,
          signatoryName: cert.signatory_name || '',
          signatoryTitle: cert.signatory_title || '',
        });
      }

      const honour = await dbQueryOne<any>(
        `SELECT h.certificate_number, h.verification_code, h.student_name, h.award_tier, h.award_title,
                h.education_level_code, h.class_label, h.academic_year_label, h.term_label,
                h.issued_at, h.status, h.revoked_at, h.revoke_reason, h.signatory_name, h.signatory_title,
                s.name as school_name
         FROM honour_roll_awards h
         LEFT JOIN schools s ON s.id = h.school_id
         WHERE UPPER(h.verification_code) = UPPER(?) OR UPPER(h.certificate_number) = UPPER(?)
         LIMIT 1`,
        [code, code]
      );
      if (honour) {
        const verificationStatus =
          honour.status === 'revoked' ? 'revoked' : honour.status === 'issued' ? 'valid' : 'not_issued';
        return res.json({
          kind: 'honour_roll',
          verificationStatus,
          certificateNumber: honour.certificate_number,
          verificationCode: honour.verification_code,
          schoolName: honour.school_name || 'Registered School',
          studentName: honour.student_name,
          title: honour.award_title,
          awardTier: honour.award_tier,
          division: honour.education_level_code,
          classLabel: honour.class_label,
          academicYear: honour.academic_year_label || '',
          term: honour.term_label || '',
          issueDate: honour.issued_at ? String(honour.issued_at).slice(0, 10) : '',
          revokedAt: honour.revoked_at || null,
          revokeReason: honour.status === 'revoked' ? honour.revoke_reason || 'Revoked by school administration' : null,
          signatoryName: honour.signatory_name || '',
          signatoryTitle: honour.signatory_title || '',
        });
      }

      return res.status(404).json({
        verificationStatus: 'not_found',
        message: 'No certificate or honour roll award matched this verification code.',
      });
    } catch (err) {
      next(err);
    }
  });

  // Require authentication for all remaining routes in this router
  router.use(requireAuth, requirePasswordChanged);

  // ============================================================================
  // 1. VICE PRINCIPAL TEACHER PROGRESSION SHEETS
  // ============================================================================
  router.get('/progression-sheets', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const isMgr = isRoleIn(req.auth!, PROG_MANAGERS);
      const statusFilter = String(req.query.status || '').trim();
      const department = String(req.query.department || '').trim();
      const clauses = ['school_id = ?'];
      const args: any[] = [sid];

      if (!isMgr) {
        clauses.push(`status = 'published'`);
      } else if (statusFilter) {
        clauses.push('status = ?');
        args.push(statusFilter);
      }
      if (department) {
        clauses.push('LOWER(department) = LOWER(?)');
        args.push(department);
      }

      const rows = await dbQueryAll<any>(
        `SELECT * FROM teacher_progression_sheets WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
        args
      );
      const sheets = rows.map((r) => ({
        ...r,
        assignedTeacherIds: safeJsonParse<string[]>(r.assigned_teacher_ids_json, []),
        templateRows: safeJsonParse<any[]>(r.template_rows_json, []),
      }));
      res.json({ sheets });
    } catch (err) {
      next(err);
    }
  });

  router.get('/progression-sheets/mine', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const staff = await dbQueryOne<any>(
        `SELECT id, department FROM staff WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
        [sid, u.id, u.email || '']
      );
      const rows = await dbQueryAll<any>(
        `SELECT * FROM teacher_progression_sheets WHERE school_id = ? AND status = 'published' ORDER BY published_at DESC, updated_at DESC`,
        [sid]
      );
      const assigned = rows
        .map((r) => ({
          ...r,
          assignedTeacherIds: safeJsonParse<string[]>(r.assigned_teacher_ids_json, []),
          templateRows: safeJsonParse<any[]>(r.template_rows_json, []),
        }))
        .filter((s) => {
          const ids: string[] = s.assignedTeacherIds;
          if (!ids.length) {
            // If no explicit teacher IDs were set, match by department if specified, otherwise all teachers
            if (s.department && staff?.department) {
              return String(s.department).toLowerCase() === String(staff.department).toLowerCase();
            }
            return !s.department;
          }
          return ids.includes(u.id) || (staff?.id && ids.includes(staff.id));
        });

      const subs = await dbQueryAll<any>(
        `SELECT * FROM teacher_progression_submissions WHERE school_id = ? AND teacher_user_id = ? ORDER BY updated_at DESC`,
        [sid, u.id]
      );
      res.json({ sheets: assigned, submissions: subs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/progression-sheets/monitoring', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        return res.status(403).json({ error: 'Only academic leadership can access progression monitoring.' });
      }
      const sid = req.auth!.schoolId;
      const [sheets, submissions] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM teacher_progression_sheets WHERE school_id = ? ORDER BY updated_at DESC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM teacher_progression_submissions WHERE school_id = ? ORDER BY updated_at DESC`, [sid]),
      ]);

      const byStatus = { assigned: 0, downloaded: 0, submitted: 0, approved: 0, returned: 0, late: 0 };
      const byDepartment: Record<string, { total: number; submitted: number; approved: number; late: number }> = {};
      const sheetMap = new Map<string, any>();
      for (const s of sheets) sheetMap.set(s.id, s);

      for (const sub of submissions) {
        const st = String(sub.status || 'assigned');
        if (st === 'submitted') byStatus.submitted += 1;
        else if (st === 'approved') byStatus.approved += 1;
        else if (st === 'returned') byStatus.returned += 1;
        else byStatus.assigned += 1;
        if (sub.downloaded_at) byStatus.downloaded += 1;
        if (sub.is_late) byStatus.late += 1;

        const dept = String(sheetMap.get(sub.sheet_id)?.department || 'General');
        if (!byDepartment[dept]) byDepartment[dept] = { total: 0, submitted: 0, approved: 0, late: 0 };
        byDepartment[dept].total += 1;
        if (st === 'submitted' || st === 'approved') byDepartment[dept].submitted += 1;
        if (st === 'approved') byDepartment[dept].approved += 1;
        if (sub.is_late) byDepartment[dept].late += 1;
      }

      res.json({
        totalSheets: sheets.length,
        publishedSheets: sheets.filter((s) => s.status === 'published').length,
        totalSubmissions: submissions.length,
        summary: byStatus,
        byDepartment,
        submissions,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/progression-sheets', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        return res.status(403).json({ error: 'Only Vice Principals, Principals, HODs, or admins can create progression sheets.' });
      }
      const sid = req.auth!.schoolId;
      const b = req.body || {};
      const title = String(b.title || '').trim();
      if (!title) return res.status(400).json({ error: 'Progression sheet title is required.' });

      let fileId: string | null = null;
      let fileName = String(b.fileName || '').trim();
      let mimeType = String(b.mimeType || '').trim();
      let fileSize = 0;

      if (b.base64Content && mimeType) {
        const stored = await storeFileUnified({
          schoolId: sid,
          originalName: fileName || `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
          mimeType,
          base64Content: b.base64Content,
          bucket: 'school-documents',
          entityType: 'progression_sheet',
          accessLevel: 'private',
          ownerUserId: req.auth!.user.id,
        });
        fileId = stored.id;
        fileName = stored.originalFilename;
        mimeType = stored.mimeType;
        fileSize = stored.fileSize;
      }

      const id = `prog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const status = b.publishNow ? 'published' : 'draft';
      const assignedIds = Array.isArray(b.assignedTeacherIds) ? b.assignedTeacherIds.filter(Boolean) : [];
      const templateRows = Array.isArray(b.templateRows) ? b.templateRows : [];

      await dbExecute(
        `INSERT INTO teacher_progression_sheets (
           id, school_id, title, description, academic_year_id, academic_year_label, term_id, term_label,
           department, class_section_id, class_label, subject_id, subject_name, assigned_teacher_ids_json,
           source_mode, template_rows_json, file_id, file_name, mime_type, file_size, due_date, status,
           created_by_user_id, created_by_name, published_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          sid,
          title,
          String(b.description || ''),
          String(b.academicYearId || ''),
          String(b.academicYearLabel || ''),
          String(b.termId || ''),
          String(b.termLabel || ''),
          String(b.department || ''),
          String(b.classSectionId || ''),
          String(b.classLabel || ''),
          String(b.subjectId || ''),
          String(b.subjectName || ''),
          JSON.stringify(assignedIds),
          fileId ? 'upload' : 'template',
          JSON.stringify(templateRows),
          fileId,
          fileName,
          mimeType,
          fileSize,
          String(b.dueDate || ''),
          status,
          req.auth!.user.id,
          req.auth!.user.displayName || req.auth!.user.email,
          status === 'published' ? now : null,
          now,
          now,
        ]
      );

      if (status === 'published') {
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, ?, 'teacher', ?, ?, 'progression', 0, ?)`,
          [
            `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            sid,
            `New Progression Sheet: ${title}`,
            `Published for ${b.subjectName || b.department || 'teaching staff'}${b.dueDate ? ` — due ${b.dueDate}` : ''}.`,
            now,
          ]
        ).catch(() => {});
      }

      await writeAuditLog({
        schoolId: sid,
        action: 'PROGRESSION_SHEET_CREATED',
        entityType: 'teacher_progression_sheet',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created progression sheet "${title}" (${status}).`,
      }).catch(() => {});

      res.status(201).json({ id, status, fileId });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/progression-sheets/:id', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        return res.status(403).json({ error: 'Not authorized to update progression sheets.' });
      }
      const sid = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(
        `SELECT * FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`,
        [req.params.id, sid]
      );
      if (!existing) return res.status(404).json({ error: 'Progression sheet not found.' });

      const b = req.body || {};
      const now = new Date().toISOString();
      const nextStatus = ['draft', 'published', 'archived'].includes(b.status) ? b.status : existing.status;

      await dbExecute(
        `UPDATE teacher_progression_sheets
         SET title = ?, description = ?, department = ?, class_label = ?, subject_name = ?,
             due_date = ?, status = ?, assigned_teacher_ids_json = ?, template_rows_json = ?,
             published_at = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          b.title !== undefined ? String(b.title).trim() : existing.title,
          b.description !== undefined ? String(b.description) : existing.description,
          b.department !== undefined ? String(b.department) : existing.department,
          b.classLabel !== undefined ? String(b.classLabel) : existing.class_label,
          b.subjectName !== undefined ? String(b.subjectName) : existing.subject_name,
          b.dueDate !== undefined ? String(b.dueDate) : existing.due_date,
          nextStatus,
          Array.isArray(b.assignedTeacherIds) ? JSON.stringify(b.assignedTeacherIds) : existing.assigned_teacher_ids_json,
          Array.isArray(b.templateRows) ? JSON.stringify(b.templateRows) : existing.template_rows_json,
          nextStatus === 'published' && !existing.published_at ? now : existing.published_at,
          now,
          existing.id,
          sid,
        ]
      );

      res.json({ ok: true, id: existing.id, status: nextStatus });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/progression-sheets/:id', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        return res.status(403).json({ error: 'Not authorized to delete progression sheets.' });
      }
      const sid = req.auth!.schoolId;
      await dbExecute(`DELETE FROM teacher_progression_submissions WHERE sheet_id = ? AND school_id = ?`, [req.params.id, sid]);
      await dbExecute(`DELETE FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/progression-sheets/:id/download', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const sheet = await dbQueryOne<any>(
        `SELECT * FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`,
        [req.params.id, sid]
      );
      if (!sheet) return res.status(404).json({ error: 'Progression sheet not found.' });

      const now = new Date().toISOString();
      // Record download receipt for teacher tracking (non-fatal)
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        const subId = `psub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        await dbExecute(
          `INSERT INTO teacher_progression_submissions (
             id, school_id, sheet_id, teacher_user_id, teacher_name, subject_id, subject_name, class_label,
             downloaded_at, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'downloaded', ?, ?)
           ON CONFLICT (school_id, sheet_id, teacher_user_id, subject_id)
           DO UPDATE SET downloaded_at = COALESCE(teacher_progression_submissions.downloaded_at, excluded.downloaded_at), updated_at = excluded.updated_at`,
          [
            subId,
            sid,
            sheet.id,
            req.auth!.user.id,
            req.auth!.user.displayName || req.auth!.user.email,
            sheet.subject_id || '',
            sheet.subject_name || '',
            sheet.class_label || '',
            now,
            now,
            now,
          ]
        ).catch(() => {});
      }

      if (sheet.file_id) {
        const access = await getSignedOrLocalAccess(sheet.file_id, sid);
        return res.redirect(access.url);
      }

      // Generate printable PDF from structured editable template rows
      const school = await dbQueryOne<any>(`SELECT name FROM schools WHERE id = ?`, [sid]);
      const rows = safeJsonParse<any[]>(sheet.template_rows_json, []);
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => {
        const buf = Buffer.concat(chunks);
        const inline = req.query.inline === '1';
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader(
          'Content-Disposition',
          `${inline ? 'inline' : 'attachment'}; filename="Progression-${sheet.id}.pdf"`
        );
        res.setHeader('Content-Length', String(buf.length));
        res.end(buf);
      });
      doc.on('error', next);

      doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f2744').text(String(school?.name || 'School').toUpperCase(), { align: 'center' });
      doc.font('Helvetica-Bold').fontSize(12).fillColor('#1e293b').text('TEACHER PROGRESSION SHEET', { align: 'center' });
      doc.moveDown(0.5);
      doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
      doc.text(`Title: ${sheet.title}`);
      doc.text(`Department: ${sheet.department || '—'}   |   Class: ${sheet.class_label || '—'}   |   Subject: ${sheet.subject_name || '—'}`);
      doc.text(`Academic Year: ${sheet.academic_year_label || '—'}   |   Term: ${sheet.term_label || '—'}   |   Due: ${sheet.due_date || '—'}`);
      doc.moveDown(0.8);

      if (!rows.length) {
        doc.font('Helvetica-Oblique').text(sheet.description || 'Complete teaching progress units in your Teacher Portal.');
      } else {
        rows.forEach((r, idx) => {
          doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f2744').text(`${idx + 1}. ${r.topic || r.unit || 'Unit'}`);
          doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(
            `Expected Content: ${r.expectedContent || '—'}   |   Planned: ${r.plannedDate || '—'}   |   Lessons: ${r.plannedLessons || '—'}`
          );
          doc.moveDown(0.35);
        });
      }
      doc.end();
    } catch (err) {
      next(err);
    }
  });

  router.post('/progression-sheets/:id/submit', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const sheet = await dbQueryOne<any>(
        `SELECT * FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`,
        [req.params.id, sid]
      );
      if (!sheet) return res.status(404).json({ error: 'Progression sheet not found.' });

      const b = req.body || {};
      const subjectId = String(b.subjectId || sheet.subject_id || '').trim();
      const subjectName = String(b.subjectName || sheet.subject_name || '').trim();
      const now = new Date().toISOString();
      const isLate = sheet.due_date && now.slice(0, 10) > String(sheet.due_date).slice(0, 10) ? 1 : 0;

      let attachmentFileId: string | null = null;
      let attachmentFileName = '';
      if (b.base64Content && b.mimeType) {
        const stored = await storeFileUnified({
          schoolId: sid,
          originalName: String(b.fileName || `progression_submission_${Date.now()}.pdf`),
          mimeType: String(b.mimeType),
          base64Content: String(b.base64Content),
          bucket: 'school-documents',
          entityType: 'progression_submission',
          accessLevel: 'private',
          ownerUserId: u.id,
        });
        attachmentFileId = stored.id;
        attachmentFileName = stored.originalFilename;
      }

      const staff = await dbQueryOne<any>(
        `SELECT id FROM staff WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
        [sid, u.id, u.email || '']
      );

      const id = `psub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO teacher_progression_submissions (
           id, school_id, sheet_id, teacher_user_id, teacher_staff_id, teacher_name,
           subject_id, subject_name, class_label, lessons_completed, lessons_pending,
           actual_dates_notes, challenges, remarks, rows_progress_json, teacher_signature_name,
           attachment_file_id, attachment_file_name, status, submitted_at, is_late, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?)
         ON CONFLICT (school_id, sheet_id, teacher_user_id, subject_id)
         DO UPDATE SET
           lessons_completed = excluded.lessons_completed,
           lessons_pending = excluded.lessons_pending,
           actual_dates_notes = excluded.actual_dates_notes,
           challenges = excluded.challenges,
           remarks = excluded.remarks,
           rows_progress_json = excluded.rows_progress_json,
           teacher_signature_name = excluded.teacher_signature_name,
           attachment_file_id = COALESCE(excluded.attachment_file_id, teacher_progression_submissions.attachment_file_id),
           attachment_file_name = CASE WHEN excluded.attachment_file_name != '' THEN excluded.attachment_file_name ELSE teacher_progression_submissions.attachment_file_name END,
           status = 'submitted',
           submitted_at = excluded.submitted_at,
           is_late = excluded.is_late,
           updated_at = excluded.updated_at`,
        [
          id,
          sid,
          sheet.id,
          u.id,
          staff?.id || '',
          u.displayName || u.email,
          subjectId,
          subjectName,
          String(b.classLabel || sheet.class_label || ''),
          Number(b.lessonsCompleted || 0),
          Number(b.lessonsPending || 0),
          String(b.actualDatesNotes || ''),
          String(b.challenges || ''),
          String(b.remarks || ''),
          JSON.stringify(Array.isArray(b.rowsProgress) ? b.rowsProgress : []),
          String(b.teacherSignatureName || u.displayName || ''),
          attachmentFileId,
          attachmentFileName,
          now,
          isLate,
          now,
          now,
        ]
      );

      res.status(201).json({ ok: true, isLate: Boolean(isLate), status: 'submitted' });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/progression-sheets/submissions/:id/review', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, PROG_MANAGERS)) {
        return res.status(403).json({ error: 'Only academic leadership can review progression submissions.' });
      }
      const sid = req.auth!.schoolId;
      const { status, comment } = req.body || {};
      if (!['approved', 'returned'].includes(status)) {
        return res.status(400).json({ error: 'Review status must be approved or returned.' });
      }
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE teacher_progression_submissions
         SET status = ?, reviewer_user_id = ?, reviewer_name = ?, reviewer_comment = ?, reviewed_at = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [status, req.auth!.user.id, req.auth!.user.displayName || req.auth!.user.email, String(comment || ''), now, now, req.params.id, sid]
      );
      res.json({ ok: true, status });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 2. CERTIFICATES & ATTESTATIONS (Draft → Preview → Edit → Approve → Issue → Revoke → Reissue)
  // ============================================================================
  router.get('/certificates/list', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      if (u.role === 'student' || u.dutyPostCode === 'student') {
        const rows = await dbQueryAll<any>(
          `SELECT * FROM certificates WHERE school_id = ? AND student_id = ? AND status IN ('issued', 'revoked') ORDER BY issued_at DESC, issue_date DESC`,
          [sid, u.linkedStudentId || '__none__']
        );
        return res.json({ certificates: rows });
      }
      if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        const rows = await dbQueryAll<any>(
          `SELECT c.* FROM certificates c
           JOIN student_guardians sg ON sg.student_id = c.student_id
           JOIN guardians g ON g.id = sg.guardian_id
           WHERE c.school_id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?))
             AND c.status IN ('issued', 'revoked')
           ORDER BY c.issued_at DESC, c.issue_date DESC`,
          [sid, u.id, u.email || '']
        );
        return res.json({ certificates: rows });
      }
      const rows = await dbQueryAll<any>(
        `SELECT * FROM certificates WHERE school_id = ? ORDER BY COALESCE(updated_at, created_at, issue_date) DESC`,
        [sid]
      );
      res.json({ certificates: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/certificates/draft', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const b = req.body || {};
      const studentId = String(b.studentId || '').trim();
      const certificateType = String(b.certificateType || 'enrollment').trim();
      if (!studentId) return res.status(400).json({ error: 'Student is required.' });
      const stu = await dbQueryOne<any>(
        `SELECT id, first_name, last_name, admission_number FROM students WHERE id = ? AND school_id = ?`,
        [studentId, sid]
      );
      if (!stu) return res.status(404).json({ error: 'Student not found.' });

      const now = new Date().toISOString();
      const id = `cert_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const certNum = `CERT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const verificationCode = `VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      await dbExecute(
        `INSERT INTO certificates (
           id, school_id, certificate_number, verification_code, student_id, student_name, certificate_type,
           template_key, body_text, academic_year, signatory_name, signatory_title, signatory_signature_url,
           school_stamp_url, issue_date, expires_at, issued_by, status, remarks, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
        [
          id,
          sid,
          certNum,
          verificationCode,
          stu.id,
          `${stu.first_name} ${stu.last_name}`.trim(),
          certificateType,
          String(b.templateKey || 'attestation_standard'),
          String(b.bodyText || ''),
          String(b.academicYear || ''),
          String(b.signatoryName || ''),
          String(b.signatoryTitle || 'Principal / Vice Principal'),
          String(b.signatorySignatureUrl || ''),
          String(b.schoolStampUrl || ''),
          String(b.issueDate || now.slice(0, 10)),
          b.expiresAt ? String(b.expiresAt) : null,
          req.auth!.user.displayName || req.auth!.user.email,
          String(b.remarks || ''),
          now,
          now,
        ]
      );

      res.status(201).json({ id, certificateNumber: certNum, verificationCode, status: 'draft' });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/certificates/:id', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM certificates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Certificate not found.' });
      if (existing.status === 'issued' || existing.status === 'revoked') {
        return res.status(409).json({ error: 'Issued or revoked certificates cannot be edited. Use Reissue instead.' });
      }
      const b = req.body || {};
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE certificates
         SET certificate_type = ?, body_text = ?, academic_year = ?, signatory_name = ?, signatory_title = ?,
             signatory_signature_url = ?, school_stamp_url = ?, issue_date = ?, expires_at = ?, remarks = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          b.certificateType ?? existing.certificate_type,
          b.bodyText ?? existing.body_text ?? '',
          b.academicYear ?? existing.academic_year ?? '',
          b.signatoryName ?? existing.signatory_name ?? '',
          b.signatoryTitle ?? existing.signatory_title ?? '',
          b.signatorySignatureUrl ?? existing.signatory_signature_url ?? '',
          b.schoolStampUrl ?? existing.school_stamp_url ?? '',
          b.issueDate ?? existing.issue_date,
          b.expiresAt !== undefined ? b.expiresAt : existing.expires_at,
          b.remarks ?? existing.remarks ?? '',
          now,
          existing.id,
          sid,
        ]
      );
      res.json({ ok: true, id: existing.id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/certificates/:id/approve', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, CERT_APPROVERS)) {
        return res.status(403).json({ error: 'Only Principal, Vice Principal, Proprietor, or Super Admin can approve certificates.' });
      }
      const sid = req.auth!.schoolId;
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE certificates SET status = 'approved', approved_by = ?, approved_at = ?, authorized_by = ?, updated_at = ?
         WHERE id = ? AND school_id = ? AND status IN ('draft', 'pending_approval')`,
        [req.auth!.user.displayName || req.auth!.user.email, now, req.auth!.user.displayName || req.auth!.user.email, now, req.params.id, sid]
      );
      res.json({ ok: true, status: 'approved' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/certificates/:id/issue', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, CERT_APPROVERS)) {
        return res.status(403).json({ error: 'Only authorized leadership can officially issue certificates.' });
      }
      const sid = req.auth!.schoolId;
      const cert = await dbQueryOne<any>(`SELECT * FROM certificates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!cert) return res.status(404).json({ error: 'Certificate not found.' });
      if (cert.status === 'revoked') return res.status(409).json({ error: 'Cannot issue a revoked certificate.' });

      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE certificates SET status = 'issued', issued_at = ?, issue_date = ?, authorized_by = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [now, now.slice(0, 10), req.auth!.user.displayName || req.auth!.user.email, now, cert.id, sid]
      );
      await writeAuditLog({
        schoolId: sid,
        action: 'CERTIFICATE_ISSUED',
        entityType: 'certificate',
        entityId: cert.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Issued certificate ${cert.certificate_number} for ${cert.student_name}.`,
      }).catch(() => {});
      res.json({ ok: true, status: 'issued' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/certificates/:id/revoke', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, CERT_APPROVERS)) {
        return res.status(403).json({ error: 'Only authorized leadership can revoke certificates.' });
      }
      const reason = String(req.body?.reason || '').trim();
      if (!reason) return res.status(400).json({ error: 'A revocation reason is required.' });
      const sid = req.auth!.schoolId;
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE certificates SET status = 'revoked', revoked_by = ?, revoked_at = ?, revoke_reason = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [req.auth!.user.displayName || req.auth!.user.email, now, reason, now, req.params.id, sid]
      );
      await writeAuditLog({
        schoolId: sid,
        action: 'CERTIFICATE_REVOKED',
        entityType: 'certificate',
        entityId: req.params.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Revoked certificate: ${reason}`,
      }).catch(() => {});
      res.json({ ok: true, status: 'revoked' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/certificates/:id/reissue', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const old = await dbQueryOne<any>(`SELECT * FROM certificates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!old) return res.status(404).json({ error: 'Certificate not found.' });
      const now = new Date().toISOString();
      const id = `cert_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const certNum = `CERT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const verificationCode = `VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      await dbExecute(
        `INSERT INTO certificates (
           id, school_id, certificate_number, verification_code, student_id, student_name, certificate_type,
           template_key, body_text, academic_year, signatory_name, signatory_title, signatory_signature_url,
           school_stamp_url, issue_date, expires_at, issued_by, status, remarks, reissued_from_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
        [
          id,
          sid,
          certNum,
          verificationCode,
          old.student_id,
          old.student_name,
          old.certificate_type,
          old.template_key || 'attestation_standard',
          old.body_text || '',
          old.academic_year || '',
          old.signatory_name || '',
          old.signatory_title || '',
          old.signatory_signature_url || '',
          old.school_stamp_url || '',
          now.slice(0, 10),
          old.expires_at || null,
          req.auth!.user.displayName || req.auth!.user.email,
          `Reissued from ${old.certificate_number}`,
          old.id,
          now,
          now,
        ]
      );
      res.status(201).json({ id, certificateNumber: certNum, verificationCode, status: 'draft', reissuedFromId: old.id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/certificates/:id/pdf', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const cert = await dbQueryOne<any>(`SELECT * FROM certificates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!cert) return res.status(404).json({ error: 'Certificate not found.' });

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        if (cert.student_id !== u.linkedStudentId || !['issued', 'revoked'].includes(cert.status)) {
          return res.status(403).json({ error: 'You are not authorized to download this certificate.' });
        }
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        const linked = await dbQueryOne<any>(
          `SELECT s.id FROM students s JOIN student_guardians sg ON sg.student_id = s.id JOIN guardians g ON g.id = sg.guardian_id
           WHERE s.school_id = ? AND s.id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?)) LIMIT 1`,
          [sid, cert.student_id, u.id, u.email || '']
        );
        if (!linked || !['issued', 'revoked'].includes(cert.status)) {
          return res.status(403).json({ error: 'You are not authorized to download this certificate.' });
        }
      }

      const [school, student] = await Promise.all([
        dbQueryOne<any>(`SELECT name, motto, payload_json FROM schools WHERE id = ?`, [sid]),
        dbQueryOne<any>(
          `SELECT s.admission_number, cl.name as level_name, cs.name as section_name
           FROM students s
           LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
           LEFT JOIN class_sections cs ON cs.id = s.current_section_id
           WHERE s.id = ? AND s.school_id = ?`,
          [cert.student_id, sid]
        ),
      ]);
      const payload = safeJsonParse<any>(school?.payload_json, {});
      const pdfBuf = await generateCertificatePdf({
        certificateNumber: cert.certificate_number,
        verificationCode: cert.verification_code || cert.certificate_number,
        verifyBaseUrl: getBaseUrl(req),
        schoolName: String(school?.name || 'School'),
        schoolMotto: String(school?.motto || ''),
        schoolAddress: payload?.address?.city ? [payload.address.street, payload.address.city, payload.address.country].filter(Boolean).join(', ') : '',
        schoolLogoUrl: payload?.logoUrl || null,
        schoolStampUrl: cert.school_stamp_url || payload?.schoolSealUrl || null,
        studentName: cert.student_name,
        admissionNumber: student?.admission_number || '',
        classLabel: [student?.level_name, student?.section_name].filter(Boolean).join(' '),
        academicYear: cert.academic_year || '',
        certificateType: cert.certificate_type,
        bodyText: cert.body_text || '',
        remarks: cert.remarks || '',
        issueDate: cert.issue_date,
        expiresAt: cert.expires_at || null,
        status: cert.status,
        revokeReason: cert.revoke_reason || null,
        signatoryName: cert.signatory_name || cert.authorized_by || '',
        signatoryTitle: cert.signatory_title || 'Principal / Vice Principal',
        signatorySignatureUrl: cert.signatory_signature_url || null,
      });

      const inline = req.query.inline === '1';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${cert.certificate_number}.pdf"`);
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 3. REPORT-CARD RANKINGS & AUTOMATIC HONOUR ROLL CERTIFICATES
  // ============================================================================
  router.post('/honour-rolls/compute', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, CERT_APPROVERS)) {
        return res.status(403).json({ error: 'Only Principal, Vice Principal, Proprietor, or Super Admin can compute honour rolls.' });
      }
      const sid = req.auth!.schoolId;
      const b = req.body || {};
      const rankingPolicy: RankingPolicy = b.rankingPolicy === 'dense_112' ? 'dense_112' : 'competition_113';
      const termId = String(b.termId || '').trim();
      const academicYearId = String(b.academicYearId || '').trim();

      const args: any[] = [sid];
      const filters: string[] = ['sr.school_id = ?'];
      if (termId) {
        filters.push('sr.term_id = ?');
        args.push(termId);
      }

      const rawRows = await dbQueryAll<any>(
        `SELECT sr.student_id, sr.subject_id, sr.total_score, sr.is_approved,
                s.first_name, s.last_name, s.admission_number,
                COALESCE(cl.education_level_code, s.education_level_code, 'secondary') as education_level_code,
                COALESCE(s.current_section_id, '') as class_section_id,
                COALESCE(cl.name, '') as level_name,
                COALESCE(cs.name, '') as section_name,
                COALESCE(NULLIF(s.trade_specialization, ''), cs.trade_specialization, '') as trade_specialization,
                COALESCE(s.result_status, 'active') as result_status,
                COALESCE(sub.name, sr.subject_id) as subject_name,
                COALESCE(sub.coefficient, 1) as coefficient
         FROM student_results sr
         JOIN students s ON s.id = sr.student_id
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = s.current_section_id
         LEFT JOIN subjects sub ON sub.id = sr.subject_id
         WHERE ${filters.join(' AND ')}`,
        args
      );

      if (!rawRows.length) {
        return res.json({
          message: 'No approved student results found to rank.',
          studentCount: 0,
          honourAwardsCreated: 0,
          divisions: { nursery: 0, primary: 0, secondary: 0 },
        });
      }

      const scaleMax = Number(b.scaleMax || 20);
      const computed = computeAcademicRankingsAndHonours(
        rawRows.map((r) => ({
          studentId: r.student_id,
          studentName: `${r.first_name || ''} ${r.last_name || ''}`.trim() || r.student_id,
          admissionNumber: r.admission_number || '',
          educationLevelCode: (['nursery', 'primary', 'secondary'].includes(String(r.education_level_code).toLowerCase())
            ? String(r.education_level_code).toLowerCase()
            : 'secondary') as EducationDivision,
          classSectionId: r.class_section_id || r.level_name || 'unassigned',
          classLabel: [r.level_name, r.section_name].filter(Boolean).join(' ') || 'Class',
          tradeSpecialization: r.trade_specialization || '',
          resultStatus: r.result_status || 'active',
          subjectId: r.subject_id,
          subjectName: r.subject_name,
          score: r.total_score !== null && r.total_score !== undefined ? Number(r.total_score) : null,
          maxMark: scaleMax,
          coefficient: Number(r.coefficient || 1),
          isApproved: b.includeUnapproved ? true : Boolean(r.is_approved ?? 1),
        })),
        { scaleMax, rankingPolicy }
      );

      const now = new Date().toISOString();
      let created = 0;
      const divisions = { nursery: 0, primary: 0, secondary: 0 };

      for (const s of computed.studentSummaries) {
        divisions[s.educationLevelCode] += 1;
        await dbExecute(
          `UPDATE report_cards
           SET division_rank = ?, division_size = ?, trade_rank = ?, trade_size = ?, education_level_code = ?, ranking_policy = ?
           WHERE school_id = ? AND student_id = ?`,
          [s.divisionRank, s.divisionSize, s.tradeRank, s.tradeSize, s.educationLevelCode, rankingPolicy, sid, s.studentId]
        ).catch(() => {});
      }

      for (const award of computed.honourAwardsToIssue) {
        const existing = await dbQueryOne<any>(
          `SELECT id FROM honour_roll_awards
           WHERE school_id = ? AND student_id = ? AND award_tier = ? AND term_id = ? AND academic_year_id = ? LIMIT 1`,
          [sid, award.studentId, award.awardTier, termId, academicYearId]
        );
        if (existing) continue;

        const id = `hnr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const certNum = `HNR-${award.educationLevelCode.slice(0, 3).toUpperCase()}-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const verCode = `HVF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        await dbExecute(
          `INSERT INTO honour_roll_awards (
             id, school_id, student_id, student_name, admission_number, academic_year_id, academic_year_label,
             term_id, term_label, education_level_code, class_section_id, class_label, trade_specialization,
             award_tier, award_title, class_rank, class_size, division_rank, division_size, average_score, scale_max,
             ranking_policy, certificate_number, verification_code, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
          [
            id,
            sid,
            award.studentId,
            award.studentName,
            award.admissionNumber,
            academicYearId,
            String(b.academicYearLabel || ''),
            termId,
            String(b.termLabel || ''),
            award.educationLevelCode,
            award.classSectionId,
            award.classLabel,
            award.tradeSpecialization,
            award.awardTier,
            award.awardTitle,
            award.classRank,
            award.classSize,
            award.divisionRank,
            award.divisionSize,
            award.averageScore,
            award.scaleMax,
            rankingPolicy,
            certNum,
            verCode,
            now,
            now,
          ]
        );
        created += 1;
      }

      res.json({
        studentCount: computed.studentSummaries.length,
        honourAwardsCreated: created,
        divisions,
        rankingPolicy,
        summaries: computed.studentSummaries,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/honour-rolls', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      if (u.role === 'student' || u.dutyPostCode === 'student') {
        const rows = await dbQueryAll<any>(
          `SELECT * FROM honour_roll_awards WHERE school_id = ? AND student_id = ? AND status = 'issued' ORDER BY average_score DESC`,
          [sid, u.linkedStudentId || '__none__']
        );
        return res.json({ awards: rows });
      }
      if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        const rows = await dbQueryAll<any>(
          `SELECT h.* FROM honour_roll_awards h
           JOIN student_guardians sg ON sg.student_id = h.student_id
           JOIN guardians g ON g.id = sg.guardian_id
           WHERE h.school_id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?)) AND h.status = 'issued'
           ORDER BY h.average_score DESC`,
          [sid, u.id, u.email || '']
        );
        return res.json({ awards: rows });
      }
      const div = String(req.query.division || '').toLowerCase();
      const args: any[] = [sid];
      const extra = ['nursery', 'primary', 'secondary'].includes(div) ? (args.push(div), 'AND education_level_code = ?') : '';
      const rows = await dbQueryAll<any>(
        `SELECT * FROM honour_roll_awards WHERE school_id = ? ${extra} ORDER BY education_level_code ASC, average_score DESC`,
        args
      );
      res.json({ awards: rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/honour-rolls/:id/status', async (req, res, next) => {
    try {
      if (!isRoleIn(req.auth!, CERT_APPROVERS)) {
        return res.status(403).json({ error: 'Only authorized leadership can update honour roll status.' });
      }
      const { status, reason, signatoryName, signatoryTitle } = req.body || {};
      if (!['approved', 'issued', 'revoked'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status. Use approved, issued, or revoked.' });
      }
      const sid = req.auth!.schoolId;
      const now = new Date().toISOString();
      const actor = req.auth!.user.displayName || req.auth!.user.email;
      await dbExecute(
        `UPDATE honour_roll_awards
         SET status = ?,
             approved_by = CASE WHEN ? = 'approved' THEN ? ELSE approved_by END,
             approved_at = CASE WHEN ? = 'approved' THEN ? ELSE approved_at END,
             issued_at = CASE WHEN ? = 'issued' THEN ? ELSE issued_at END,
             revoked_by = CASE WHEN ? = 'revoked' THEN ? ELSE revoked_by END,
             revoked_at = CASE WHEN ? = 'revoked' THEN ? ELSE revoked_at END,
             revoke_reason = CASE WHEN ? = 'revoked' THEN ? ELSE revoke_reason END,
             signatory_name = COALESCE(NULLIF(?, ''), signatory_name),
             signatory_title = COALESCE(NULLIF(?, ''), signatory_title),
             updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          status,
          status,
          actor,
          status,
          now,
          status,
          now,
          status,
          actor,
          status,
          now,
          status,
          String(reason || ''),
          String(signatoryName || ''),
          String(signatoryTitle || ''),
          now,
          req.params.id,
          sid,
        ]
      );
      res.json({ ok: true, status });
    } catch (err) {
      next(err);
    }
  });

  router.get('/honour-rolls/:id/pdf', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const award = await dbQueryOne<any>(`SELECT * FROM honour_roll_awards WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!award) return res.status(404).json({ error: 'Honour roll award not found.' });

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        if (award.student_id !== u.linkedStudentId || award.status !== 'issued') {
          return res.status(403).json({ error: 'Not authorized to download this honour roll certificate.' });
        }
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        const linked = await dbQueryOne<any>(
          `SELECT s.id FROM students s JOIN student_guardians sg ON sg.student_id = s.id JOIN guardians g ON g.id = sg.guardian_id
           WHERE s.school_id = ? AND s.id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?)) LIMIT 1`,
          [sid, award.student_id, u.id, u.email || '']
        );
        if (!linked || award.status !== 'issued') {
          return res.status(403).json({ error: 'Not authorized to download this honour roll certificate.' });
        }
      }

      const school = await dbQueryOne<any>(`SELECT name, motto, payload_json FROM schools WHERE id = ?`, [sid]);
      const payload = safeJsonParse<any>(school?.payload_json, {});
      const pdfBuf = await generateHonourRollPdf({
        certificateNumber: award.certificate_number,
        verificationCode: award.verification_code,
        verifyBaseUrl: getBaseUrl(req),
        schoolName: String(school?.name || 'School'),
        schoolMotto: String(school?.motto || ''),
        schoolLogoUrl: payload?.logoUrl || null,
        schoolStampUrl: award.school_stamp_url || payload?.schoolSealUrl || null,
        studentName: award.student_name,
        admissionNumber: award.admission_number || '',
        educationLevelCode: award.education_level_code as EducationDivision,
        classLabel: award.class_label || '',
        tradeSpecialization: award.trade_specialization || '',
        academicYearLabel: award.academic_year_label || '',
        termLabel: award.term_label || '',
        awardTier: award.award_tier as HonourAwardTier,
        awardTitle: award.award_title,
        classRank: award.class_rank,
        classSize: award.class_size,
        divisionRank: award.division_rank,
        divisionSize: award.division_size,
        averageScore: Number(award.average_score || 0),
        scaleMax: Number(award.scale_max || 20),
        status: award.status,
        revokeReason: award.revoke_reason || null,
        issueDate: award.issued_at ? String(award.issued_at).slice(0, 10) : new Date().toISOString().slice(0, 10),
        signatoryName: award.signatory_name || award.approved_by || '',
        signatoryTitle: award.signatory_title || 'Principal / Proprietor',
        signatorySignatureUrl: award.signatory_signature_url || null,
      });

      const inline = req.query.inline === '1';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${award.certificate_number}.pdf"`);
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
