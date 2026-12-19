# School Management Platform — Architecture & Technical Reference
**Phase 01: Platform Foundation and Firebase Architecture**

---

## 1. Executive Architectural Overview

The **School Management Platform** is a multi-school, multi-curriculum, fully white-label SaaS foundation engineered on the core premise:
> *"The developer builds and maintains the core software engine. Each school controls its own branding, configuration, academic rules, workflows, operational settings, modules, reports, forms, templates, and users without modifying source code."*

### Architectural Layers
1. **Core Application Engine**: Pure business logic, student lifecycle, grade computation, billing, and state machines.
2. **Configuration Engine (`ConfigurationService`)**: Dynamic schema, feature entitlement, module toggle, and theme injection layer.
3. **Tenancy Guard & Repository Layer (`BaseFirestoreRepository`)**: Mandatory `schoolId` multi-tenant data isolation.
4. **Service Abstraction Layer (`ServiceRegistry`)**: Decoupled vendor interfaces for Auth, Storage, Email, Payment, Notification, Audit, and Logging.
5. **Security & Persistence Boundary (`firestore.rules` & `firebaseClient`)**: Firestore collection blueprints, custom claim security, and immutable audit logs.

```
+-----------------------------------------------------------------------------------+
|                            WHITE-LABEL PRESENTATION                               |
|   (Dynamic CSS Variables --school-primary, --school-accent, Custom Logos/Fonts)   |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                        CENTRAL CONFIGURATION SERVICE                              |
|   - Modules (Toggles)      - Feature Limits       - Grading Scales & Rules        |
|   - Custom Fields          - Templates            - Dynamic Navigation Matrix     |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                         REPLACEABLE SERVICE REGISTRY                              |
|  +----------------+  +----------------+  +----------------+  +----------------+   |
|  |  IAuthService  |  |IStorageService |  | IEmailService  |  |IPaymentService |   |
|  | (Firebase Auth)|  |   (Supabase/   |  | (SMTP/Sendgrid)|  | (Stripe/Flw/   |   |
|  |                |  |   Cloudinary)  |  |                |  |    Paystack)   |   |
|  +----------------+  +----------------+  +----------------+  +----------------+   |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                      MULTI-TENANT REPOSITORY & DATA ENGINE                        |
|       - BaseFirestoreRepository<T> (Enforces schoolId scoping on all ops)         |
|       - Immutable Audit Trail (Append-only security log with actor tagging)       |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                      FIREBASE FIRESTORE & SECURITY RULES                          |
|             25+ Logical Collections isolated via belongsToSchool(schoolId)        |
+-----------------------------------------------------------------------------------+
```

---

## 2. Firestore Collection Topology & Blueprints

All records in Firestore are strictly partitioned by `schoolId`. The collection structure in `firebase-blueprint.json` defines 25+ logical collections:

| Collection Name | Purpose | Partition Key | Immutability |
| :--- | :--- | :--- | :--- |
| `schools` | School profiles, branding, colors, contact | `id` (`schoolId`) | Standard |
| `schoolSettings` | General school operational settings | `schoolId` | Standard |
| `schoolBranding` | White-label theme, typography, logos | `schoolId` | Standard |
| `schoolModules` | Module entitlement & feature toggles | `schoolId` | Standard |
| `schoolFeatures` | Student quotas, storage limits, tier caps | `schoolId` | Standard |
| `schoolAcademicSettings` | Assessment weights, ranking algorithms | `schoolId` | Standard |
| `schoolGradingSystems` | Letter/GPA grading scales & thresholds | `schoolId` | Standard |
| `schoolAssessmentRules` | Passing criteria, promotion prerequisites | `schoolId` | Standard |
| `schoolFeeStructures` | Fee categories, installment rules, grace | `schoolId` | Standard |
| `schoolForms` | Dynamic admission & registration forms | `schoolId` | Standard |
| `schoolCustomFields` | School-specific dynamic schema fields | `schoolId` | Standard |
| `schoolTemplates` | Report cards, receipts, certificate templates | `schoolId` | Standard |
| `schoolWorkflows` | FSM state definitions & transitions | `schoolId` | Standard |
| `schoolIntegrations` | Vendor credentials & webhook config | `schoolId` | Standard |
| `schoolUsers` | User profiles, roles, and assigned schools | `schoolId` + `uid` | Standard |
| `students` | Student demographic and identity records | `schoolId` | Standard |
| `guardians` | Parent/guardian emergency contacts | `schoolId` | Standard |
| `teachers` | Academic staff and class assignments | `schoolId` | Standard |
| `classes` | Class levels and physical sections | `schoolId` | Standard |
| `subjects` | Course catalog and historical coefficients | `schoolId` | Standard |
| `academicYears` | Academic sessions (e.g., 2025-2026) | `schoolId` | Standard |
| `terms` | Semesters/Trimesters/Quarters | `schoolId` | Standard |
| `studentResults` | Term assessment scores & teacher remarks | `schoolId` | Standard |
| `studentInvoices` | Student billing, discounts, payments | `schoolId` | Standard |
| `paymentTransactions` | Ledger receipts & payment gateway logs | `schoolId` | Standard |
| `auditLogs` | Immutable security log with actor details | `schoolId` | **Strict Append-Only** |

---

## 3. Multi-School Tenancy & Security (`firestore.rules`)

Tenant isolation is verified at three independent checkpoints:
1. **Client Guard (`TenantContext`)**: Queries are bounded by the authenticated school scope.
2. **Repository Guard (`BaseFirestoreRepository`)**: Automatically injects `where('schoolId', '==', this.schoolId)` on every query and write.
3. **Database Security Barrier (`firestore.rules`)**:
   - `belongsToSchool(schoolId)` validates `getUserData().schoolId == schoolId || request.auth.token.schoolId == schoolId`.
   - Rejects unauthorized cross-tenant writes or reads.
   - For `auditLogs`, updates and deletes are permanently denied (`allow update, delete: if false;`).

---

## 4. Central ConfigurationService (`IConfigurationService`)

All UI elements access application metadata through `ConfigurationService`:
- `getSchool(schoolId)`: Retrieves tenant identity.
- `getBranding(schoolId)`: Returns palette and logo configuration for CSS injection.
- `getFeatures(schoolId)`: Enforces license quotas and tier limits.
- `isModuleEnabled(schoolId, moduleId)`: Controls visibility of operational features.
- `getActiveGradingScale(schoolId)`: Provides active grade thresholds.
- `getSubjectCoefficient(schoolId, subjectId, yearId)`: Retrieves historical coefficient without breaking past report cards.
- `getNavigation(schoolId, role)`: Returns personalized navigation items based on role claims and module states.

---

## 5. Replaceable Service Architecture (`ServiceRegistry`)

Vendor services are swappable at runtime without altering core domain logic:

| Service Interface | Active Default Adapter | Alternate Adapters |
| :--- | :--- | :--- |
| `IAuthService` | `FirebaseAuthService` | Custom SAML / LDAP |
| `IStorageService` | `SupabaseStorageService` | `CloudinaryStorageService`, S3 |
| `IEmailService` | `SmtpEmailService` | `SendGridEmailService`, Postmark |
| `IPaymentService` | `StripePaymentService` | `FlutterwavePaymentService`, Paystack |
| `INotificationService` | `TwilioNotificationService` | AWS SNS, Firebase FCM |
| `IAuditService` | `AuditLogger` / Firestore | Cloud Logging |
| `ILoggerService` | `LoggerService` | Datadog, Sentry |

---

## 6. Error Handling & Structured Logging

The platform defines a strict hierarchy of domain errors in `src/types/errors.ts`:
- `ValidationError` (HTTP 400): Schema or input constraint failure with field-level details.
- `AuthenticationError` (HTTP 401): Missing or expired authentication token.
- `PermissionError` (HTTP 403): Role or permission violation with tenant scoping.
- `TenantNotFoundError` (HTTP 404): Invalid or unprovisioned school ID.
- `ConfigurationError` (HTTP 500): Misconfigured academic coefficients or broken templates.
- `FirebaseErrorWrapper` (HTTP 500/503): Safe sanitization of internal database errors.

All system operations and exceptions are recorded via `LoggerService` with structured JSON telemetry:
```json
{
  "id": "log_1724900000000_abc123",
  "timestamp": "2026-08-29T08:30:00.000Z",
  "level": "warn",
  "module": "TenancyGuard",
  "message": "Blocked cross-tenant data access violation",
  "tenantId": "sch_oakridge",
  "userId": "usr_teacher_01",
  "context": {
    "attemptedTargetId": "sch_st_augustine"
  }
}
```

---

## 7. Application Initialization Lifecycle (`AppBootstrap`)

The bootstrap pipeline coordinates startup sequence:
1. `EnvironmentService.getInstance()`: Resolves stage (`development`, `staging`, `production`), safety flags, and Firebase client config.
2. `FirebaseClient.checkConnectivity()`: Verifies Firestore and Auth connectivity.
3. `ServiceRegistry.getInstance()`: Boots default service providers.
4. `CoreDataEngine.getInstance()`: Initializes baseline tenant configurations.
5. `LoggerService.getInstance()`: Registers root logger listener and sets tenant context.
6. Returns `BootstrapReport` for telemetry and diagnostics inspection.
