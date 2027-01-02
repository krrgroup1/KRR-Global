import { Router } from 'express';
import crypto from 'crypto';
import {
  dbQueryAll,
  dbQueryOne,
  dbExecute,
  runInTransaction,
  getActiveEngine,
  getDatabaseDiagnostics,
  getTableCounts,
} from './db.ts';
import { writeAuditLog } from './security.ts';
import {
  storeFileUnified,
  getSignedOrLocalAccess,
  deleteFileUnified,
} from './services/storageRouter.ts';
import {
  getSupabaseCredentials,
  uploadToSupabaseBucket,
} from './services/supabaseStorage.ts';
import { requireAuth, requirePasswordChanged, requirePerm, requireModule } from './routes.ts';

export function buildOperationsRouter(): Router {
  const router = Router();
  router.use(requireAuth, requirePasswordChanged);

  // ============================================================================
  // DISCIPLINE MASTER CONFIDENTIAL PORTAL
  // ============================================================================
  router.get('/discipline', requireModule('discipline'), requirePerm('discipline', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      const isConfidentialAuthorized =
        ['super_admin', 'principal', 'vice_principal', 'discipline_master', 'student_welfare_officer'].includes(u.dutyPostCode) ||
        u.role === 'super_admin';
      const rows = await dbQueryAll<any>(
        'SELECT * FROM disciplinary_cases WHERE school_id = ? ORDER BY created_at DESC',
        [req.auth!.schoolId]
      );

      res.json({
        cases: rows.map((c) => ({
          ...c,
          investigation_notes: isConfidentialAuthorized
            ? c.investigation_notes
            : '[Confidential - Restricted to Discipline & Executive Authority]',
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/discipline', requireModule('discipline'), requirePerm('discipline', 'create'), async (req, res, next) => {
    try {
      const { studentId, incidentDate, category, severity, description, investigationNotes, sanction, suspensionRecommended, parentNotified } =
        req.body || {};
      if (!studentId || !category || !description) {
        return res.status(400).json({ error: 'Student, category, and incident description are required.' });
      }
      const stu = await dbQueryOne<any>('SELECT first_name, last_name FROM students WHERE id = ? AND school_id = ?', [
        studentId,
        req.auth!.schoolId,
      ]);
      if (!stu) return res.status(404).json({ error: 'Student not found.' });

      const id = `disc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const caseNumber = `DSC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      const now = new Date().toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO disciplinary_cases (id, school_id, case_number, student_id, student_name, incident_date, category, severity, description, investigation_notes, sanction, suspension_recommended, parent_notified, confidentiality, status, reported_by, handled_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'restricted', 'open', ?, ?, ?, ?)`,
          [
            id, req.auth!.schoolId, caseNumber, studentId, `${stu.first_name} ${stu.last_name}`,
            incidentDate || now.slice(0, 10), category, severity || 'moderate', description,
            investigationNotes || '', sanction || '', suspensionRecommended ? 1 : 0,
            parentNotified ? 1 : 0, req.auth!.user.displayName, req.auth!.user.displayName, now, now,
          ]
        );

        if (suspensionRecommended) {
          await tx.execute(
            `INSERT INTO approvals (id, school_id, approval_type, entity_id, title, description, requested_by, target_role, status, created_at)
             VALUES (?, ?, 'disciplinary_suspension', ?, ?, ?, ?, 'principal', 'pending', ?)`,
            [
              `apr_${Date.now()}`, req.auth!.schoolId, id,
              `Suspension Recommendation: ${stu.first_name} ${stu.last_name} (${caseNumber})`,
              description, req.auth!.user.displayName, now,
            ]
          );
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'DISCIPLINE_CASE_OPENED',
        entityType: 'disciplinary_case',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Opened disciplinary case ${caseNumber} (${category}, severity=${severity || 'moderate'}).`,
      });

      res.status(201).json({ id, caseNumber });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/discipline/:id', requireModule('discipline'), requirePerm('discipline', 'edit'), async (req, res, next) => {
    try {
      const { investigationNotes, hearingDate, sanction, status, parentNotified } = req.body || {};
      const existing = await dbQueryOne<any>('SELECT * FROM disciplinary_cases WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Case not found.' });

      await dbExecute(
        `UPDATE disciplinary_cases SET investigation_notes = ?, hearing_date = ?, sanction = ?, status = ?, parent_notified = ?, updated_at = ? WHERE id = ?`,
        [
          investigationNotes ?? existing.investigation_notes,
          hearingDate ?? existing.hearing_date,
          sanction ?? existing.sanction,
          status ?? existing.status,
          parentNotified !== undefined ? (parentNotified ? 1 : 0) : existing.parent_notified,
          new Date().toISOString(),
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // SECURITY PORTAL: ROSTERS, VISITORS, PICKUPS, INCIDENTS & PATROLS
  // ============================================================================
  router.get('/security/overview', requirePerm('security', 'view'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [rosters, visitors, pickups, incidents] = await Promise.all([
        dbQueryAll('SELECT * FROM security_rosters WHERE school_id = ? ORDER BY shift_date DESC', [sid]),
        dbQueryAll('SELECT * FROM visitor_logs WHERE school_id = ? ORDER BY check_in_at DESC LIMIT 100', [sid]),
        dbQueryAll('SELECT * FROM pickup_authorizations WHERE school_id = ? ORDER BY departure_time DESC', [sid]),
        dbQueryAll('SELECT * FROM security_incidents WHERE school_id = ? ORDER BY created_at DESC', [sid]),
      ]);
      res.json({ rosters, visitors, pickups, incidents });
    } catch (err) {
      next(err);
    }
  });

  router.post('/security/visitors', requirePerm('security', 'create'), async (req, res, next) => {
    try {
      const { visitorName, idType, idNumberMasked, phone, purpose, hostName, vehiclePlate } = req.body || {};
      if (!visitorName || !purpose || !hostName) {
        return res.status(400).json({ error: 'Visitor name, purpose, and host name are required.' });
      }
      const id = `vis_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const badgeNumber = `VIS-${Math.floor(100 + Math.random() * 899)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO visitor_logs (id, school_id, badge_number, visitor_name, id_type, id_number_masked, phone, purpose, host_name, vehicle_plate, check_in_at, status, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'checked_in', ?)`,
        [
          id, req.auth!.schoolId, badgeNumber, visitorName, idType || 'National ID', idNumberMasked || 'Verified',
          phone || '', purpose, hostName, vehiclePlate || '', now, req.auth!.user.displayName,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'VISITOR_CHECKIN',
        entityType: 'visitor_log',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Checked in visitor ${visitorName} (Badge ${badgeNumber}) to visit ${hostName}.`,
      });

      res.status(201).json({ id, badgeNumber });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/security/visitors/:id/checkout', requirePerm('security', 'edit'), async (req, res, next) => {
    try {
      await dbExecute(`UPDATE visitor_logs SET status = 'checked_out', check_out_at = ? WHERE id = ? AND school_id = ?`, [
        new Date().toISOString(), req.params.id, req.auth!.schoolId,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/security/pickups', requirePerm('security', 'create'), async (req, res, next) => {
    try {
      const { studentId, authorizedPersonName, relationship, departureReason, departureTime } = req.body || {};
      if (!studentId || !authorizedPersonName || !departureReason) {
        return res.status(400).json({ error: 'Student, authorized person, and departure reason are required.' });
      }
      const stu = await dbQueryOne<any>('SELECT first_name, last_name FROM students WHERE id = ? AND school_id = ?', [
        studentId, req.auth!.schoolId,
      ]);
      if (!stu) return res.status(404).json({ error: 'Student not found.' });

      const id = `pk_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO pickup_authorizations (id, school_id, student_id, student_name, authorized_person_name, relationship, id_verified, departure_reason, departure_time, approved_by, gate_verified_by, status)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'released')`,
        [
          id, req.auth!.schoolId, studentId, `${stu.first_name} ${stu.last_name}`, authorizedPersonName,
          relationship || 'Parent/Guardian', departureReason, departureTime || new Date().toISOString().slice(11, 16),
          req.auth!.user.displayName, req.auth!.user.displayName,
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/security/incidents', requirePerm('security', 'create'), async (req, res, next) => {
    try {
      const { incidentType, title, location, severity, details } = req.body || {};
      if (!title || !location || !details) {
        return res.status(400).json({ error: 'Title, location, and details are required.' });
      }
      const id = `sec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO security_incidents (id, school_id, incident_type, title, location, severity, details, reported_by, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
        [id, req.auth!.schoolId, incidentType || 'incident', title, location, severity || 'medium', details, req.auth!.user.displayName, new Date().toISOString()]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/security/rosters', requirePerm('security', 'create'), async (req, res, next) => {
    try {
      const { staffName, postLocation, shiftName, shiftDate, startTime, endTime } = req.body || {};
      if (!staffName || !postLocation || !shiftName) {
        return res.status(400).json({ error: 'Staff name, post location, and shift name are required.' });
      }
      const id = `rost_${Date.now()}`;
      await dbExecute(
        `INSERT INTO security_rosters (id, school_id, staff_name, post_location, shift_name, shift_date, start_time, end_time, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
        [id, req.auth!.schoolId, staffName, postLocation, shiftName, shiftDate || new Date().toISOString().slice(0, 10), startTime || '07:00', endTime || '15:00']
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // LIBRARY, INVENTORY, TRANSPORT
  // ============================================================================
  router.get('/library', requireModule('library'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [books, loans] = await Promise.all([
        dbQueryAll('SELECT * FROM library_books WHERE school_id = ? ORDER BY title ASC', [sid]),
        dbQueryAll('SELECT * FROM library_loans WHERE school_id = ? ORDER BY loan_date DESC', [sid]),
      ]);
      res.json({ books, loans });
    } catch (err) {
      next(err);
    }
  });

  router.post('/library/books', requireModule('library'), requirePerm('library', 'create'), async (req, res, next) => {
    try {
      const { isbn, title, author, category, totalCopies, shelfLocation } = req.body || {};
      if (!title || !author) return res.status(400).json({ error: 'Title and author are required.' });
      const copies = Math.max(1, Number(totalCopies) || 1);
      const id = `bk_${Date.now()}`;
      await dbExecute(
        `INSERT INTO library_books (id, school_id, isbn, title, author, category, total_copies, available_copies, shelf_location)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, req.auth!.schoolId, isbn || 'N/A', title, author, category || 'General', copies, copies, shelfLocation || 'Main Stack']
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/library/loans', requireModule('library'), requirePerm('library', 'create'), async (req, res, next) => {
    try {
      const { bookId, borrowerId, borrowerName, dueDate } = req.body || {};
      if (!bookId || !borrowerName) return res.status(400).json({ error: 'Book and borrower required.' });
      const book = await dbQueryOne<any>('SELECT * FROM library_books WHERE id = ? AND school_id = ?', [
        bookId, req.auth!.schoolId,
      ]);
      if (!book || book.available_copies < 1) {
        return res.status(400).json({ error: 'Book unavailable for checkout.' });
      }
      const id = `ln_${Date.now()}`;
      const today = new Date().toISOString().slice(0, 10);
      await runInTransaction(async (tx) => {
        await tx.execute('UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?', [book.id]);
        await tx.execute(
          `INSERT INTO library_loans (id, school_id, book_id, book_title, borrower_id, borrower_name, borrower_type, loan_date, due_date, fine_amount, status)
           VALUES (?, ?, ?, ?, ?, ?, 'student', ?, ?, 0, 'active')`,
          [id, req.auth!.schoolId, book.id, book.title, borrowerId || 'manual', borrowerName, today, dueDate || today]
        );
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/library/loans/:id/return', requireModule('library'), requirePerm('library', 'edit'), async (req, res, next) => {
    try {
      const loan = await dbQueryOne<any>('SELECT * FROM library_loans WHERE id = ? AND school_id = ?', [
        req.params.id, req.auth!.schoolId,
      ]);
      if (!loan || loan.status === 'returned') return res.status(404).json({ error: 'Active loan not found.' });
      const nowDate = new Date().toISOString().slice(0, 10);
      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE library_loans SET status = 'returned', returned_date = ? WHERE id = ?`, [nowDate, loan.id]);
        await tx.execute(`UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?`, [loan.book_id]);
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory', requireModule('inventory'), requirePerm('inventory', 'view'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [items, purchaseRequests] = await Promise.all([
        dbQueryAll('SELECT * FROM inventory_items WHERE school_id = ? ORDER BY name ASC', [sid]),
        dbQueryAll('SELECT * FROM purchase_requests WHERE school_id = ? ORDER BY created_at DESC', [sid]),
      ]);
      res.json({ items, purchaseRequests });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/items', requireModule('inventory'), requirePerm('inventory', 'create'), async (req, res, next) => {
    try {
      const { itemCode, name, category, quantity, reorderThreshold, unitCost, location } = req.body || {};
      if (!name || !category || !location) return res.status(400).json({ error: 'Name, category, and location required.' });
      const id = `invt_${Date.now()}`;
      await dbExecute(
        `INSERT INTO inventory_items (id, school_id, item_code, name, category, quantity, reorder_threshold, unit_cost, location, condition_status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'good', ?)`,
        [
          id, req.auth!.schoolId, itemCode || `AST-${Math.floor(100 + Math.random() * 899)}`,
          name, category, Number(quantity) || 0, Number(reorderThreshold) || 10, Number(unitCost) || 0, location, new Date().toISOString(),
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/purchase-requests', requireModule('inventory'), requirePerm('inventory', 'create'), async (req, res, next) => {
    try {
      const { itemName, quantity, estimatedCost, department } = req.body || {};
      if (!itemName || !quantity) return res.status(400).json({ error: 'Item name and quantity required.' });
      const id = `pr_${Date.now()}`;
      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO purchase_requests (id, school_id, item_name, quantity, estimated_cost, department, requested_by, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
          [id, req.auth!.schoolId, itemName, Number(quantity), Number(estimatedCost) || 0, department || 'Operations', req.auth!.user.displayName, now]
        );

        await tx.execute(
          `INSERT INTO approvals (id, school_id, approval_type, entity_id, title, description, requested_by, target_role, status, created_at)
           VALUES (?, ?, 'procurement', ?, ?, ?, ?, 'principal', 'pending', ?)`,
          [`apr_${Date.now()}`, req.auth!.schoolId, id, `Purchase Request: ${itemName} (x${quantity})`, `Estimated cost: $${Number(estimatedCost) || 0}`, req.auth!.user.displayName, now]
        );
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/transport', requireModule('transport'), requirePerm('transport', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll<any>('SELECT * FROM transport_routes WHERE school_id = ?', [req.auth!.schoolId]);
      res.json({ routes: rows.map((r) => ({ ...r, stops: JSON.parse(r.stops_json || '[]') })) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/transport', requireModule('transport'), requirePerm('transport', 'create'), async (req, res, next) => {
    try {
      const { routeCode, routeName, vehicleNumber, driverName, driverPhone, capacity, stops } = req.body || {};
      if (!routeCode || !routeName || !vehicleNumber || !driverName) {
        return res.status(400).json({ error: 'Route code, name, vehicle number, and driver name required.' });
      }
      const id = `tr_${Date.now()}`;
      await dbExecute(
        `INSERT INTO transport_routes (id, school_id, route_code, route_name, vehicle_number, driver_name, driver_phone, capacity, assigned_students, stops_json, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'active')`,
        [id, req.auth!.schoolId, routeCode, routeName, vehicleNumber, driverName, driverPhone || '', Number(capacity) || 30, JSON.stringify(stops || [])]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // UNIFIED CLOUD FILES, DOCUMENTS & CERTIFICATES (LIVE CLOUDINARY + SUPABASE ONLY)
  // ============================================================================
  router.get('/files', requirePerm('documents', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT * FROM files WHERE school_id = ? AND retention_status = 'active' ORDER BY created_at DESC LIMIT 200`,
        [req.auth!.schoolId]
      );
      res.json({ files: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/files/upload', requirePerm('documents', 'create'), async (req, res, next) => {
    try {
      const { originalName, mimeType, base64Content, bucket, entityType, entityId, accessLevel } = req.body || {};
      if (!originalName || !mimeType || !base64Content) {
        return res.status(400).json({ error: 'originalName, mimeType, and base64Content are required.' });
      }
      const stored = await storeFileUnified({
        schoolId: req.auth!.schoolId,
        originalName,
        mimeType,
        base64Content,
        bucket,
        entityType: entityType || 'general',
        entityId: entityId || '',
        accessLevel: accessLevel || 'private',
        ownerUserId: req.auth!.user.id,
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'FILE_UPLOADED',
        entityType: 'file',
        entityId: stored.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Uploaded '${stored.originalFilename}' (${stored.fileSize} bytes) via provider=${stored.storageProvider}, bucket=${stored.storageBucket}.`,
      });

      res.status(201).json({ file: stored });
    } catch (err: any) {
      return res.status(err?.status || 400).json({
        error: err?.message || 'File upload failed.',
        ...(err?.code ? { code: err.code } : {}),
      });
    }
  });

  router.get('/files/:id/access', requirePerm('documents', 'download'), async (req, res, next) => {
    try {
      const access = await getSignedOrLocalAccess(req.params.id, req.auth!.schoolId);
      return res.json({ mode: 'url', url: access.url, fileName: access.file.original_filename });
    } catch (err: any) {
      return res.status(err?.status || 404).json({ error: err?.message || 'File not accessible.' });
    }
  });

  router.delete('/files/:id', requirePerm('documents', 'delete'), async (req, res, next) => {
    try {
      await deleteFileUnified(req.params.id, req.auth!.schoolId);
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'FILE_DELETED',
        entityType: 'file',
        entityId: req.params.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Deleted cloud file record ${req.params.id}.`,
      });
      res.json({ ok: true });
    } catch (err: any) {
      return res.status(404).json({ error: err?.message || 'Unable to delete file.' });
    }
  });

  router.get('/documents', requirePerm('documents', 'view'), async (req, res, next) => {
    try {
      const [documents, certificates] = await Promise.all([
        dbQueryAll('SELECT * FROM documents WHERE school_id = ? ORDER BY created_at DESC', [req.auth!.schoolId]),
        dbQueryAll('SELECT * FROM certificates WHERE school_id = ? ORDER BY issue_date DESC', [req.auth!.schoolId]),
      ]);
      res.json({ documents, certificates });
    } catch (err) {
      next(err);
    }
  });

  router.post('/documents', requirePerm('documents', 'create'), async (req, res, next) => {
    try {
      const { title, category, accessLevel, fileName, mimeType, base64Content } = req.body || {};
      if (!title || !category) return res.status(400).json({ error: 'Title and category required.' });
      let storagePath: string | null = null;
      let safeFileName = fileName || `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}.pdf`;
      let fileSize = 0;

      if (base64Content && mimeType) {
        try {
          const stored = await storeFileUnified({
            schoolId: req.auth!.schoolId,
            originalName: safeFileName,
            mimeType,
            base64Content,
            bucket: 'school-documents',
            entityType: 'document',
            accessLevel: accessLevel === 'public' ? 'public' : 'private',
            ownerUserId: req.auth!.user.id,
          });
          storagePath = `file:${stored.id}`;
          safeFileName = stored.originalFilename;
          fileSize = stored.fileSize;
        } catch (err: any) {
          return res.status(err?.status || 400).json({
            error: err.message,
            ...(err?.code ? { code: err.code } : {}),
          });
        }
      }

      const id = `doc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const regNo = `DOC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      await dbExecute(
        `INSERT INTO documents (id, school_id, registry_number, title, category, access_level, version, file_name, mime_type, file_size, storage_path, approval_status, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'approved', ?, ?)`,
        [
          id, req.auth!.schoolId, regNo, title, category, accessLevel || 'internal', safeFileName,
          mimeType || 'application/pdf', fileSize, storagePath, req.auth!.user.displayName, new Date().toISOString(),
        ]
      );

      res.status(201).json({ id, registryNumber: regNo, storagePath });
    } catch (err) {
      next(err);
    }
  });

  router.get('/documents/:id/download', requirePerm('documents', 'download'), async (req, res, next) => {
    try {
      const docRow = await dbQueryOne<any>('SELECT * FROM documents WHERE id = ? AND school_id = ?', [
        req.params.id, req.auth!.schoolId,
      ]);
      if (!docRow) return res.status(404).json({ error: 'Document not found.' });
      if (!docRow.storage_path) {
        return res.json({ document: docRow, content: `Official Document Registry: ${docRow.registry_number} - ${docRow.title}` });
      }
      if (String(docRow.storage_path).startsWith('file:')) {
        const fileId = String(docRow.storage_path).slice(5);
        const access = await getSignedOrLocalAccess(fileId, req.auth!.schoolId);
        return res.redirect(access.url);
      }
      return res.status(404).json({ error: 'Document binary not found in cloud registry.' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/certificates', requirePerm('certificates', 'create'), async (req, res, next) => {
    try {
      const { studentId, certificateType, remarks } = req.body || {};
      if (!studentId || !certificateType) return res.status(400).json({ error: 'Student and certificate type required.' });
      const stu = await dbQueryOne<any>('SELECT first_name, last_name FROM students WHERE id = ? AND school_id = ?', [
        studentId, req.auth!.schoolId,
      ]);
      if (!stu) return res.status(404).json({ error: 'Student not found.' });

      const id = `cert_${Date.now()}`;
      const certNum = `CERT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      await dbExecute(
        `INSERT INTO certificates (id, school_id, certificate_number, student_id, student_name, certificate_type, issue_date, issued_by, status, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?)`,
        [id, req.auth!.schoolId, certNum, studentId, `${stu.first_name} ${stu.last_name}`, certificateType, new Date().toISOString().slice(0, 10), req.auth!.user.displayName, remarks || '']
      );

      res.status(201).json({ id, certificateNumber: certNum });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // APPROVALS, COMMS, MEETINGS, TASKS, NOTIFICATIONS
  // ============================================================================
  router.get('/approvals', async (req, res, next) => {
    try {
      const rows = await dbQueryAll('SELECT * FROM approvals WHERE school_id = ? ORDER BY created_at DESC', [
        req.auth!.schoolId,
      ]);
      res.json({ approvals: rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/approvals/:id', async (req, res, next) => {
    try {
      const { status, decisionNotes } = req.body || {};
      if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
      const canApprove =
        req.auth!.user.role === 'super_admin' ||
        ['principal', 'vice_principal', 'bursar', 'school_admin'].includes(req.auth!.user.dutyPostCode);
      if (!canApprove) return res.status(403).json({ error: 'Not authorized to decide approvals.' });

      const apr = await dbQueryOne<any>('SELECT * FROM approvals WHERE id = ? AND school_id = ?', [
        req.params.id, req.auth!.schoolId,
      ]);
      if (!apr) return res.status(404).json({ error: 'Approval item not found.' });

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute('UPDATE approvals SET status = ?, decision_by = ?, decision_notes = ?, decided_at = ? WHERE id = ?', [
          status, req.auth!.user.displayName, decisionNotes || '', now, apr.id,
        ]);
        if (apr.approval_type === 'procurement') {
          await tx.execute('UPDATE purchase_requests SET status = ?, approved_by = ? WHERE id = ?', [
            status, req.auth!.user.displayName, apr.entity_id,
          ]);
        }
        if (apr.approval_type === 'disciplinary_suspension') {
          await tx.execute('UPDATE disciplinary_cases SET status = ? WHERE id = ?', [
            status === 'approved' ? 'sanctioned' : 'under_review', apr.entity_id,
          ]);
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: `APPROVAL_${status.toUpperCase()}`,
        entityType: 'approval',
        entityId: apr.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `${status.toUpperCase()} '${apr.title}'. ${decisionNotes || ''}`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/comms/overview', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const [announcements, messages, meetings, tasks, notifications] = await Promise.all([
        dbQueryAll('SELECT * FROM announcements WHERE school_id = ? ORDER BY created_at DESC', [sid]),
        dbQueryAll(
          `SELECT * FROM internal_messages WHERE school_id = ? AND (sender_user_id = ? OR recipient_role_or_id IN (?, ?, ?, 'all')) ORDER BY created_at DESC LIMIT 80`,
          [sid, u.id, u.id, u.role, u.dutyPostCode]
        ),
        dbQueryAll('SELECT * FROM meetings WHERE school_id = ? ORDER BY meeting_date DESC', [sid]),
        dbQueryAll('SELECT * FROM tasks WHERE school_id = ? ORDER BY created_at DESC', [sid]),
        dbQueryAll(
          `SELECT * FROM notifications WHERE school_id = ? AND (target_user_id = ? OR target_role = ? OR target_role = ?) ORDER BY created_at DESC LIMIT 50`,
          [sid, u.id, u.role, u.dutyPostCode]
        ),
      ]);
      res.json({ announcements, messages, meetings, tasks, notifications });
    } catch (err) {
      next(err);
    }
  });

  router.post('/comms/announcements', requirePerm('communication', 'create'), async (req, res, next) => {
    try {
      const { title, content, audience, priority, status, targetDepartment, targetClassSectionId, channels } = req.body || {};
      if (!title || !content) return res.status(400).json({ error: 'Title and content required.' });
      const id = `ann_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const requestedChannels = Array.isArray(channels) && channels.length ? channels : ['in_app'];
      const whatsappConfigured = Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
      const deliverySummary: Record<string, string> = {};
      for (const ch of requestedChannels) {
        if (ch === 'whatsapp') {
          deliverySummary.whatsapp = whatsappConfigured ? 'queued' : 'not_configured';
        } else if (ch === 'email') {
          deliverySummary.email = process.env.SMTP_HOST ? 'queued' : 'not_configured';
        } else {
          deliverySummary.in_app = 'delivered';
        }
      }
      await dbExecute(
        `INSERT INTO announcements (
           id, school_id, title, content, audience, priority, status, target_department, target_class_section_id,
           channels_json, delivery_summary_json, published_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          String(title).trim(),
          String(content).trim(),
          audience || 'all',
          priority || 'normal',
          ['draft', 'published', 'archived'].includes(status) ? status : 'published',
          String(targetDepartment || ''),
          String(targetClassSectionId || ''),
          JSON.stringify(requestedChannels),
          JSON.stringify(deliverySummary),
          req.auth!.user.displayName,
          now,
          now,
        ]
      );
      res.status(201).json({ id, deliverySummary });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/comms/announcements/:id', requirePerm('communication', 'edit'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM announcements WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Announcement not found.' });
      const { title, content, audience, priority, status, targetDepartment, targetClassSectionId } = req.body || {};
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE announcements
         SET title = ?, content = ?, audience = ?, priority = ?, status = ?, target_department = ?, target_class_section_id = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          title !== undefined ? String(title).trim() : existing.title,
          content !== undefined ? String(content).trim() : existing.content,
          audience ?? existing.audience,
          priority ?? existing.priority,
          ['draft', 'published', 'archived'].includes(status) ? status : existing.status || 'published',
          targetDepartment !== undefined ? String(targetDepartment) : existing.target_department || '',
          targetClassSectionId !== undefined ? String(targetClassSectionId) : existing.target_class_section_id || '',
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

  router.delete('/comms/announcements/:id', requirePerm('communication', 'delete'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      await dbExecute(`DELETE FROM announcements WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/comms/messages', async (req, res, next) => {
    try {
      const { recipientRoleOrId, subject, body } = req.body || {};
      if (!recipientRoleOrId || !subject || !body) {
        return res.status(400).json({ error: 'Recipient, subject, and body required.' });
      }
      const id = `msg_${Date.now()}`;
      await dbExecute(
        `INSERT INTO internal_messages (id, school_id, sender_user_id, sender_name, recipient_role_or_id, subject, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [id, req.auth!.schoolId, req.auth!.user.id, req.auth!.user.displayName, recipientRoleOrId, subject, body, new Date().toISOString()]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/comms/meetings', async (req, res, next) => {
    try {
      const { title, meetingDate, startTime, location, attendeesSummary, agenda } = req.body || {};
      if (!title || !meetingDate || !location) return res.status(400).json({ error: 'Title, date, and location required.' });
      const id = `mtg_${Date.now()}`;
      await dbExecute(
        `INSERT INTO meetings (id, school_id, title, meeting_date, start_time, location, organizer_name, attendees_summary, agenda, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
        [id, req.auth!.schoolId, title, meetingDate, startTime || '10:00', location, req.auth!.user.displayName, attendeesSummary || 'Administration & Faculty', agenda || '']
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/notifications/:id/read', async (req, res, next) => {
    try {
      await dbExecute('UPDATE notifications SET is_read = 1 WHERE id = ? AND school_id = ?', [
        req.params.id, req.auth!.schoolId,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // EXECUTIVE ANALYTICS, IMMUTABLE AUDIT TRAIL, BACKUP & SYSTEM HEALTH
  // ============================================================================
  router.get('/analytics/executive', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [
        stuR, stfR, tchR, usrR, actUsrR, aprR, discR, visR, finR, avgR,
      ] = await Promise.all([
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM students WHERE school_id = ? AND status = 'active'", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM staff WHERE school_id = ? AND is_archived = 0", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM staff WHERE school_id = ? AND category = 'teaching' AND is_archived = 0", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM users WHERE school_id = ?", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM users WHERE school_id = ? AND status = 'active'", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM approvals WHERE school_id = ? AND status = 'pending'", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM disciplinary_cases WHERE school_id = ? AND status != 'closed'", [sid]),
        dbQueryOne<{ c: any }>("SELECT CAST(COUNT(*) AS INTEGER) as c FROM visitor_logs WHERE school_id = ? AND status = 'checked_in'", [sid]),
        dbQueryOne<{ billed: any; collected: any; outstanding: any }>(
          "SELECT COALESCE(SUM(total_amount),0) as billed, COALESCE(SUM(paid_amount),0) as collected, COALESCE(SUM(balance_amount),0) as outstanding FROM invoices WHERE school_id = ?",
          [sid]
        ),
        dbQueryOne<{ avg: any }>("SELECT COALESCE(AVG(total_score),0) as avg FROM student_results WHERE school_id = ?", [sid]),
      ]);

      res.json({
        studentsCount: Number(stuR?.c || 0),
        staffCount: Number(stfR?.c || 0),
        teacherCount: Number(tchR?.c || 0),
        totalUsers: Number(usrR?.c || 0),
        activeUsers: Number(actUsrR?.c || 0),
        pendingApprovals: Number(aprR?.c || 0),
        openDiscipline: Number(discR?.c || 0),
        activeVisitors: Number(visR?.c || 0),
        billedTotal: Number(finR?.billed || 0),
        collectedTotal: Number(finR?.collected || 0),
        outstandingTotal: Number(finR?.outstanding || 0),
        averageAcademicScore: Math.round(Number(avgR?.avg || 0) * 10) / 10,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', requirePerm('audit', 'view'), async (req, res, next) => {
    try {
      const logs = await dbQueryAll(
        'SELECT * FROM audit_logs WHERE school_id = ? ORDER BY timestamp DESC LIMIT 250',
        [req.auth!.schoolId]
      );
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/audit-logs/:id', (_req, res) => {
    res.status(405).json({ error: 'Audit logs are strictly immutable and append-only.' });
  });

  router.get('/system/health', requirePerm('settings', 'view'), async (_req, res, next) => {
    try {
      const diagnostics = await getDatabaseDiagnostics();
      const tableCounts = await getTableCounts();
      await dbQueryOne('SELECT 1 as ok');
      const integrity = 'postgresql_connected';

      res.json({
        status: diagnostics.neonConnected ? 'healthy' : 'degraded',
        databaseEngine: diagnostics.neonConnected
          ? `Neon PostgreSQL (${diagnostics.postgresVersion || 'Connected'})`
          : 'Neon PostgreSQL (Not Connected — Set DATABASE_URL)',
        activeEngine: diagnostics.activeEngine,
        neonConfigured: diagnostics.neonConfigured,
        neonConnected: diagnostics.neonConnected,
        integrity,
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        tableCounts,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/system/backup', requirePerm('settings', 'export'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [staff, students, invoices, payments, results, disciplinaryCases, documents, users, saasSubscriptions] =
        await Promise.all([
          dbQueryAll('SELECT id, school_id, employee_code, full_name, email, category, duty_post_code, department, status FROM staff WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM students WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM invoices WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM payments WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM student_results WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM disciplinary_cases WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM documents WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT id, school_id, email, display_name, role, duty_post_code, status FROM users WHERE school_id = ?', [sid]),
          dbQueryAll('SELECT * FROM saas_subscriptions WHERE school_id = ?', [sid]),
        ]);

      const now = new Date().toISOString();
      const snapshot = {
        exportedAt: now,
        exportedBy: req.auth!.user.email,
        schoolId: sid,
        databaseEngine: getActiveEngine(),
        data: { staff, students, invoices, payments, results, disciplinaryCases, documents, users, saasSubscriptions },
      };

      const jsonBuf = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
      const checksumSha256 = crypto.createHash('sha256').update(jsonBuf).digest('hex');
      const fileName = `krr_backup_${sid}_${Date.now()}.json`;

      const supaCreds = getSupabaseCredentials();
      if (!supaCreds.configured) {
        return res.status(503).json({
          error: 'Live Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables before creating cloud backups.',
          code: 'CLOUD_STORAGE_REQUIRED',
        });
      }

      let storageProvider: 'supabase' = 'supabase';
      let storagePath = `${sid}/${fileName}`;
      try {
        const uploaded = await uploadToSupabaseBucket('system-backups', storagePath, jsonBuf, 'application/json');
        storagePath = uploaded.objectKey;
      } catch (uploadErr: any) {
        return res.status(502).json({
          error: `Supabase backup upload failed: ${uploadErr?.message || 'Unable to store backup in system-backups bucket.'}`,
          code: 'BACKUP_UPLOAD_FAILED',
        });
      }

      const backupId = `bkp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO cloud_backups (id, school_id, backup_type, storage_provider, storage_path, checksum_sha256, size_bytes, verified, created_by, created_at)
         VALUES (?, ?, 'full_tenant_json', ?, ?, ?, ?, 1, ?, ?)`,
        [backupId, sid, storageProvider, storagePath, checksumSha256, jsonBuf.length, req.auth!.user.email, now]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'SYSTEM_BACKUP_EXPORTED',
        entityType: 'cloud_backup',
        entityId: backupId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Verified backup ${backupId} (${jsonBuf.length} bytes, sha256=${checksumSha256.slice(0, 12)}..., provider=${storageProvider}).`,
      });

      res.json({ ...snapshot, backupRecord: { id: backupId, storageProvider, checksumSha256, sizeBytes: jsonBuf.length } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
